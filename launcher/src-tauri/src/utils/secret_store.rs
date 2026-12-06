//! Schützt gespeicherte Login-Daten mit Windows DPAPI: `accounts.json` lässt sich nur unter dem
//! eigenen Windows-Benutzer auf diesem PC entschlüsseln. Wird die Datei kopiert (geteilter
//! Ordner, Backup, „schick mal deinen Launcher-Ordner“-Masche), sind die Microsoft-Token darin
//! wertlos. Alte Klartext-Dateien werden beim Laden erkannt und beim nächsten Speichern
//! verschlüsselt.

use crate::error::{AppError, Result};
use serde::{Deserialize, Serialize};

const FORMAT: &str = "salami-dpapi-v1";
/// Zusätzlicher Schlüsselanteil, damit andere Programme die Daten nicht ohne Weiteres öffnen.
#[cfg_attr(not(windows), allow(dead_code))]
const ENTROPY: &[u8] = b"SalamiClient/accounts/v1";

#[derive(Serialize, Deserialize)]
struct SealedFile {
    format: String,
    data: String,
}

pub enum Opened {
    /// Entschlüsselter Inhalt einer geschützten Datei.
    Protected(String),
    /// Alte Klartext-Datei – Inhalt unverändert verwenden und neu speichern.
    Plain,
}

/// Verschlüsselt JSON für die Ablage (Windows). Auf anderen Systemen unverändert.
pub fn seal(json: &str) -> Result<String> {
    seal_impl(json)
}

#[cfg(windows)]
fn seal_impl(json: &str) -> Result<String> {
    use base64::Engine;
    let blob = dpapi::protect(json.as_bytes())?;
    let file = SealedFile {
        format: FORMAT.to_string(),
        data: base64::engine::general_purpose::STANDARD.encode(blob),
    };
    Ok(serde_json::to_string_pretty(&file)?)
}

#[cfg(not(windows))]
fn seal_impl(json: &str) -> Result<String> {
    Ok(json.to_string())
}

/// Öffnet eine abgelegte Datei. Fehler heißt: geschützt, aber hier nicht entschlüsselbar.
pub fn open(contents: &str) -> Result<Opened> {
    let Ok(file) = serde_json::from_str::<SealedFile>(contents) else {
        return Ok(Opened::Plain);
    };
    if file.format != FORMAT {
        return Err(AppError::Other(format!(
            "Unknown account file format: {}",
            file.format
        )));
    }
    open_impl(&file.data).map(Opened::Protected)
}

#[cfg(windows)]
fn open_impl(data: &str) -> Result<String> {
    use base64::Engine;
    let blob = base64::engine::general_purpose::STANDARD
        .decode(data.trim())
        .map_err(|e| AppError::Other(format!("Account file is damaged: {e}")))?;
    let plain = dpapi::unprotect(&blob)?;
    String::from_utf8(plain).map_err(|_| AppError::Other("Account file is damaged".to_string()))
}

#[cfg(not(windows))]
fn open_impl(_data: &str) -> Result<String> {
    Err(AppError::Other(
        "Encrypted account files can only be opened on Windows".to_string(),
    ))
}

#[cfg(windows)]
mod dpapi {
    use crate::error::{AppError, Result};
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    fn blob(data: &[u8]) -> CRYPT_INTEGER_BLOB {
        CRYPT_INTEGER_BLOB {
            cbData: data.len() as u32,
            pbData: data.as_ptr() as *mut u8,
        }
    }

    /// Kopiert das von Windows angelegte Ergebnis und gibt den Speicher frei.
    unsafe fn take(out: CRYPT_INTEGER_BLOB) -> Vec<u8> {
        if out.pbData.is_null() {
            return Vec::new();
        }
        let bytes = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        let _ = LocalFree(HLOCAL(out.pbData as *mut core::ffi::c_void));
        bytes
    }

    pub fn protect(data: &[u8]) -> Result<Vec<u8>> {
        let input = blob(data);
        let entropy = blob(super::ENTROPY);
        let mut out = CRYPT_INTEGER_BLOB::default();
        unsafe {
            CryptProtectData(
                &input,
                PCWSTR::null(),
                Some(&entropy as *const _),
                None,
                None,
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out,
            )
            .map_err(|e| AppError::Other(format!("Could not encrypt account data: {e}")))?;
            Ok(take(out))
        }
    }

    pub fn unprotect(data: &[u8]) -> Result<Vec<u8>> {
        let input = blob(data);
        let entropy = blob(super::ENTROPY);
        let mut out = CRYPT_INTEGER_BLOB::default();
        unsafe {
            CryptUnprotectData(
                &input,
                None,
                Some(&entropy as *const _),
                None,
                None,
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out,
            )
            .map_err(|e| AppError::Other(format!("Could not decrypt account data: {e}")))?;
            Ok(take(out))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plain_files_are_recognised() {
        assert!(matches!(open(r#"{"accounts":[],"token":null}"#), Ok(Opened::Plain)));
        assert!(open(r#"{"format":"other","data":""}"#).is_err());
    }

    #[cfg(windows)]
    #[test]
    fn roundtrip_and_no_plaintext_on_disk() {
        let json = r#"{"accounts":[{"access_token":"secret-token-123"}],"token":null}"#;
        let sealed = seal(json).unwrap();
        assert!(!sealed.contains("secret-token-123"));
        match open(&sealed).unwrap() {
            Opened::Protected(plain) => assert_eq!(plain, json),
            Opened::Plain => panic!("sealed file read as plain"),
        }
        // Manipulierte Daten dürfen nicht still durchgehen
        let mut file: serde_json::Value = serde_json::from_str(&sealed).unwrap();
        file["data"] = serde_json::Value::String("AAAA".to_string());
        assert!(open(&file.to_string()).is_err());
    }
}

/// Login-Daten auf einem USB-Stick (siehe `crate::portable`): DPAPI geht dort nicht, weil der
/// Stick an fremden PCs steckt. Stattdessen AES-256-GCM mit einem Schlüssel aus dem
/// Stick-Passwort (PBKDF2-HMAC-SHA256). Ohne Passwort sind die Token auf einem verlorenen
/// Stick wertlos.
pub mod stick {
    use crate::error::{AppError, Result};
    use aes_gcm::aead::{Aead, KeyInit};
    use aes_gcm::{Aes256Gcm, Nonce};
    use base64::Engine;
    use rand::RngCore;
    use serde::{Deserialize, Serialize};
    use sha2::Sha256;

    pub const FORMAT: &str = "salami-stick-v1";
    const ROUNDS: u32 = 600_000;
    pub const MIN_PASSWORD_LEN: usize = 4;

    #[derive(Serialize, Deserialize)]
    struct StickFile {
        format: String,
        rounds: u32,
        salt: String,
        nonce: String,
        data: String,
    }

    /// Abgeleiteter Schlüssel samt Salz – bleibt nach dem Entsperren im Speicher, damit
    /// spätere Änderungen (neues Token, Account-Wechsel) ohne erneute Passwortabfrage
    /// gespeichert werden können.
    #[derive(Clone)]
    pub struct StickKey {
        key: [u8; 32],
        salt: Vec<u8>,
        rounds: u32,
    }

    fn b64() -> base64::engine::GeneralPurpose {
        base64::engine::general_purpose::STANDARD
    }

    fn derive(password: &str, salt: &[u8], rounds: u32) -> [u8; 32] {
        let mut key = [0u8; 32];
        pbkdf2::pbkdf2_hmac::<Sha256>(password.as_bytes(), salt, rounds, &mut key);
        key
    }

    impl StickKey {
        /// Neuer Schlüssel mit frischem Salz (beim Anlegen des Sticks oder Passwortwechsel).
        pub fn new(password: &str) -> Result<Self> {
            if password.chars().count() < MIN_PASSWORD_LEN {
                return Err(AppError::Other(format!(
                    "Das Passwort muss mindestens {MIN_PASSWORD_LEN} Zeichen haben"
                )));
            }
            let mut salt = vec![0u8; 16];
            rand::thread_rng().fill_bytes(&mut salt);
            Ok(Self { key: derive(password, &salt, ROUNDS), salt, rounds: ROUNDS })
        }

        pub fn seal(&self, json: &str) -> Result<String> {
            let cipher = Aes256Gcm::new_from_slice(&self.key)
                .map_err(|e| AppError::Other(format!("Stick key: {e}")))?;
            let mut nonce = [0u8; 12];
            rand::thread_rng().fill_bytes(&mut nonce);
            let data = cipher
                .encrypt(Nonce::from_slice(&nonce), json.as_bytes())
                .map_err(|_| AppError::Other("Could not encrypt account data".into()))?;
            let file = StickFile {
                format: FORMAT.to_string(),
                rounds: self.rounds,
                salt: b64().encode(&self.salt),
                nonce: b64().encode(nonce),
                data: b64().encode(data),
            };
            Ok(serde_json::to_string_pretty(&file)?)
        }
    }

    /// Ist das eine mit Stick-Passwort verschlüsselte Datei?
    pub fn is_stick_file(contents: &str) -> bool {
        serde_json::from_str::<StickFile>(contents).is_ok_and(|f| f.format == FORMAT)
    }

    /// Entschlüsselt; liefert den Inhalt und den Schlüssel zum späteren Speichern.
    /// Langsam (PBKDF2) – nicht im async-Thread aufrufen.
    pub fn open(contents: &str, password: &str) -> Result<(String, StickKey)> {
        let file: StickFile = serde_json::from_str(contents)
            .map_err(|e| AppError::Other(format!("Account file is damaged: {e}")))?;
        let damaged = |_| AppError::Other("Account file is damaged".to_string());
        let salt = b64().decode(&file.salt).map_err(damaged)?;
        let nonce = b64().decode(&file.nonce).map_err(damaged)?;
        let data = b64().decode(&file.data).map_err(damaged)?;
        if nonce.len() != 12 || !(10_000..=10_000_000).contains(&file.rounds) {
            return Err(AppError::Other("Account file is damaged".into()));
        }
        let key = StickKey { key: derive(password, &salt, file.rounds), salt, rounds: file.rounds };
        let cipher = Aes256Gcm::new_from_slice(&key.key)
            .map_err(|e| AppError::Other(format!("Stick key: {e}")))?;
        let plain = cipher
            .decrypt(Nonce::from_slice(&nonce), data.as_ref())
            .map_err(|_| AppError::Other("Falsches Passwort".into()))?;
        let json = String::from_utf8(plain).map_err(|_| AppError::Other("Account file is damaged".into()))?;
        Ok((json, key))
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn opens_only_with_the_right_password() {
            let key = StickKey::new("salami123").unwrap();
            let sealed = key.seal(r#"{"accounts":[]}"#).unwrap();
            assert!(is_stick_file(&sealed));
            assert!(!sealed.contains("accounts"));
            assert!(open(&sealed, "falsch").is_err());
            let (json, again) = open(&sealed, "salami123").unwrap();
            assert_eq!(json, r#"{"accounts":[]}"#);
            // Mit dem gemerkten Schlüssel neu gespeichert, geht es weiter mit demselben Passwort.
            let resealed = again.seal("x").unwrap();
            assert_eq!(open(&resealed, "salami123").unwrap().0, "x");
        }

        #[test]
        fn short_passwords_are_refused() {
            assert!(StickKey::new("abc").is_err());
        }
    }
}
