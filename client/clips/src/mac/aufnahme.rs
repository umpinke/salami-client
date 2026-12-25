//! Fenster finden, Bilder und Ton entgegennehmen

use super::kodierer::{Bildkodierer, Tonkodierer};
use super::{jetzt, mikros, Gemeinsam};
use crate::fehler::{Grund, Hinweis};
use crate::mischer::{angleichen, Mischer, Tonquelle, RATE};
use crate::protokoll::Rechteck;
use crate::quelle::Zugang;
use crate::spiel;
use crate::strom::{Kleinbild, Tonspur, Zeit, SEKUNDE};
use crate::takt::{Bildtakt, Wahl};
use crate::vorschau;
use block2::RcBlock;
use dispatch2::{DispatchQueue, DispatchRetained};
use objc2::rc::Retained;
use objc2::runtime::{NSObject, NSObjectProtocol, ProtocolObject};
use objc2::{define_class, msg_send, AnyThread, DefinedClass};
use objc2_core_audio_types::{
    kAudioFormatFlagIsFloat, kAudioFormatFlagIsNonInterleaved, AudioBuffer, AudioBufferList,
};
use objc2_core_foundation::CFRetained;
use objc2_core_media::*;
use objc2_core_video::*;
use objc2_foundation::{NSError, NSString};
use objc2_screen_capture_kit::*;
use std::ptr::{null_mut, NonNull};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

const KLEIN: (u32, u32) = (480, 270);
const VERSUCHE: u32 = 6;

fn offen<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

pub fn arbeiten(g: &Arc<Gemeinsam>) {
    let mut fehlschlaege = 0;
    while !g.halt() {
        let fenster = (!g.pause())
            .then(|| spielfenster(g.auftrag.pid as i32))
            .flatten();
        let Some(f) = fenster else {
            if !spiel::laeuft(&g.auftrag) {
                return g.melden(Zugang::Weg);
            }
            thread::sleep(Duration::from_millis(500));
            continue;
        };
        let beginn = Instant::now();
        let r = aufnehmen(g, &f);
        *offen(&g.fenster) = None;
        match r {
            Ok(()) => fehlschlaege = 0,
            Err(e) => {
                eprintln!("Aufnahme: {e}");
                if beginn.elapsed() > Duration::from_secs(30) {
                    fehlschlaege = 0;
                }
                fehlschlaege += 1;
                if fehlschlaege >= VERSUCHE {
                    return g.melden(Zugang::Fehler(Grund::Sonstiges));
                }
                thread::sleep(Duration::from_secs(1));
            }
        }
    }
}

/// Alles, was gerade auf dem Bildschirm ist. `None` auch dann, wenn das System nicht antwortet.
fn inhalt() -> Option<Retained<SCShareableContent>> {
    let (an, antwort) = channel();
    let fertig = RcBlock::new(move |inhalt: *mut SCShareableContent, _: *mut NSError| {
        // Über Threads reicht man nur den Zeiger; gezählt ist er schon.
        let i = unsafe { Retained::retain(inhalt) }.map(|i| Retained::into_raw(i) as usize);
        let _ = an.send(i);
    });
    unsafe {
        SCShareableContent::getShareableContentExcludingDesktopWindows_onScreenWindowsOnly_completionHandler(
            true, true, &fertig,
        );
    }
    let i = antwort.recv_timeout(Duration::from_secs(5)).ok()??;
    unsafe { Retained::from_raw(i as *mut SCShareableContent) }
}

/// Das größte gewöhnliche Fenster des Spiels. Fenster anderer Prozesse kommen nie in Frage.
fn spielfenster(pid: i32) -> Option<Retained<SCWindow>> {
    let alle = unsafe { inhalt()?.windows() };
    let seine = alle.iter().filter(|f| unsafe {
        let r = f.frame();
        f.owningApplication().is_some_and(|a| a.processID() == pid)
            && f.windowLayer() == 0
            && r.size.width >= 200.0
            && r.size.height >= 150.0
    });
    seine.max_by(|a, b| {
        let flaeche = |f: &SCWindow| {
            let r = unsafe { f.frame() };
            r.size.width * r.size.height
        };
        flaeche(a).total_cmp(&flaeche(b))
    })
}

struct Ton {
    mischer: Mischer,
    kodierer: Vec<(Tonspur, Tonkodierer)>,
}

struct Bild {
    kodierer: Bildkodierer,
    takt: Bildtakt,
    klein: Option<Zeit>,
    gemeldet: bool,
    nachholen: bool,
}

// Beide liegen hinter einem Mutex.
unsafe impl Send for Bild {}

struct Empfaenger {
    g: Arc<Gemeinsam>,
    bild: Mutex<Bild>,
    ton: Mutex<Option<Ton>>,
    /// Sagt dem wartenden Thread, dass die Aufnahme zu Ende ist.
    ende: Sender<()>,
}

define_class!(
    #[unsafe(super(NSObject))]
    #[name = "SalamiAufnahme"]
    #[ivars = Empfaenger]
    struct Ziel;

    unsafe impl NSObjectProtocol for Ziel {}

    unsafe impl SCStreamOutput for Ziel {
        #[unsafe(method(stream:didOutputSampleBuffer:ofType:))]
        fn probe(&self, _: &SCStream, probe: &CMSampleBuffer, art: SCStreamOutputType) {
            let e = self.ivars();
            match art {
                SCStreamOutputType::Screen => e.bild(probe),
                SCStreamOutputType::Audio => e.ton(probe, Tonquelle::Spiel),
                SCStreamOutputType::Microphone => e.ton(probe, Tonquelle::Mikrofon),
                _ => {}
            }
        }
    }

    unsafe impl SCStreamDelegate for Ziel {
        #[unsafe(method(stream:didStopWithError:))]
        fn zu_ende(&self, _: &SCStream, fehler: &NSError) {
            eprintln!("ScreenCaptureKit: {}", fehler.localizedDescription());
            let _ = self.ivars().ende.send(());
        }
    }
);

impl Ziel {
    fn neu(e: Empfaenger) -> Retained<Self> {
        let z = Self::alloc().set_ivars(e);
        unsafe { msg_send![super(z), init] }
    }
}

impl Empfaenger {
    fn bild(&self, probe: &CMSampleBuffer) {
        // Ohne Bild heißt: Es hat sich nichts geändert.
        let Some(bild) = (unsafe { probe.image_buffer() }) else {
            return;
        };
        let zeit = mikros(unsafe { probe.presentation_time_stamp() });
        let mut b = offen(&self.bild);
        let wahl = b.takt.waehlen(zeit);
        if wahl == Wahl::Auslassen {
            return;
        }
        let schluessel = wahl == Wahl::AlsSchluessel || b.nachholen;
        b.nachholen = b.kodierer.hinein(&bild, zeit, schluessel).is_err() && schluessel;
        if !b.gemeldet {
            b.gemeldet = true;
            self.g.melden(Zugang::Laeuft {
                kodierer: "VideoToolbox".into(),
            });
        }
        if b.klein.is_none_or(|k| zeit - k >= SEKUNDE) {
            b.klein = Some(zeit);
            if let Some(rgb) = verkleinern(&bild) {
                let jpeg = vorschau::jpeg(&rgb).into();
                self.g.melden(Zugang::Kleinbild(Kleinbild { zeit, jpeg }));
            }
        }
    }

    fn ton(&self, probe: &CMSampleBuffer, quelle: Tonquelle) {
        let Some(werte) = (unsafe { werte(probe) }) else {
            return;
        };
        let zeit = mikros(unsafe { probe.presentation_time_stamp() });
        if let Some(t) = &mut *offen(&self.ton) {
            t.mischer.dazu(quelle, zeit, &werte);
        }
    }

    /// Kodiert, was an Ton fertig gemischt ist; auch wenn gerade niemand etwas liefert.
    fn ton_weiter(&self) {
        let mut ton = offen(&self.ton);
        let Some(t) = &mut *ton else { return };
        for b in t.mischer.bloecke(jetzt()) {
            for (s, k) in &mut t.kodierer {
                let werte = match s {
                    Tonspur::Mischung => &b.mischung,
                    Tonspur::NurSpiel => &b.nur_spiel,
                };
                if let Ok(Some(p)) = k.block(b.zeit, werte) {
                    self.g.melden(Zugang::Ton(*s, p));
                }
            }
        }
    }
}

/// Ton einer Probe als Stereo mit 48 kHz
unsafe fn werte(probe: &CMSampleBuffer) -> Option<Vec<f32>> {
    let format = unsafe { probe.format_description()? };
    let f = unsafe { CMAudioFormatDescriptionGetStreamBasicDescription(&format).as_ref()? };
    let kanaele = f.mChannelsPerFrame as usize;
    // Platz für eine Liste mit so vielen Puffern, wie es Kanäle gibt
    let groesse = size_of::<AudioBufferList>() + kanaele * size_of::<AudioBuffer>();
    let mut lager = vec![0u64; groesse.div_ceil(8)];
    let liste = lager.as_mut_ptr().cast::<AudioBufferList>();
    let mut halter = null_mut();
    let stand = unsafe {
        probe.audio_buffer_list_with_retained_block_buffer(
            null_mut(),
            liste,
            groesse,
            None,
            None,
            0,
            &mut halter,
        )
    };
    // Solange er lebt, gelten die Zeiger in der Liste.
    let _halter = NonNull::new(halter).map(|h| unsafe { CFRetained::from_raw(h) });
    if stand != 0 {
        return None;
    }
    let puffer = unsafe {
        let n = (*liste).mNumberBuffers as usize;
        std::slice::from_raw_parts((&raw const (*liste).mBuffers).cast::<AudioBuffer>(), n)
    };
    let als_zahl = |b: &AudioBuffer| -> Option<Vec<f32>> {
        let bytes = b.mDataByteSize as usize;
        if b.mData.is_null() {
            return None;
        }
        let ist_float = f.mFormatFlags & kAudioFormatFlagIsFloat != 0;
        match (ist_float, f.mBitsPerChannel) {
            (true, 32) => Some(
                unsafe { std::slice::from_raw_parts(b.mData.cast::<f32>(), bytes / 4) }.to_vec(),
            ),
            (false, 16) => {
                let w = unsafe { std::slice::from_raw_parts(b.mData.cast::<i16>(), bytes / 2) };
                Some(w.iter().map(|w| f32::from(*w) / 32768.0).collect())
            }
            _ => None,
        }
    };
    let getrennt = f.mFormatFlags & kAudioFormatFlagIsNonInterleaved != 0;
    let je: Vec<Vec<f32>> = puffer.iter().map(als_zahl).collect::<Option<_>>()?;
    let rate = f.mSampleRate as u32;
    if !getrennt {
        return Some(angleichen(je.first()?, kanaele, rate));
    }
    let (links, rechts) = (je.first()?, je.get(1).or(je.first())?);
    let abwechselnd: Vec<f32> = links
        .iter()
        .zip(rechts)
        .flat_map(|(l, r)| [*l, *r])
        .collect();
    Some(angleichen(&abwechselnd, 2, rate))
}

/// Kleines RGB-Bild aus NV12, BT.709 mit begrenztem Umfang
fn verkleinern(b: &CVPixelBuffer) -> Option<image::RgbImage> {
    let nur_lesen = CVPixelBufferLockFlags::ReadOnly;
    if unsafe { CVPixelBufferLockBaseAddress(b, nur_lesen) } != 0 {
        return None;
    }
    let ebene = |n: usize| {
        let ab = CVPixelBufferGetBaseAddressOfPlane(b, n)
            .cast::<u8>()
            .cast_const();
        (!ab.is_null()).then(|| (ab, CVPixelBufferGetBytesPerRowOfPlane(b, n)))
    };
    let (breite, hoehe) = (CVPixelBufferGetWidth(b), CVPixelBufferGetHeight(b));
    let raus = ebene(0).zip(ebene(1)).map(|((hell, hz), (farbe, fz))| {
        image::RgbImage::from_fn(KLEIN.0, KLEIN.1, |x, y| {
            let (x, y) = (
                x as usize * breite / KLEIN.0 as usize,
                y as usize * hoehe / KLEIN.1 as usize,
            );
            let lesen = |ab: *const u8, ort: usize| f32::from(unsafe { ab.add(ort).read() });
            let l = (lesen(hell, y * hz + x) - 16.0) * 1.164;
            let ort = y / 2 * fz + x / 2 * 2;
            let (u, v) = (lesen(farbe, ort) - 128.0, lesen(farbe, ort + 1) - 128.0);
            let rgb = [l + 1.793 * v, l - 0.213 * u - 0.533 * v, l + 2.112 * u];
            image::Rgb(rgb.map(|w| w.clamp(0.0, 255.0) as u8))
        })
    });
    unsafe { CVPixelBufferUnlockBaseAddress(b, nur_lesen) };
    raus
}

fn ton_neu(g: &Gemeinsam) -> Option<Ton> {
    let a = &g.auftrag;
    if !a.spielton && !a.mikrofon {
        return None;
    }
    let mut spuren = vec![Tonspur::Mischung];
    if a.spielton && a.mikrofon {
        spuren.push(Tonspur::NurSpiel);
    }
    let mut mischer = Mischer::neu(a.spiel_laut, a.mikrofon_laut);
    let mut kodierer = vec![];
    for s in spuren {
        match Tonkodierer::neu() {
            Ok(k) => {
                g.melden(Zugang::Tonformat(s, k.format.clone()));
                kodierer.push((s, k));
            }
            Err(e) => {
                eprintln!("AAC: {e}");
                g.melden(Zugang::Hinweis(Hinweis::KeinSpielton));
                return None;
            }
        }
    }
    mischer.beginnen(jetzt());
    Some(Ton { mischer, kodierer })
}

/// Läuft, bis das Fenster zu ist, jemand pausiert oder Schluss macht.
fn aufnehmen(g: &Arc<Gemeinsam>, f: &SCWindow) -> Result<(), String> {
    let a = &g.auftrag;
    let (ende, zu_ende) = channel();
    let kodierer = Bildkodierer::neu(g).map_err(|e| format!("VideoToolbox: {e}"))?;
    let ziel = Ziel::neu(Empfaenger {
        g: g.clone(),
        bild: Mutex::new(Bild {
            kodierer,
            takt: Bildtakt::neu(a.bild.bilder),
            klein: None,
            gemeldet: false,
            nachholen: false,
        }),
        ton: Mutex::new(ton_neu(g)),
        ende,
    });
    let strom = unsafe {
        let filter = SCContentFilter::initWithDesktopIndependentWindow(SCContentFilter::alloc(), f);
        let e = SCStreamConfiguration::new();
        e.setWidth(a.bild.breite as usize);
        e.setHeight(a.bild.hoehe as usize);
        e.setScalesToFit(true);
        e.setPreservesAspectRatio(true);
        e.setMinimumFrameInterval(CMTime::new(1, a.bild.bilder as i32));
        e.setPixelFormat(kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange);
        e.setColorMatrix(kCVImageBufferYCbCrMatrix_ITU_R_709_2);
        e.setQueueDepth(6);
        e.setIgnoreShadowsSingleWindow(true);
        e.setCapturesAudio(a.spielton);
        e.setSampleRate(RATE as isize);
        e.setChannelCount(2);
        e.setCaptureMicrophone(a.mikrofon);
        if let Some(m) = &a.mikrofon_geraet {
            e.setMicrophoneCaptureDeviceID(Some(&NSString::from_str(m)));
        }
        let als_ende = ProtocolObject::from_ref(&*ziel);
        SCStream::initWithFilter_configuration_delegate(
            SCStream::alloc(),
            &filter,
            &e,
            Some(als_ende),
        )
    };
    let mut arten = vec![(SCStreamOutputType::Screen, "bild")];
    if a.spielton {
        arten.push((SCStreamOutputType::Audio, "ton"));
    }
    if a.mikrofon {
        arten.push((SCStreamOutputType::Microphone, "mikrofon"));
    }
    let mut schlangen: Vec<DispatchRetained<DispatchQueue>> = vec![];
    for (art, name) in arten {
        let q = DispatchQueue::new(&format!("salami.clips.{name}"), None);
        let als_ausgang = ProtocolObject::from_ref(&*ziel);
        unsafe { strom.addStreamOutput_type_sampleHandlerQueue_error(als_ausgang, art, Some(&q)) }
            .map_err(|e| e.localizedDescription().to_string())?;
        schlangen.push(q);
    }
    let (an, gestartet) = channel();
    let los = RcBlock::new(move |f: *mut NSError| {
        let f = unsafe { f.as_ref() }.map(|f| f.localizedDescription().to_string());
        let _ = an.send(f);
    });
    unsafe { strom.startCaptureWithCompletionHandler(Some(&los)) };
    match gestartet.recv_timeout(Duration::from_secs(10)) {
        Ok(None) => {}
        Ok(Some(f)) => return Err(f),
        Err(_) => return Err("ScreenCaptureKit antwortet nicht".into()),
    }
    let mut nachsehen = Instant::now();
    while !g.halt() && !g.pause() {
        if zu_ende.recv_timeout(Duration::from_millis(20)).is_ok() {
            break;
        }
        ziel.ivars().ton_weiter();
        if nachsehen.elapsed() > Duration::from_secs(1) {
            nachsehen = Instant::now();
            *offen(&g.fenster) = lage(f);
            if !spiel::laeuft(&g.auftrag) {
                break;
            }
        }
    }
    let (an, gestoppt) = channel();
    let halt = RcBlock::new(move |_: *mut NSError| {
        let _ = an.send(());
    });
    unsafe { strom.stopCaptureWithCompletionHandler(Some(&halt)) };
    let _ = gestoppt.recv_timeout(Duration::from_secs(3));
    Ok(())
}

fn lage(f: &SCWindow) -> Option<Rechteck> {
    let r = unsafe { f.frame() };
    Some(Rechteck {
        x: r.origin.x as i32,
        y: r.origin.y as i32,
        breite: r.size.width as u32,
        hoehe: r.size.height as u32,
    })
}
