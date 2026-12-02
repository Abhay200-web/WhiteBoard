//! Lets the window accept the Host's HTTPS certificate only when it is the pinned one (spec §12).
//! WebView2 reports a bad certificate through `ServerCertificateErrorDetected`. We answer "always
//! allow" only for a pinned address whose certificate has the pinned fingerprint. Every other
//! case keeps WebView2's default, so the page does not load.

use std::sync::Arc;

use tauri::WebviewWindow;

use crate::pins::{self, Store};

#[cfg(windows)]
pub fn install(window: &WebviewWindow, store: Arc<Store>) -> tauri::Result<()> {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_14, COREWEBVIEW2_SERVER_CERTIFICATE_ERROR_ACTION_ALWAYS_ALLOW,
    };
    use webview2_com::{CoTaskMemPWSTR, ServerCertificateErrorDetectedEventHandler};
    use windows::core::{Interface, PWSTR};

    window.with_webview(move |webview| {
        // Setup problems are logged to the window's console and leave WebView2's default in place.
        let setup = || -> windows::core::Result<()> {
            unsafe {
                let core: ICoreWebView2_14 = webview.controller().CoreWebView2()?.cast()?;
                let handler =
                    ServerCertificateErrorDetectedEventHandler::create(Box::new(move |_, args| {
                        let Some(args) = args else { return Ok(()) };
                        let mut uri = PWSTR::null();
                        args.RequestUri(&mut uri)?;
                        let uri = CoTaskMemPWSTR::from(uri).to_string();
                        let Some(origin) = pins::origin_of(&uri) else {
                            return Ok(());
                        };

                        let mut pem = PWSTR::null();
                        let cert = args.ServerCertificate()?;
                        cert.ToPemEncoding(&mut pem)?;
                        let pem = CoTaskMemPWSTR::from(pem).to_string();
                        let Ok(fingerprint) = pins::fingerprint_of_pem(&pem) else {
                            return Ok(());
                        };

                        if store.accepts(&origin, &fingerprint) {
                            args.SetAction(
                                COREWEBVIEW2_SERVER_CERTIFICATE_ERROR_ACTION_ALWAYS_ALLOW,
                            )?;
                        }
                        Ok(())
                    }));
                let mut token = 0;
                core.add_ServerCertificateErrorDetected(&handler, &mut token)?;
            }
            Ok(())
        };
        if let Err(error) = setup() {
            eprintln!("certificate pinning is not active: {error}");
        }
    })
}

/// Other platforms have no WebView2; the desktop app only ships for Windows.
#[cfg(not(windows))]
pub fn install(_window: &WebviewWindow, _store: Arc<Store>) -> tauri::Result<()> {
    Ok(())
}
