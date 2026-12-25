//! H.264 mit VideoToolbox, AAC mit AudioToolbox

use super::{mikros, Gemeinsam};
use crate::h264::schluessel_mit_laengen;
use crate::mischer::{pegel, BLOCK, RATE};
use crate::quelle::Zugang;
use crate::strom::{Bildformat, Paket, Tonformat, Zeit, SEKUNDE};
use objc2_audio_toolbox::*;
use objc2_core_audio_types::*;
use objc2_core_foundation::{
    kCFBooleanFalse, kCFBooleanTrue, CFBoolean, CFDictionary, CFNumber, CFRetained, CFString,
    CFType,
};
use objc2_core_media::*;
use objc2_core_video::CVImageBuffer;
use objc2_video_toolbox::*;
use std::ffi::c_void;
use std::ptr::{null, null_mut, NonNull};
use std::sync::{Arc, Mutex, PoisonError};

/// Fehlernummer des Systems
pub type Ergebnis<T> = Result<T, i32>;

fn gut(stand: i32) -> Ergebnis<()> {
    match stand {
        0 => Ok(()),
        s => Err(s),
    }
}

/// Bekommt der Rückruf von VideoToolbox. Lebt länger als die Sitzung.
struct Empfang {
    g: Arc<Gemeinsam>,
    format: Mutex<Option<Bildformat>>,
}

pub struct Bildkodierer {
    sitzung: CFRetained<VTCompressionSession>,
    _empfang: Box<Empfang>,
}

unsafe extern "C-unwind" fn fertig(
    empfang: *mut c_void,
    _: *mut c_void,
    stand: i32,
    _: VTEncodeInfoFlags,
    probe: *mut CMSampleBuffer,
) {
    let empfang = unsafe { &*empfang.cast::<Empfang>() };
    let Some(probe) = (unsafe { probe.as_ref() }).filter(|_| stand == 0) else {
        return;
    };
    if let Some(d) = unsafe { probe.data_buffer() } {
        let _ = unsafe { empfang.nehmen(probe, &d) };
    }
}

impl Empfang {
    unsafe fn nehmen(&self, probe: &CMSampleBuffer, d: &CMBlockBuffer) -> Ergebnis<()> {
        let mut daten = vec![0u8; unsafe { d.data_length() }];
        let ziel = NonNull::new(daten.as_mut_ptr().cast()).ok_or(-1)?;
        gut(unsafe { d.copy_data_bytes(0, daten.len(), ziel) })?;
        let schluessel = schluessel_mit_laengen(&daten);
        if schluessel {
            let f = unsafe { probe.format_description() }.ok_or(-1)?;
            let masse = unsafe { CMVideoFormatDescriptionGetDimensions(&f) };
            let neu = Bildformat {
                breite: masse.width as u32,
                hoehe: masse.height as u32,
                sps: unsafe { kopf(&f, 0)? },
                pps: unsafe { kopf(&f, 1)? },
            };
            let mut alt = self.format.lock().unwrap_or_else(PoisonError::into_inner);
            if alt.as_ref() != Some(&neu) {
                *alt = Some(neu.clone());
                self.g.melden(Zugang::Bildformat(neu));
            }
        }
        self.g.melden(Zugang::Bild(Paket {
            zeit: mikros(unsafe { probe.presentation_time_stamp() }),
            schluessel,
            pegel: 0,
            daten: daten.into(),
        }));
        Ok(())
    }
}

/// SPS (0) oder PPS (1)
unsafe fn kopf(f: &CMFormatDescription, nummer: usize) -> Ergebnis<Vec<u8>> {
    let (mut ab, mut laenge) = (null(), 0);
    let r = unsafe {
        CMVideoFormatDescriptionGetH264ParameterSetAtIndex(
            f,
            nummer,
            &mut ab,
            &mut laenge,
            null_mut(),
            null_mut(),
        )
    };
    gut(r)?;
    Ok(unsafe { std::slice::from_raw_parts(ab, laenge) }.to_vec())
}

impl Bildkodierer {
    pub fn neu(g: &Arc<Gemeinsam>) -> Ergebnis<Self> {
        let w = g.auftrag.bild;
        let empfang = Box::new(Empfang {
            g: g.clone(),
            format: Mutex::new(None),
        });
        let mut roh = null_mut();
        let sitzung = unsafe {
            gut(VTCompressionSession::create(
                None,
                w.breite as i32,
                w.hoehe as i32,
                kCMVideoCodecType_H264,
                None,
                None,
                None,
                Some(fertig),
                (&raw const *empfang).cast_mut().cast(),
                NonNull::from(&mut roh),
            ))?;
            CFRetained::from_raw(NonNull::new(roh).ok_or(-1)?)
        };
        let setzen = |was: &CFString, wert: &CFType| unsafe {
            // Nicht jeder Kodierer kennt alles; dann bleibt es beim Üblichen.
            let _ = VTSessionSetProperty(&sitzung, was, Some(wert));
        };
        let (ja, nein) = unsafe { (kCFBooleanTrue.ok_or(-1)?, kCFBooleanFalse.ok_or(-1)?) };
        unsafe {
            setzen(kVTCompressionPropertyKey_RealTime, ja);
            setzen(kVTCompressionPropertyKey_AllowFrameReordering, nein);
            setzen(
                kVTCompressionPropertyKey_ProfileLevel,
                kVTProfileLevel_H264_High_AutoLevel,
            );
            let bits = CFNumber::new_i32((w.kbits * 1000) as i32);
            setzen(kVTCompressionPropertyKey_AverageBitRate, &bits);
            let abstand = CFNumber::new_i32(w.bilder as i32);
            setzen(kVTCompressionPropertyKey_MaxKeyFrameInterval, &abstand);
            gut(sitzung.prepare_to_encode_frames())?;
        }
        Ok(Self {
            sitzung,
            _empfang: empfang,
        })
    }

    pub fn hinein(&self, bild: &CVImageBuffer, zeit: Zeit, schluessel: bool) -> Ergebnis<()> {
        unsafe {
            let ja: &CFBoolean = kCFBooleanTrue.ok_or(-1)?;
            let wunsch = CFDictionary::from_slices(&[kVTEncodeFrameOptionKey_ForceKeyFrame], &[ja]);
            gut(self.sitzung.encode_frame(
                bild,
                CMTime::new(zeit, SEKUNDE as i32),
                kCMTimeInvalid,
                schluessel.then(|| wunsch.as_opaque()),
                null_mut(),
                null_mut(),
            ))
        }
    }
}

impl Drop for Bildkodierer {
    fn drop(&mut self) {
        unsafe {
            // Danach kommt kein Rückruf mehr, erst dann darf `_empfang` weg.
            self.sitzung.complete_frames(kCMTimeInvalid);
            self.sitzung.invalidate();
        }
    }
}

pub struct Tonkodierer {
    wandler: AudioConverterRef,
    pub format: Tonformat,
}

// Benutzt wird er immer nur von einem Thread zugleich.
unsafe impl Send for Tonkodierer {}

struct Vorlage<'a> {
    werte: &'a [i16],
    gegeben: bool,
}

/// Ein eigener Wert für „diesmal nichts“, damit der Wandler nicht glaubt, der Ton sei zu Ende
const NICHTS: i32 = 0x6e6f_6e65;

unsafe extern "C-unwind" fn geben(
    _: AudioConverterRef,
    anzahl: NonNull<u32>,
    liste: NonNull<AudioBufferList>,
    _: *mut *mut AudioStreamPacketDescription,
    vorlage: *mut c_void,
) -> i32 {
    let v = unsafe { &mut *vorlage.cast::<Vorlage>() };
    if std::mem::replace(&mut v.gegeben, true) {
        unsafe { anzahl.write(0) };
        return NICHTS;
    }
    unsafe {
        let b = &mut (*liste.as_ptr()).mBuffers[0];
        b.mNumberChannels = 2;
        b.mDataByteSize = size_of_val(v.werte) as u32;
        b.mData = v.werte.as_ptr().cast_mut().cast();
        anzahl.write(v.werte.len() as u32 / 2);
    }
    0
}

impl Tonkodierer {
    pub fn neu() -> Ergebnis<Self> {
        let mut ein = AudioStreamBasicDescription {
            mSampleRate: RATE.into(),
            mFormatID: kAudioFormatLinearPCM,
            mFormatFlags: kAudioFormatFlagIsSignedInteger | kAudioFormatFlagIsPacked,
            mBytesPerPacket: 4,
            mFramesPerPacket: 1,
            mBytesPerFrame: 4,
            mChannelsPerFrame: 2,
            mBitsPerChannel: 16,
            mReserved: 0,
        };
        let mut aus = AudioStreamBasicDescription {
            mFormatID: kAudioFormatMPEG4AAC,
            mFormatFlags: 0,
            mBytesPerPacket: 0,
            mFramesPerPacket: BLOCK as u32,
            mBytesPerFrame: 0,
            mBitsPerChannel: 0,
            ..ein
        };
        let mut wandler = null_mut();
        unsafe {
            gut(AudioConverterNew(
                NonNull::from(&mut ein),
                NonNull::from(&mut aus),
                NonNull::from(&mut wandler),
            ))?;
            let mut bits = 192_000u32;
            // Lehnt er ab, bleibt es bei seiner Vorgabe.
            let _ = AudioConverterSetProperty(
                wandler,
                kAudioConverterEncodeBitRate,
                4,
                NonNull::from(&mut bits).cast(),
            );
        }
        Ok(Self {
            wandler,
            format: Tonformat {
                rate: RATE,
                kanaele: 2,
                // AAC-LC, 48 kHz, zwei Kanäle; steht so in ISO 14496-3 fest.
                asc: vec![0x11, 0x90],
            },
        })
    }

    pub fn block(&mut self, zeit: Zeit, werte: &[i16]) -> Ergebnis<Option<Paket>> {
        let mut daten = vec![0u8; 8192];
        let mut vorlage = Vorlage {
            werte,
            gegeben: false,
        };
        let mut liste = AudioBufferList {
            mNumberBuffers: 1,
            mBuffers: [AudioBuffer {
                mNumberChannels: 2,
                mDataByteSize: daten.len() as u32,
                mData: daten.as_mut_ptr().cast(),
            }],
        };
        let mut anzahl = 1u32;
        let mut genauer = AudioStreamPacketDescription {
            mStartOffset: 0,
            mVariableFramesInPacket: 0,
            mDataByteSize: 0,
        };
        let r = unsafe {
            AudioConverterFillComplexBuffer(
                self.wandler,
                Some(geben),
                (&raw mut vorlage).cast(),
                NonNull::from(&mut anzahl),
                NonNull::from(&mut liste),
                &mut genauer,
            )
        };
        if r != 0 && r != NICHTS {
            return Err(r);
        }
        if anzahl == 0 {
            return Ok(None);
        }
        daten.truncate(genauer.mDataByteSize as usize);
        Ok(Some(Paket {
            zeit,
            schluessel: true,
            pegel: pegel(werte),
            daten: daten.into(),
        }))
    }
}

impl Drop for Tonkodierer {
    fn drop(&mut self) {
        let _ = unsafe { AudioConverterDispose(self.wandler) };
    }
}
