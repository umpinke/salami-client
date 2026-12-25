//! Ton des Spiels (nur dieses Prozesses und seiner Kinder) und, wenn gewünscht, das Mikrofon

use super::kodierer::Tonkodierer;
use super::{jetzt, Gemeinsam};
use crate::fehler::Hinweis;
use crate::mischer::{Mischer, Tonquelle, RATE};
use crate::quelle::Zugang;
use crate::strom::{Tonspur, SEKUNDE};
use std::mem::ManuallyDrop;
use std::sync::mpsc::{channel, Sender};
use std::thread;
use std::time::{Duration, Instant};
use windows::core::{implement, IUnknown, Interface, Ref, Result, HRESULT, PCWSTR};
use windows::Win32::Foundation::{E_FAIL, E_POINTER};
use windows::Win32::Media::Audio::*;
use windows::Win32::Media::Multimedia::WAVE_FORMAT_IEEE_FLOAT;
use windows::Win32::System::Com::StructuredStorage::{
    PROPVARIANT, PROPVARIANT_0, PROPVARIANT_0_0, PROPVARIANT_0_0_0,
};
use windows::Win32::System::Com::{CoCreateInstance, BLOB, CLSCTX_ALL};
use windows::Win32::System::Variant::VT_BLOB;

/// Puffer von Windows, in 100 Nanosekunden
const PUFFER: i64 = 2_000_000;
/// Abstand der Versuche, ein verschwundenes Gerät wieder zu öffnen
const NEU: Duration = Duration::from_secs(3);

struct Leser {
    client: IAudioClient,
    holen: IAudioCaptureClient,
}

impl Leser {
    fn neu(client: IAudioClient, schalter: u32) -> Result<Self> {
        let f = WAVEFORMATEX {
            wFormatTag: WAVE_FORMAT_IEEE_FLOAT as u16,
            nChannels: 2,
            nSamplesPerSec: RATE,
            nAvgBytesPerSec: RATE * 8,
            nBlockAlign: 8,
            wBitsPerSample: 32,
            cbSize: 0,
        };
        // Windows rechnet um, was das Gerät anders liefert.
        let schalter =
            schalter | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY;
        unsafe {
            client.Initialize(AUDCLNT_SHAREMODE_SHARED, schalter, PUFFER, 0, &f, None)?;
            let holen = client.GetService()?;
            client.Start()?;
            Ok(Self { client, holen })
        }
    }

    fn lesen(&self, quelle: Tonquelle, m: &mut Mischer) -> Result<()> {
        unsafe {
            while self.holen.GetNextPacketSize()? > 0 {
                let (mut ab, mut anzahl, mut schalter, mut wann) = (std::ptr::null_mut(), 0, 0, 0);
                self.holen
                    .GetBuffer(&mut ab, &mut anzahl, &mut schalter, None, Some(&mut wann))?;
                let hat = |s: _AUDCLNT_BUFFERFLAGS| schalter & s.0 as u32 != 0;
                let zeit = match wann {
                    w if w > 0 && !hat(AUDCLNT_BUFFERFLAGS_TIMESTAMP_ERROR) => (w / 10) as i64,
                    _ => jetzt() - i64::from(anzahl) * SEKUNDE / i64::from(RATE),
                };
                if !hat(AUDCLNT_BUFFERFLAGS_SILENT) && !ab.is_null() {
                    let werte = std::slice::from_raw_parts(ab.cast::<f32>(), anzahl as usize * 2);
                    m.dazu(quelle, zeit, werte);
                }
                self.holen.ReleaseBuffer(anzahl)?;
            }
        }
        Ok(())
    }
}

impl Drop for Leser {
    fn drop(&mut self) {
        let _ = unsafe { self.client.Stop() };
    }
}

#[implement(IActivateAudioInterfaceCompletionHandler)]
struct Fertig(Sender<Result<IAudioClient>>);

impl IActivateAudioInterfaceCompletionHandler_Impl for Fertig_Impl {
    fn ActivateCompleted(&self, r: Ref<IActivateAudioInterfaceAsyncOperation>) -> Result<()> {
        let ergebnis = || unsafe {
            let (mut stand, mut was) = (HRESULT(0), None::<IUnknown>);
            r.ok()?.GetActivateResult(&mut stand, &mut was)?;
            stand.ok()?;
            was.ok_or(E_POINTER)?.cast()
        };
        let _ = self.0.send(ergebnis());
        Ok(())
    }
}

/// Seit Windows 10 Build 20348; vorher schlägt das Öffnen fehl und der Clip bleibt ohne Spielton.
fn spielton(pid: u32) -> Result<Leser> {
    let mut wunsch = AUDIOCLIENT_ACTIVATION_PARAMS {
        ActivationType: AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK,
        Anonymous: AUDIOCLIENT_ACTIVATION_PARAMS_0 {
            ProcessLoopbackParams: AUDIOCLIENT_PROCESS_LOOPBACK_PARAMS {
                TargetProcessId: pid,
                ProcessLoopbackMode: PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE,
            },
        },
    };
    // Der Wert zeigt nur auf `wunsch`; er darf ihn nicht freigeben.
    let wert = ManuallyDrop::new(PROPVARIANT {
        Anonymous: PROPVARIANT_0 {
            Anonymous: ManuallyDrop::new(PROPVARIANT_0_0 {
                vt: VT_BLOB,
                wReserved1: 0,
                wReserved2: 0,
                wReserved3: 0,
                Anonymous: PROPVARIANT_0_0_0 {
                    blob: BLOB {
                        cbSize: size_of_val(&wunsch) as u32,
                        pBlobData: (&raw mut wunsch).cast(),
                    },
                },
            }),
        },
    });
    let (an, ergebnis) = channel();
    let fertig: IActivateAudioInterfaceCompletionHandler = Fertig(an).into();
    let client = unsafe {
        let _vorgang = ActivateAudioInterfaceAsync(
            VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK,
            &IAudioClient::IID,
            Some(&*wert),
            &fertig,
        )?;
        // Bis hierhin müssen `wunsch` und `fertig` leben.
        ergebnis
            .recv_timeout(Duration::from_secs(5))
            .map_err(|_| E_FAIL)??
    };
    Leser::neu(client, AUDCLNT_STREAMFLAGS_LOOPBACK)
}

fn mikrofon(geraet: Option<&str>) -> Result<Leser> {
    unsafe {
        let alle: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let gewaehlt = geraet.and_then(|g| {
            let g: Vec<u16> = g.encode_utf16().chain([0]).collect();
            alle.GetDevice(PCWSTR(g.as_ptr())).ok()
        });
        let g = match gewaehlt {
            Some(g) => g,
            None => alle.GetDefaultAudioEndpoint(eCapture, eConsole)?,
        };
        Leser::neu(g.Activate(CLSCTX_ALL, None)?, 0)
    }
}

type Oeffnen<'a> = Box<dyn Fn() -> Result<Leser> + 'a>;

/// Eine Quelle, die verschwinden und wiederkommen darf
struct Dauerhaft<'a> {
    was: Tonquelle,
    oeffnen: Oeffnen<'a>,
    leser: Option<Leser>,
    versuch: Option<Instant>,
    hinweis: Option<Hinweis>,
}

impl Dauerhaft<'_> {
    fn lesen(&mut self, m: &mut Mischer, an: &Sender<Zugang>) {
        if self.leser.is_none() && self.versuch.is_none_or(|v| v.elapsed() > NEU) {
            self.versuch = Some(Instant::now());
            match (self.oeffnen)() {
                Ok(l) => self.leser = Some(l),
                Err(e) => {
                    if let Some(h) = self.hinweis.take() {
                        eprintln!("{:?}: {e}", self.was);
                        let _ = an.send(Zugang::Hinweis(h));
                    }
                }
            }
        }
        if self
            .leser
            .as_ref()
            .is_some_and(|l| l.lesen(self.was, m).is_err())
        {
            self.leser = None;
        }
    }
}

pub fn arbeiten(g: &Gemeinsam, an: &Sender<Zugang>) {
    let a = &g.auftrag;
    let mut quellen = vec![];
    let quelle = |was, oeffnen, hinweis| Dauerhaft {
        was,
        oeffnen,
        leser: None,
        versuch: None,
        hinweis: Some(hinweis),
    };
    if a.spielton {
        let auf: Oeffnen = Box::new(|| spielton(a.pid));
        quellen.push(quelle(Tonquelle::Spiel, auf, Hinweis::KeinSpielton));
    }
    if a.mikrofon {
        let auf: Oeffnen = Box::new(|| mikrofon(a.mikrofon_geraet.as_deref()));
        quellen.push(quelle(Tonquelle::Mikrofon, auf, Hinweis::KeinMikrofon));
    }
    // Die zweite Spur lohnt nur, wenn sie sich von der ersten unterscheidet.
    let mut spuren = vec![Tonspur::Mischung];
    if a.mikrofon && a.spielton {
        spuren.push(Tonspur::NurSpiel);
    }
    while !g.halt() {
        if g.pause() {
            // Beim Pausieren sind auch die Geräte zu, das Mikrofonzeichen in der Taskleiste verschwindet.
            for q in &mut quellen {
                (q.leser, q.versuch) = (None, None);
            }
            thread::sleep(Duration::from_millis(50));
            continue;
        }
        if let Err(e) = strecke(g, an, &mut quellen, &spuren) {
            eprintln!("Ton: {e}");
            if a.spielton {
                let _ = an.send(Zugang::Hinweis(Hinweis::KeinSpielton));
            }
            return;
        }
    }
}

/// Bis zur nächsten Pause
fn strecke(
    g: &Gemeinsam,
    an: &Sender<Zugang>,
    quellen: &mut [Dauerhaft],
    spuren: &[Tonspur],
) -> Result<()> {
    let a = &g.auftrag;
    let mut kodierer = vec![];
    for s in spuren {
        let k = Tonkodierer::neu()?;
        let _ = an.send(Zugang::Tonformat(*s, k.format.clone()));
        kodierer.push((*s, k));
    }
    let mut m = Mischer::neu(a.spiel_laut, a.mikrofon_laut);
    m.beginnen(jetzt());
    while !g.halt() && !g.pause() {
        for q in quellen.iter_mut() {
            q.lesen(&mut m, an);
        }
        for b in m.bloecke(jetzt()) {
            for (s, k) in &mut kodierer {
                let werte = match s {
                    Tonspur::Mischung => &b.mischung,
                    Tonspur::NurSpiel => &b.nur_spiel,
                };
                k.block(b.zeit, werte, &mut |p| {
                    let _ = an.send(Zugang::Ton(*s, p));
                })?;
            }
        }
        thread::sleep(Duration::from_millis(10));
    }
    Ok(())
}
