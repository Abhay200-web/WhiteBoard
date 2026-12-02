//! Client updates (C4.3): the installer a desktop app got from the Host is checked before it runs.
//! The web app checks the hash too; this check is the one that counts, because the bytes pass
//! through the web app first.

use crate::pins;

/// Windows Installer packages start with this OLE signature.
const MSI_SIGNATURE: [u8; 8] = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

/// A release version, `major.minor.patch`, digits only.
pub fn is_release_version(version: &str) -> bool {
    let parts: Vec<&str> = version.split('.').collect();
    parts.len() == 3
        && parts
            .iter()
            .all(|part| !part.is_empty() && part.bytes().all(|b| b.is_ascii_digit()))
}

/// Where the installer is saved before it runs.
pub fn installer_path(version: &str) -> std::path::PathBuf {
    std::env::temp_dir().join(format!("Whiteboard-{version}.msi"))
}

/// Checks the installer bytes against the release and hash the Host published. Returns why not.
pub fn verify(version: &str, sha256: &str, installer: &[u8]) -> Result<(), String> {
    if !is_release_version(version) {
        return Err(format!("Not a release version: {version}"));
    }
    if !installer.starts_with(&MSI_SIGNATURE) {
        return Err("The update is not a Windows installer.".into());
    }
    if pins::fingerprint(installer) != format!("sha256:{sha256}") {
        return Err("The update does not match the Host's installer. Try again.".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn installer() -> Vec<u8> {
        let mut bytes = MSI_SIGNATURE.to_vec();
        bytes.extend_from_slice(b"rest of the package");
        bytes
    }

    fn hash(bytes: &[u8]) -> String {
        pins::fingerprint(bytes)
            .trim_start_matches("sha256:")
            .to_string()
    }

    #[test]
    fn accepts_an_installer_with_the_published_hash() {
        let bytes = installer();
        assert!(verify("0.2.0", &hash(&bytes), &bytes).is_ok());
    }

    #[test]
    fn refuses_a_different_hash_or_a_file_that_is_not_an_installer() {
        let bytes = installer();
        let other = "0".repeat(64);
        assert!(verify("0.2.0", &other, &bytes)
            .unwrap_err()
            .contains("does not match"));
        let text = b"not an installer".to_vec();
        assert!(verify("0.2.0", &hash(&text), &text)
            .unwrap_err()
            .contains("not a Windows installer"));
    }

    #[test]
    fn only_accepts_release_versions_in_the_file_name() {
        assert!(is_release_version("0.1.0"));
        assert!(is_release_version("12.0.3"));
        assert!(!is_release_version("0.1"));
        assert!(!is_release_version("../0.1.0"));
        assert!(!is_release_version("0.1.0-beta"));
        assert_eq!(
            installer_path("0.2.0").file_name().unwrap(),
            "Whiteboard-0.2.0.msi"
        );
    }
}
