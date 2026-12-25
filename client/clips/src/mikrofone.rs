//! Welche Mikrofone es gibt. Zum Auflisten wird keins geöffnet.

use serde::Serialize;

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Mikrofon {
    /// So steht es in `microphone_device_id`.
    pub id: String,
    pub name: String,
}

/// Leer auch dann, wenn das System nicht antwortet; dann gilt das Standardgerät. Kann etwas dauern.
pub fn liste() -> Vec<Mikrofon> {
    if crate::kuenstlich() {
        return ["Headset", "Webcam"]
            .map(|n| Mikrofon {
                id: n.to_lowercase(),
                name: n.into(),
            })
            .into();
    }
    system()
}

#[cfg(windows)]
fn system() -> Vec<Mikrofon> {
    use windows::core::Result;
    use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
    use windows::Win32::Media::Audio::{
        eCapture, IMMDeviceEnumerator, MMDeviceEnumerator, DEVICE_STATE_ACTIVE,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
        COINIT_MULTITHREADED, STGM_READ,
    };

    unsafe fn alle() -> Result<Vec<Mikrofon>> {
        unsafe {
            let e: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let l = e.EnumAudioEndpoints(eCapture, DEVICE_STATE_ACTIVE)?;
            let mut raus = vec![];
            for n in 0..l.GetCount()? {
                let g = l.Item(n)?;
                let id = g.GetId()?;
                let text = id.to_string();
                CoTaskMemFree(Some(id.0.cast()));
                let name = g
                    .OpenPropertyStore(STGM_READ)?
                    .GetValue(&PKEY_Device_FriendlyName)?;
                if let Ok(id) = text {
                    raus.push(Mikrofon {
                        id,
                        name: name.to_string(),
                    });
                }
            }
            Ok(raus)
        }
    }

    // Ein eigener Thread, damit COM hier so eingerichtet ist, wie wir es brauchen.
    let t = std::thread::spawn(|| unsafe {
        let da = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
        let r = alle();
        if da {
            CoUninitialize();
        }
        r.unwrap_or_else(|e| {
            log::warn!("Mikrofone: {e}");
            vec![]
        })
    });
    t.join().unwrap_or_default()
}

#[cfg(target_os = "macos")]
fn system() -> Vec<Mikrofon> {
    use objc2_av_foundation::{AVCaptureDevice, AVMediaTypeAudio};
    #[allow(deprecated)]
    let geraete = unsafe {
        let Some(ton) = AVMediaTypeAudio else {
            return vec![];
        };
        AVCaptureDevice::devicesWithMediaType(ton)
    };
    let eins = |g: objc2::rc::Retained<AVCaptureDevice>| unsafe {
        Mikrofon {
            id: g.uniqueID().to_string(),
            name: g.localizedName().to_string(),
        }
    };
    geraete.iter().map(eins).collect()
}

#[cfg(not(any(windows, target_os = "macos")))]
fn system() -> Vec<Mikrofon> {
    vec![]
}
