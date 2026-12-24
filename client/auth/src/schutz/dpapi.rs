//! Windows-DPAPI, gebunden an den angemeldeten Windows-Benutzer.

use crate::fehler::{Ergebnis, Fehler};
use std::ptr::{null, null_mut};
use windows_sys::Win32::Foundation::LocalFree;
use windows_sys::Win32::Security::Cryptography::{
    CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
};
use zeroize::{Zeroize, Zeroizing};

fn blob(daten: &[u8]) -> Ergebnis<CRYPT_INTEGER_BLOB> {
    Ok(CRYPT_INTEGER_BLOB {
        cbData: daten
            .len()
            .try_into()
            .map_err(|_| Fehler::KontodateiKaputt)?,
        // DPAPI verändert die Eingabe nicht, der Zeiger ist nur im Typ veränderlich.
        pbData: daten.as_ptr().cast_mut(),
    })
}

/// Kopiert das Ergebnis und gibt den Speicher von Windows überschrieben zurück.
fn abholen(aus: CRYPT_INTEGER_BLOB) -> Zeroizing<Vec<u8>> {
    if aus.pbData.is_null() {
        return Zeroizing::new(Vec::new());
    }
    // SAFETY: Nach Erfolg zeigt pbData auf cbData Bytes, die uns gehören und mit LocalFree freizugeben sind.
    unsafe {
        let bytes = std::slice::from_raw_parts_mut(aus.pbData, aus.cbData as usize);
        let kopie = Zeroizing::new(bytes.to_vec());
        bytes.zeroize();
        LocalFree(aus.pbData.cast());
        kopie
    }
}

pub(crate) fn verschliessen(klartext: &[u8], zusatz: &[u8]) -> Ergebnis<Vec<u8>> {
    let (ein, zusatz) = (blob(klartext)?, blob(zusatz)?);
    let mut aus = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: null_mut(),
    };
    // SAFETY: Alle Zeiger gelten für die Dauer des Aufrufs; `aus` füllt Windows.
    let ok = unsafe {
        CryptProtectData(
            &ein,
            null(),
            &zusatz,
            null(),
            null(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut aus,
        )
    };
    if ok == 0 {
        return Err(Fehler::SchluesselbundGesperrt);
    }
    Ok(abholen(aus).to_vec())
}

pub(crate) fn oeffnen(daten: &[u8], zusatz: &[u8]) -> Ergebnis<Zeroizing<Vec<u8>>> {
    let (ein, zusatz) = (blob(daten)?, blob(zusatz)?);
    let mut aus = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: null_mut(),
    };
    // SAFETY: wie oben.
    let ok = unsafe {
        CryptUnprotectData(
            &ein,
            null_mut(),
            &zusatz,
            null(),
            null(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut aus,
        )
    };
    if ok == 0 {
        return Err(Fehler::KontodateiKaputt);
    }
    Ok(abholen(aus))
}
