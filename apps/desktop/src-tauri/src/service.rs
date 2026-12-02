//! The Host as a Windows service (spec: the Host works with nobody logged in). `whiteboard.exe
//! --service` is started by the Service Control Manager and runs the same supervisor as the
//! desktop app (`host::HostServer`): the server restarts after a crash and stops when the service
//! does. The service runs as the virtual account `NT SERVICE\WhiteboardHost`, which can read the
//! data folder and nothing else of the user's. `scripts/service/install.ps1` sets it up (as
//! administrator). `whiteboard.exe --service-console` runs the same supervisor in a window, for
//! testing without installing.

use std::env;
use std::ffi::OsString;
use std::io::{self, BufRead};
use std::path::PathBuf;
use std::sync::{mpsc, Arc};
use std::time::Duration;

use windows_service::service::{
    ServiceControl, ServiceControlAccept, ServiceExitCode, ServiceState, ServiceStatus, ServiceType,
};
use windows_service::service_control_handler::{self, ServiceControlHandlerResult};
use windows_service::{define_windows_service, service_dispatcher};

use crate::host::{HostServer, Paths};

/// The name the service is registered under (`scripts/service/install.ps1`).
pub const SERVICE_NAME: &str = "WhiteboardHost";
/// Where the Host's data lives when it runs as a service. `WB_SERVICE_DATA_DIR` overrides it
/// (tests and the console mode).
const DEFAULT_DATA_DIR: &str = r"C:\ProgramData\Whiteboard\host";

/// The data folder of a Host that runs as the service.
pub fn data_dir() -> PathBuf {
    env::var_os("WB_SERVICE_DATA_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(DEFAULT_DATA_DIR))
}

/// The server to run: the `sidecar` folder installed next to this program.
fn paths() -> Result<Paths, String> {
    let exe = env::current_exe().map_err(|e| e.to_string())?;
    let sidecar = exe
        .parent()
        .ok_or("the program has no folder")?
        .join("sidecar");
    Ok(Paths {
        node: sidecar.join("node.exe"),
        server_dir: sidecar.join("server"),
        data_dir: data_dir(),
    })
}

define_windows_service!(ffi_service_main, service_main);

/// Entry point for the Service Control Manager. Returns when the service has stopped.
/// The server is a child of this process: it ends with it (also when the service is killed).
pub fn run() -> windows_service::Result<()> {
    let _job = crate::end_children_with_app();
    service_dispatcher::start(SERVICE_NAME, ffi_service_main)
}

fn service_main(_arguments: Vec<OsString>) {
    let Ok(paths) = paths() else { return };
    let (stop_tx, stop_rx) = mpsc::channel::<()>();
    let handle = match service_control_handler::register(SERVICE_NAME, move |control| match control
    {
        ServiceControl::Stop | ServiceControl::Shutdown => {
            let _ = stop_tx.send(());
            ServiceControlHandlerResult::NoError
        }
        ServiceControl::Interrogate => ServiceControlHandlerResult::NoError,
        _ => ServiceControlHandlerResult::NotImplemented,
    }) {
        Ok(handle) => handle,
        Err(_) => return,
    };
    let _ = handle.set_service_status(status(ServiceState::Running));

    let server = Arc::new(HostServer::default());
    server.start(paths);
    let _ = stop_rx.recv();

    let _ = handle.set_service_status(status(ServiceState::StopPending));
    server.stop();
    let _ = handle.set_service_status(status(ServiceState::Stopped));
}

fn status(state: ServiceState) -> ServiceStatus {
    let running = state == ServiceState::Running;
    ServiceStatus {
        service_type: ServiceType::OWN_PROCESS,
        current_state: state,
        controls_accepted: if running {
            ServiceControlAccept::STOP | ServiceControlAccept::SHUTDOWN
        } else {
            ServiceControlAccept::empty()
        },
        exit_code: ServiceExitCode::Win32(0),
        checkpoint: 0,
        wait_hint: Duration::from_secs(10),
        process_id: None,
    }
}

/// `whiteboard.exe --service-console`: the same supervisor in this window. Press Enter to stop.
pub fn run_console() -> Result<(), String> {
    let _job = crate::end_children_with_app();
    let server = Arc::new(HostServer::default());
    server.start(paths()?);
    println!("The Host is running. Press Enter to stop it.");
    let _ = io::stdin().lock().read_line(&mut String::new());
    server.stop();
    Ok(())
}
