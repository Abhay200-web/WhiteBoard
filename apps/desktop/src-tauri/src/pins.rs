//! Pinned Host certificates (spec §12). The desktop app trusts an encrypted Host only when the
//! certificate it shows has the fingerprint pinned for that address. The first pin is taken when
//! the PC first connects; a different certificate later is refused, never silently replaced.
//! The Host's own PC is the exception: its certificate is made by its own server, so its pin
//! follows that certificate (`Store::pin_own`).

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use base64::Engine as _;
use sha2::{Digest, Sha256};

/// `https://host:port` -> `sha256:<hex>` of the DER certificate.
pub type Pins = BTreeMap<String, String>;

/// `sha256:<hex>` of a DER-encoded certificate, the same form the Host reports in `/host/info`.
pub fn fingerprint(der: &[u8]) -> String {
    let digest = Sha256::digest(der);
    let hex: String = digest.iter().map(|byte| format!("{byte:02x}")).collect();
    format!("sha256:{hex}")
}

/// The DER bytes of a base64 string (WebView2 hands certificates over as base64).
pub fn der_from_base64(text: &str) -> Option<Vec<u8>> {
    base64::engine::general_purpose::STANDARD
        .decode(text.trim())
        .ok()
}

/// The fingerprint of a PEM certificate, such as the Host writes in its data folder.
pub fn fingerprint_of_pem(pem: &str) -> Result<String, String> {
    let body: String = pem
        .lines()
        .filter(|line| !line.starts_with("-----"))
        .collect();
    let der = der_from_base64(&body).ok_or("the certificate file is not valid")?;
    Ok(fingerprint(&der))
}

/// The origin (`https://host:port`) of an address, or `None` when it is not an HTTPS address.
pub fn origin_of(url: &str) -> Option<String> {
    let rest = url.strip_prefix("https://")?;
    let authority = rest.split(['/', '?', '#']).next()?;
    (!authority.is_empty()).then(|| format!("https://{authority}"))
}

/// Whether `value` has the shape of a fingerprint from `fingerprint` (64 hex digits after the prefix).
pub fn is_fingerprint(value: &str) -> bool {
    value
        .strip_prefix("sha256:")
        .is_some_and(|hex| hex.len() == 64 && hex.bytes().all(|b| b.is_ascii_hexdigit()))
}

/// Pins `fingerprint` to `origin`. Pinning the same value again is fine; a different value for an
/// address that already has a pin is refused, so an impostor cannot replace the real Host's pin.
pub fn pin(pins: &mut Pins, origin: &str, fingerprint: &str) -> Result<(), String> {
    match pins.get(origin) {
        Some(known) if known == fingerprint => Ok(()),
        Some(known) => Err(format!(
            "The certificate of {origin} has changed (pinned {known}, now {fingerprint}). \
             If the Host was reinstalled, remove its line from pins.json in the app settings folder."
        )),
        None => {
            pins.insert(origin.to_string(), fingerprint.to_string());
            Ok(())
        }
    }
}

/// Whether the certificate with `fingerprint` is the one pinned for `origin`.
pub fn accepts(pins: &Pins, origin: &str, fingerprint: &str) -> bool {
    pins.get(origin).is_some_and(|known| known == fingerprint)
}

/// The saved pins; a missing or unreadable file means no pins yet.
pub fn load(path: &Path) -> Pins {
    fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

pub fn save(path: &Path, pins: &Pins) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let text = serde_json::to_string_pretty(pins).map_err(|e| e.to_string())?;
    fs::write(path, text).map_err(|e| e.to_string())
}

/// The pins on disk, shared by the window's certificate check and the `pin_host` command.
pub struct Store {
    path: PathBuf,
    pins: Mutex<Pins>,
}

impl Store {
    pub fn open(path: PathBuf) -> Self {
        let pins = load(&path);
        Self {
            path,
            pins: Mutex::new(pins),
        }
    }

    /// Pins a Host this PC connects to; a changed certificate is refused.
    pub fn pin(&self, origin: &str, fingerprint: &str) -> Result<(), String> {
        let mut pins = self.pins.lock().map_err(|e| e.to_string())?;
        pin(&mut pins, origin, fingerprint)?;
        save(&self.path, &pins)
    }

    /// This PC's own Host, whose server makes the certificate: the pin follows it.
    pub fn pin_own(&self, origin: &str, fingerprint: &str) -> Result<(), String> {
        let mut pins = self.pins.lock().map_err(|e| e.to_string())?;
        pins.insert(origin.to_string(), fingerprint.to_string());
        save(&self.path, &pins)
    }

    pub fn accepts(&self, origin: &str, fingerprint: &str) -> bool {
        self.pins
            .lock()
            .is_ok_and(|pins| accepts(&pins, origin, fingerprint))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const HASH: &str = "sha256:0000000000000000000000000000000000000000000000000000000000000001";
    const OTHER: &str = "sha256:0000000000000000000000000000000000000000000000000000000000000002";

    #[test]
    fn origin_keeps_scheme_host_and_port_only() {
        assert_eq!(
            origin_of("https://192.168.1.5:47443/files/x?sig=1"),
            Some("https://192.168.1.5:47443".into())
        );
        assert_eq!(origin_of("http://192.168.1.5:47800"), None);
        assert_eq!(origin_of("https://"), None);
    }

    #[test]
    fn fingerprint_is_sha256_of_the_der_bytes() {
        // SHA-256 of the empty input, a known value.
        assert_eq!(
            fingerprint(b""),
            "sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        assert!(is_fingerprint(&fingerprint(b"cert")));
        assert!(!is_fingerprint("sha256:xyz"));
        assert!(!is_fingerprint("md5:0000"));
    }

    #[test]
    fn pem_and_base64_give_the_same_fingerprint_as_the_der_bytes() {
        let der = b"certificate bytes";
        let b64 = base64::engine::general_purpose::STANDARD.encode(der);
        let pem = format!("-----BEGIN CERTIFICATE-----\n{b64}\n-----END CERTIFICATE-----\n");
        assert_eq!(der_from_base64(&b64).as_deref(), Some(der.as_slice()));
        assert_eq!(fingerprint_of_pem(&pem).unwrap(), fingerprint(der));
    }

    #[test]
    fn first_pin_is_kept_and_a_different_certificate_is_refused() {
        let mut pins = Pins::new();
        pin(&mut pins, "https://a:1", HASH).unwrap();
        pin(&mut pins, "https://a:1", HASH).unwrap(); // the same again is fine
        assert!(pin(&mut pins, "https://a:1", OTHER).is_err());
        assert!(accepts(&pins, "https://a:1", HASH));
        assert!(!accepts(&pins, "https://a:1", OTHER));
        assert!(!accepts(&pins, "https://b:1", HASH));
    }

    #[test]
    fn pins_survive_a_save_and_load() {
        let dir = std::env::temp_dir().join(format!("wb-pins-{}", std::process::id()));
        let path = dir.join("pins.json");
        let mut pins = Pins::new();
        pin(&mut pins, "https://a:1", HASH).unwrap();
        save(&path, &pins).unwrap();
        assert_eq!(load(&path), pins);
        assert!(load(&dir.join("missing.json")).is_empty());
        let _ = fs::remove_dir_all(&dir);
    }
}
