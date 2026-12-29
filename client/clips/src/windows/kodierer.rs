//! H.264 und AAC mit Media Foundation

use crate::einstellungen::Bildwerte;
use crate::h264;
use crate::mischer::{pegel, BLOCK, RATE};
use crate::strom::{Bildformat, Paket, Tonformat, Zeit};
use std::collections::VecDeque;
use std::mem::ManuallyDrop;
use std::thread;
use std::time::{Duration, Instant};
use windows::core::{Interface, Result, GUID};
use windows::Win32::Foundation::E_FAIL;
use windows::Win32::Media::MediaFoundation::*;
use windows::Win32::System::Com::{CoCreateInstance, CoTaskMemFree, CLSCTX_INPROC_SERVER};
use windows::Win32::System::Variant::VARIANT;

/// Media Foundation zählt in 100 Nanosekunden.
const JE_US: i64 = 10;

fn paar(oben: u32, unten: u32) -> u64 {
    u64::from(oben) << 32 | u64::from(unten)
}

/// Bytes eines Attributs; leer, wenn es fehlt
fn blob(a: &IMFAttributes, was: &GUID) -> Vec<u8> {
    unsafe {
        let laenge = a.GetBlobSize(was).unwrap_or(0);
        let mut b = vec![0; laenge as usize];
        match a.GetBlob(was, &mut b, None) {
            Ok(()) => b,
            Err(_) => vec![],
        }
    }
}

fn bytes(s: &IMFSample) -> Result<Vec<u8>> {
    unsafe {
        let b = s.ConvertToContiguousBuffer()?;
        let (mut ab, mut laenge) = (std::ptr::null_mut(), 0);
        b.Lock(&mut ab, None, Some(&mut laenge))?;
        let kopie = std::slice::from_raw_parts(ab, laenge as usize).to_vec();
        b.Unlock()?;
        Ok(kopie)
    }
}

pub fn probe_aus(daten: &[u8]) -> Result<IMFSample> {
    unsafe {
        let b = MFCreateMemoryBuffer(daten.len() as u32)?;
        let mut ab = std::ptr::null_mut();
        b.Lock(&mut ab, None, None)?;
        std::ptr::copy_nonoverlapping(daten.as_ptr(), ab, daten.len());
        b.Unlock()?;
        b.SetCurrentLength(daten.len() as u32)?;
        let s = MFCreateSample()?;
        s.AddBuffer(&b)?;
        Ok(s)
    }
}

/// Ein Schritt aus dem Kodierer: `None`, wenn er gerade nichts hat
fn abholen(mft: &IMFTransform) -> Result<Option<IMFSample>> {
    unsafe {
        let info = mft.GetOutputStreamInfo(0)?;
        let selbst = MFT_OUTPUT_STREAM_PROVIDES_SAMPLES.0 | MFT_OUTPUT_STREAM_CAN_PROVIDE_SAMPLES.0;
        let unsere = match info.dwFlags & selbst as u32 {
            0 => {
                let s = MFCreateSample()?;
                s.AddBuffer(&MFCreateMemoryBuffer(info.cbSize.max(1 << 16))?)?;
                Some(s)
            }
            _ => None,
        };
        let mut aus = [MFT_OUTPUT_DATA_BUFFER {
            dwStreamID: 0,
            pSample: ManuallyDrop::new(unsere),
            dwStatus: 0,
            pEvents: ManuallyDrop::new(None),
        }];
        let mut stand = 0;
        let r = mft.ProcessOutput(0, &mut aus, &mut stand);
        let probe = ManuallyDrop::take(&mut aus[0].pSample);
        drop(ManuallyDrop::take(&mut aus[0].pEvents));
        match r {
            Ok(()) => Ok(probe),
            Err(e) if e.code() == MF_E_TRANSFORM_NEED_MORE_INPUT => Ok(None),
            // Der Kodierer legt sein Format neu fest: das erste nehmen, das er anbietet.
            Err(e) if e.code() == MF_E_TRANSFORM_STREAM_CHANGE => {
                let t = mft.GetOutputAvailableType(0, 0)?;
                mft.SetOutputType(0, &t, 0)?;
                Ok(None)
            }
            Err(e) => Err(e),
        }
    }
}

/// Kennung des Herstellers, wie sie Kodierer in Grafikkarten nennen
fn hersteller(wahl: &str) -> Option<&'static str> {
    match wahl {
        "nvenc" => Some("VEN_10DE"),
        "amf" => Some("VEN_1002"),
        "quick_sync" => Some("VEN_8086"),
        _ => None,
    }
}

fn text(a: &IMFActivate, was: &GUID) -> String {
    unsafe {
        let laenge = a.GetStringLength(was).unwrap_or(0) as usize;
        let mut b = vec![0u16; laenge + 1];
        let _ = a.GetString(was, &mut b, None);
        String::from_utf16_lossy(&b[..laenge])
    }
}

pub struct Angebot {
    pub name: String,
    pub activate: IMFActivate,
    /// Rechnet auf dem Prozessor, also dort, wo auch das Spiel seine Zeit braucht.
    pub prozessor: bool,
}

/// Kodierer in der Reihenfolge, in der sie versucht werden. Hinter dem Gewünschten kommen die übrigen, zuletzt der
/// von Windows, der auf dem Prozessor rechnet.
pub fn angebot(wahl: &str) -> Vec<Angebot> {
    let art = MFT_REGISTER_TYPE_INFO {
        guidMajorType: MFMediaType_Video,
        guidSubtype: MFVideoFormat_H264,
    };
    let suchen = |schalter: MFT_ENUM_FLAG| -> Vec<(String, IMFActivate)> {
        let (mut liste, mut anzahl) = (std::ptr::null_mut(), 0);
        unsafe {
            let r = MFTEnumEx(
                MFT_CATEGORY_VIDEO_ENCODER,
                schalter | MFT_ENUM_FLAG_SORTANDFILTER,
                None,
                Some(&art),
                &mut liste,
                &mut anzahl,
            );
            if r.is_err() || liste.is_null() {
                return vec![];
            }
            let alle: Vec<_> = (0..anzahl as usize)
                .filter_map(|i| liste.add(i).read())
                .collect();
            CoTaskMemFree(Some(liste.cast()));
            alle.into_iter()
                .map(|a| {
                    let wer = text(&a, &MFT_ENUM_HARDWARE_VENDOR_ID_Attribute);
                    let name = text(&a, &MFT_FRIENDLY_NAME_Attribute);
                    (format!("{name} {wer}"), a)
                })
                .collect()
        }
    };
    let mut raus = match wahl {
        "software" => vec![],
        _ => suchen(MFT_ENUM_FLAG_HARDWARE),
    };
    if let Some(h) = hersteller(wahl) {
        raus.sort_by_key(|(name, _)| !name.contains(h));
    }
    let grafik = raus.len();
    raus.extend(suchen(MFT_ENUM_FLAG_SYNCMFT));
    let raus = raus.into_iter().enumerate();
    raus.map(|(i, (name, activate))| Angebot {
        name,
        activate,
        prozessor: i >= grafik,
    })
    .collect()
}

pub struct Bildkodierer {
    mft: IMFTransform,
    regler: Option<ICodecAPI>,
    /// Nur bei Grafikkarten: Sie melden, wann sie etwas brauchen oder haben.
    ereignisse: Option<IMFMediaEventGenerator>,
    /// So viele Bilder nimmt die Grafikkarte gerade an.
    bereit: u32,
    /// Kann Bilder direkt aus dem Speicher der Grafikkarte lesen.
    pub in_grafik: bool,
    fertig: VecDeque<IMFSample>,
    werte: Bildwerte,
    format: Option<Bildformat>,
    dauer: i64,
}

impl Bildkodierer {
    pub fn neu(a: &IMFActivate, w: Bildwerte, geraet: &IMFDXGIDeviceManager) -> Result<Self> {
        unsafe {
            let mft: IMFTransform = a.ActivateObject()?;
            let eigenschaften = mft.GetAttributes().ok();
            let zahl = |was: &GUID| {
                let a = eigenschaften.as_ref();
                a.and_then(|a| a.GetUINT32(was).ok()).unwrap_or(0) != 0
            };
            let asynchron = zahl(&MF_TRANSFORM_ASYNC);
            let in_grafik = zahl(&MF_SA_D3D11_AWARE);
            if let (true, Some(e)) = (asynchron, &eigenschaften) {
                e.SetUINT32(&MF_TRANSFORM_ASYNC_UNLOCK, 1)?;
            }
            if in_grafik {
                mft.ProcessMessage(MFT_MESSAGE_SET_D3D_MANAGER, geraet.as_raw() as usize)?;
            }
            let regler: Option<ICodecAPI> = mft.cast().ok();
            // Nicht jeder kann alles. Was fehlt, gleicht `Bildtakt` mit eigenen Schlüsselbildern aus.
            let setzen = |was: &GUID, wert: VARIANT| {
                if let Some(r) = &regler {
                    let _ = r.SetValue(was, &wert);
                }
            };
            let bits = w.kbits * 1000;
            let art = eAVEncCommonRateControlMode_PeakConstrainedVBR.0 as u32;
            setzen(&CODECAPI_AVEncCommonRateControlMode, art.into());
            setzen(&CODECAPI_AVEncCommonMeanBitRate, bits.into());
            setzen(&CODECAPI_AVEncCommonMaxBitRate, (bits / 2 * 3).into());
            setzen(&CODECAPI_AVEncMPVGOPSize, w.bilder.into());
            setzen(&CODECAPI_AVEncMPVDefaultBPictureCount, 0u32.into());
            setzen(&CODECAPI_AVLowLatencyMode, true.into());

            // Erst die Ausgabe, dann die Eingabe: Andersherum lehnt der Kodierer ab.
            let aus = typ(&MFVideoFormat_H264, w)?;
            aus.SetUINT32(&MF_MT_AVG_BITRATE, bits)?;
            aus.SetUINT32(&MF_MT_MPEG2_PROFILE, eAVEncH264VProfile_High.0 as u32)?;
            mft.SetOutputType(0, &aus, 0)?;
            let ein = typ(&MFVideoFormat_NV12, w)?;
            mft.SetInputType(0, &ein, 0)?;
            mft.ProcessMessage(MFT_MESSAGE_NOTIFY_BEGIN_STREAMING, 0)?;
            mft.ProcessMessage(MFT_MESSAGE_NOTIFY_START_OF_STREAM, 0)?;
            Ok(Self {
                ereignisse: match asynchron {
                    true => Some(mft.cast()?),
                    false => None,
                },
                mft,
                regler,
                bereit: 0,
                in_grafik,
                fertig: VecDeque::new(),
                werte: w,
                format: None,
                dauer: 10_000_000 / i64::from(w.bilder.max(1)),
            })
        }
    }

    /// `false`: Der Kodierer kommt nicht nach, das Bild fällt aus.
    pub fn hinein(&mut self, s: &IMFSample, zeit: Zeit, schluessel: bool) -> Result<bool> {
        unsafe {
            s.SetSampleTime(zeit * JE_US)?;
            s.SetSampleDuration(self.dauer)?;
            let bis = Instant::now() + Duration::from_millis(30);
            while self.ereignisse.is_some() && self.bereit == 0 {
                self.hoeren()?;
                if self.bereit == 0 {
                    if Instant::now() > bis {
                        return Ok(false);
                    }
                    thread::sleep(Duration::from_millis(1));
                }
            }
            if let (true, Some(r)) = (schluessel, &self.regler) {
                let _ = r.SetValue(&CODECAPI_AVEncVideoForceKeyFrame, &1u32.into());
            }
            match self.mft.ProcessInput(0, s, 0) {
                Err(e) if e.code() == MF_E_NOTACCEPTING && self.ereignisse.is_none() => {
                    while let Some(s) = abholen(&self.mft)? {
                        self.fertig.push_back(s);
                    }
                    self.mft.ProcessInput(0, s, 0)?;
                }
                r => r?,
            }
            self.bereit = self.bereit.saturating_sub(1);
            Ok(true)
        }
    }

    fn hoeren(&mut self) -> Result<()> {
        let Some(e) = &self.ereignisse else {
            return Ok(());
        };
        loop {
            let ereignis = match unsafe { e.GetEvent(MF_EVENT_FLAG_NO_WAIT) } {
                Ok(e) => e,
                Err(f) if f.code() == MF_E_NO_EVENTS_AVAILABLE => return Ok(()),
                Err(f) => return Err(f),
            };
            unsafe { ereignis.GetStatus()? }.ok()?;
            let art = MF_EVENT_TYPE(unsafe { ereignis.GetType()? } as i32);
            if art == METransformNeedInput {
                self.bereit += 1;
            } else if art == METransformHaveOutput {
                self.fertig.extend(abholen(&self.mft)?);
            }
        }
    }

    /// Fertige Bilder; ein neues Format steht vor dem Bild, ab dem es gilt.
    pub fn heraus(&mut self, aus: &mut dyn FnMut(Option<Bildformat>, Option<Paket>)) -> Result<()> {
        match self.ereignisse {
            Some(_) => self.hoeren()?,
            None => {
                while let Some(s) = abholen(&self.mft)? {
                    self.fertig.push_back(s);
                }
            }
        }
        while let Some(s) = self.fertig.pop_front() {
            let zeit = unsafe { s.GetSampleTime()? } / JE_US;
            let z = h264::zerlegen(&bytes(&s)?);
            // Manche schreiben SPS und PPS nur in die Beschreibung des Formats.
            let koepfe = z.format.or_else(|| match self.format {
                Some(_) => None,
                None => {
                    let t = unsafe { self.mft.GetOutputCurrentType(0).ok()? };
                    let t: IMFAttributes = t.cast().ok()?;
                    h264::zerlegen(&blob(&t, &MF_MT_MPEG_SEQUENCE_HEADER)).format
                }
            });
            if let Some((sps, pps)) = koepfe {
                let neu = Bildformat {
                    breite: self.werte.breite,
                    hoehe: self.werte.hoehe,
                    sps,
                    pps,
                };
                if self.format.as_ref() != Some(&neu) {
                    self.format = Some(neu.clone());
                    aus(Some(neu), None);
                }
            }
            if !z.bild.is_empty() {
                let p = Paket {
                    zeit,
                    schluessel: z.schluessel,
                    pegel: 0,
                    daten: z.bild.into(),
                };
                aus(None, Some(p));
            }
        }
        Ok(())
    }
}

impl Drop for Bildkodierer {
    fn drop(&mut self) {
        unsafe {
            let _ = self.mft.ProcessMessage(MFT_MESSAGE_NOTIFY_END_OF_STREAM, 0);
            let _ = self.mft.ProcessMessage(MFT_MESSAGE_COMMAND_FLUSH, 0);
            if let Ok(s) = self.mft.cast::<IMFShutdown>() {
                let _ = s.Shutdown();
            }
        }
    }
}

pub fn typ(art: &GUID, w: Bildwerte) -> Result<IMFMediaType> {
    unsafe {
        let t = MFCreateMediaType()?;
        t.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Video)?;
        t.SetGUID(&MF_MT_SUBTYPE, art)?;
        t.SetUINT64(&MF_MT_FRAME_SIZE, paar(w.breite, w.hoehe))?;
        t.SetUINT64(&MF_MT_FRAME_RATE, paar(w.bilder, 1))?;
        t.SetUINT64(&MF_MT_PIXEL_ASPECT_RATIO, paar(1, 1))?;
        t.SetUINT32(&MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32)?;
        t.SetUINT32(&MF_MT_VIDEO_PRIMARIES, MFVideoPrimaries_BT709.0 as u32)?;
        t.SetUINT32(&MF_MT_TRANSFER_FUNCTION, MFVideoTransFunc_709.0 as u32)?;
        t.SetUINT32(&MF_MT_YUV_MATRIX, MFVideoTransferMatrix_BT709.0 as u32)?;
        t.SetUINT32(&MF_MT_VIDEO_NOMINAL_RANGE, MFNominalRange_16_235.0 as u32)?;
        Ok(t)
    }
}

pub struct Tonkodierer {
    mft: IMFTransform,
    pub format: Tonformat,
}

impl Tonkodierer {
    pub fn neu() -> Result<Self> {
        unsafe {
            let mft: IMFTransform = CoCreateInstance(&AACMFTEncoder, None, CLSCTX_INPROC_SERVER)?;
            let typ = |art: &GUID| -> Result<IMFMediaType> {
                let t = MFCreateMediaType()?;
                t.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Audio)?;
                t.SetGUID(&MF_MT_SUBTYPE, art)?;
                t.SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, 16)?;
                t.SetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND, RATE)?;
                t.SetUINT32(&MF_MT_AUDIO_NUM_CHANNELS, 2)?;
                Ok(t)
            };
            mft.SetInputType(0, &typ(&MFAudioFormat_PCM)?, 0)?;
            let aus = typ(&MFAudioFormat_AAC)?;
            // 192 kbit/s, das meiste, was dieser Kodierer für Stereo anbietet
            aus.SetUINT32(&MF_MT_AUDIO_AVG_BYTES_PER_SECOND, 24_000)?;
            mft.SetOutputType(0, &aus, 0)?;
            let t: IMFAttributes = mft.GetOutputCurrentType(0)?.cast()?;
            // Vor dem `AudioSpecificConfig` stehen zwölf Bytes aus HEAACWAVEINFO.
            let kopf = blob(&t, &MF_MT_USER_DATA);
            let asc = kopf.get(12..).filter(|a| a.len() >= 2).ok_or(E_FAIL)?;
            mft.ProcessMessage(MFT_MESSAGE_NOTIFY_BEGIN_STREAMING, 0)?;
            mft.ProcessMessage(MFT_MESSAGE_NOTIFY_START_OF_STREAM, 0)?;
            Ok(Self {
                format: Tonformat {
                    rate: RATE,
                    kanaele: 2,
                    asc: asc.to_vec(),
                },
                mft,
            })
        }
    }

    pub fn block(&mut self, zeit: Zeit, werte: &[i16], aus: &mut dyn FnMut(Paket)) -> Result<()> {
        let daten: Vec<u8> = werte.iter().flat_map(|w| w.to_le_bytes()).collect();
        let s = probe_aus(&daten)?;
        unsafe {
            s.SetSampleTime(zeit * JE_US)?;
            s.SetSampleDuration(BLOCK as i64 * 10_000_000 / i64::from(RATE))?;
            self.mft.ProcessInput(0, &s, 0)?;
        }
        while let Some(s) = abholen(&self.mft)? {
            aus(Paket {
                zeit: unsafe { s.GetSampleTime()? } / JE_US,
                schluessel: true,
                // Der Kodierer hinkt höchstens einen Block hinterher; fürs Auge ist das genau genug.
                pegel: pegel(werte),
                daten: bytes(&s)?.into(),
            });
        }
        Ok(())
    }
}
