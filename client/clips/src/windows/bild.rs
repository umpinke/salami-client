//! Bilder vom Fenster des Spiels: aufnehmen, auf die Zielgröße bringen, kodieren. Alles bleibt auf der Grafikkarte,
//! solange deren Kodierer mitmacht.

use super::kodierer::{angebot, probe_aus, typ, Bildkodierer};
use super::{innen, spielfenster, Gemeinsam};
use crate::einstellungen::Bildwerte;
use crate::fehler::Grund;
use crate::quelle::Zugang;
use crate::spiel;
use crate::strom::{Kleinbild, Zeit, SEKUNDE};
use crate::takt::{Bildtakt, Wahl};
use crate::vorschau;
use std::mem::ManuallyDrop;
use std::sync::atomic::Ordering::Relaxed;
use std::sync::mpsc::{sync_channel, Receiver, Sender};
use std::thread;
use std::time::{Duration, Instant};
use windows::core::{Interface, Result};
use windows::Foundation::{TimeSpan, TypedEventHandler};
use windows::Graphics::Capture::{
    Direct3D11CaptureFrame, Direct3D11CaptureFramePool, GraphicsCaptureAccess,
    GraphicsCaptureAccessKind, GraphicsCaptureItem, GraphicsCaptureSession,
};
use windows::Graphics::DirectX::Direct3D11::IDirect3DDevice;
use windows::Graphics::DirectX::DirectXPixelFormat;
use windows::Graphics::SizeInt32;
use windows::Win32::Foundation::{E_FAIL, HMODULE, HWND, RECT};
use windows::Win32::Graphics::Direct3D::D3D_DRIVER_TYPE_HARDWARE;
use windows::Win32::Graphics::Direct3D11::*;
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_EXTENDED_FRAME_BOUNDS};
use windows::Win32::Graphics::Dxgi::Common::*;
use windows::Win32::Graphics::Dxgi::IDXGIDevice;
use windows::Win32::Media::MediaFoundation::*;
use windows::Win32::System::WinRT::Direct3D11::{
    CreateDirect3D11DeviceFromDXGIDevice, IDirect3DDxgiInterfaceAccess,
};
use windows::Win32::System::WinRT::Graphics::Capture::IGraphicsCaptureItemInterop;
use windows::Win32::UI::WindowsAndMessaging::IsWindow;

const KLEIN: (u32, u32) = (480, 270);
/// So oft hintereinander darf die Grafikkarte versagen, etwa während ein Treiber neu lädt.
const VERSUCHE: u32 = 6;

pub fn arbeiten(g: &Gemeinsam, an: &Sender<Zugang>) {
    let mut fehlschlaege = 0;
    while !g.halt() {
        let fenster = (!g.pause()).then(|| spielfenster(g.auftrag.pid)).flatten();
        let Some(f) = fenster else {
            if !spiel::laeuft(&g.auftrag) {
                let _ = an.send(Zugang::Weg);
                return;
            }
            thread::sleep(Duration::from_millis(250));
            continue;
        };
        g.fenster.store(f.0 as isize, Relaxed);
        let beginn = Instant::now();
        let r = aufnehmen(g, an, f);
        g.fenster.store(0, Relaxed);
        match r {
            Ok(()) => fehlschlaege = 0,
            Err(e) => {
                match &e {
                    Scheitern::KeinKodierer => eprintln!("Aufnahme: kein Kodierer"),
                    Scheitern::Windows(e) => eprintln!("Aufnahme: {e}"),
                }
                if beginn.elapsed() > Duration::from_secs(30) {
                    fehlschlaege = 0;
                }
                fehlschlaege += 1;
                if fehlschlaege >= VERSUCHE {
                    let _ = an.send(Zugang::Fehler(e.into()));
                    return;
                }
                thread::sleep(Duration::from_secs(1));
            }
        }
    }
}

enum Scheitern {
    KeinKodierer,
    Windows(windows::core::Error),
}

impl From<windows::core::Error> for Scheitern {
    fn from(e: windows::core::Error) -> Self {
        Self::Windows(e)
    }
}

impl From<Scheitern> for Grund {
    fn from(s: Scheitern) -> Self {
        match s {
            Scheitern::KeinKodierer => Self::KeinKodierer,
            Scheitern::Windows(_) => Self::Sonstiges,
        }
    }
}

struct Grafik {
    geraet: ID3D11Device,
    kontext: ID3D11DeviceContext,
    video: ID3D11VideoDevice,
    verwalter: IMFDXGIDeviceManager,
}

impl Grafik {
    fn neu() -> Result<Self> {
        let (mut geraet, mut kontext) = (None, None);
        unsafe {
            D3D11CreateDevice(
                None,
                D3D_DRIVER_TYPE_HARDWARE,
                HMODULE::default(),
                D3D11_CREATE_DEVICE_BGRA_SUPPORT | D3D11_CREATE_DEVICE_VIDEO_SUPPORT,
                None,
                D3D11_SDK_VERSION,
                Some(&mut geraet),
                None,
                Some(&mut kontext),
            )?;
            let geraet: ID3D11Device = geraet.ok_or(E_FAIL)?;
            // Kodierer und wir benutzen dasselbe Gerät aus verschiedenen Threads.
            let schutz: windows::Win32::Graphics::Direct3D10::ID3D10Multithread = geraet.cast()?;
            let _ = schutz.SetMultithreadProtected(true);
            let (mut marke, mut verwalter) = (0, None);
            MFCreateDXGIDeviceManager(&mut marke, &mut verwalter)?;
            let verwalter: IMFDXGIDeviceManager = verwalter.ok_or(E_FAIL)?;
            verwalter.ResetDevice(&geraet, marke)?;
            Ok(Self {
                video: geraet.cast()?,
                kontext: kontext.ok_or(E_FAIL)?,
                geraet,
                verwalter,
            })
        }
    }

    fn textur(
        &self,
        (breite, hoehe): (u32, u32),
        format: DXGI_FORMAT,
        lesbar: bool,
    ) -> Result<ID3D11Texture2D> {
        let d = D3D11_TEXTURE2D_DESC {
            Width: breite,
            Height: hoehe,
            MipLevels: 1,
            ArraySize: 1,
            Format: format,
            SampleDesc: DXGI_SAMPLE_DESC {
                Count: 1,
                Quality: 0,
            },
            Usage: if lesbar {
                D3D11_USAGE_STAGING
            } else {
                D3D11_USAGE_DEFAULT
            },
            BindFlags: if lesbar {
                0
            } else {
                D3D11_BIND_RENDER_TARGET.0 as u32
            },
            CPUAccessFlags: if lesbar {
                D3D11_CPU_ACCESS_READ.0 as u32
            } else {
                0
            },
            MiscFlags: 0,
        };
        let mut t = None;
        unsafe { self.geraet.CreateTexture2D(&d, None, Some(&mut t))? };
        Ok(t.ok_or(E_FAIL)?)
    }

    /// Kopiert auf den Prozessor und reicht Zeilen weiter: Zeiger auf den Anfang und Bytes je Zeile
    fn lesen<T>(
        &self,
        von: &ID3D11Texture2D,
        teil: u32,
        lager: &ID3D11Texture2D,
        f: impl FnOnce(*const u8, usize) -> T,
    ) -> Result<T> {
        unsafe {
            self.kontext
                .CopySubresourceRegion(lager, 0, 0, 0, 0, von, teil, None);
            let mut m = D3D11_MAPPED_SUBRESOURCE::default();
            self.kontext
                .Map(lager, 0, D3D11_MAP_READ, 0, Some(&mut m))?;
            let r = f(m.pData.cast(), m.RowPitch as usize);
            self.kontext.Unmap(lager, 0);
            Ok(r)
        }
    }
}

/// Bringt Bilder auf eine feste Größe und Farbart, mit schwarzem Rand statt Verzerrung.
struct Umwandler {
    video: ID3D11VideoDevice,
    kontext: ID3D11VideoContext,
    liste: ID3D11VideoProcessorEnumerator,
    prozessor: ID3D11VideoProcessor,
    ziel: (u32, u32),
}

impl Umwandler {
    fn neu(g: &Grafik, von: SizeInt32, ziel: (u32, u32), yuv: bool) -> Result<Self> {
        let takt = DXGI_RATIONAL {
            Numerator: 60,
            Denominator: 1,
        };
        let d = D3D11_VIDEO_PROCESSOR_CONTENT_DESC {
            InputFrameFormat: D3D11_VIDEO_FRAME_FORMAT_PROGRESSIVE,
            InputFrameRate: takt,
            InputWidth: von.Width as u32,
            InputHeight: von.Height as u32,
            OutputFrameRate: takt,
            OutputWidth: ziel.0,
            OutputHeight: ziel.1,
            Usage: D3D11_VIDEO_USAGE_PLAYBACK_NORMAL,
        };
        unsafe {
            let liste = g.video.CreateVideoProcessorEnumerator(&d)?;
            let prozessor = g.video.CreateVideoProcessor(&liste, 0)?;
            let kontext: ID3D11VideoContext = g.kontext.cast()?;
            kontext.VideoProcessorSetStreamFrameFormat(
                &prozessor,
                0,
                D3D11_VIDEO_FRAME_FORMAT_PROGRESSIVE,
            );
            // Sonst „verbessert“ der Treiber Farben und Schärfe nach eigenem Geschmack.
            kontext.VideoProcessorSetStreamAutoProcessingMode(&prozessor, 0, false);
            if let Ok(k) = kontext.cast::<ID3D11VideoContext1>() {
                k.VideoProcessorSetStreamColorSpace1(
                    &prozessor,
                    0,
                    DXGI_COLOR_SPACE_RGB_FULL_G22_NONE_P709,
                );
                let aus = match yuv {
                    true => DXGI_COLOR_SPACE_YCBCR_STUDIO_G22_LEFT_P709,
                    false => DXGI_COLOR_SPACE_RGB_FULL_G22_NONE_P709,
                };
                k.VideoProcessorSetOutputColorSpace1(&prozessor, aus);
            }
            Ok(Self {
                video: g.video.clone(),
                kontext,
                liste,
                prozessor,
                ziel,
            })
        }
    }

    fn umwandeln(
        &self,
        von: &ID3D11Texture2D,
        teil: RECT,
        nach: &ID3D11Texture2D,
        fach: u32,
    ) -> Result<()> {
        unsafe {
            let ein = D3D11_VIDEO_PROCESSOR_INPUT_VIEW_DESC {
                FourCC: 0,
                ViewDimension: D3D11_VPIV_DIMENSION_TEXTURE2D,
                Anonymous: D3D11_VIDEO_PROCESSOR_INPUT_VIEW_DESC_0 {
                    Texture2D: D3D11_TEX2D_VPIV {
                        MipSlice: 0,
                        ArraySlice: 0,
                    },
                },
            };
            let mut quelle = None;
            self.video
                .CreateVideoProcessorInputView(von, &self.liste, &ein, Some(&mut quelle))?;
            let mut masse = D3D11_TEXTURE2D_DESC::default();
            nach.GetDesc(&mut masse);
            let aus = match masse.ArraySize {
                1 => D3D11_VIDEO_PROCESSOR_OUTPUT_VIEW_DESC {
                    ViewDimension: D3D11_VPOV_DIMENSION_TEXTURE2D,
                    Anonymous: D3D11_VIDEO_PROCESSOR_OUTPUT_VIEW_DESC_0 {
                        Texture2D: D3D11_TEX2D_VPOV { MipSlice: 0 },
                    },
                },
                _ => D3D11_VIDEO_PROCESSOR_OUTPUT_VIEW_DESC {
                    ViewDimension: D3D11_VPOV_DIMENSION_TEXTURE2DARRAY,
                    Anonymous: D3D11_VIDEO_PROCESSOR_OUTPUT_VIEW_DESC_0 {
                        Texture2DArray: D3D11_TEX2D_ARRAY_VPOV {
                            MipSlice: 0,
                            FirstArraySlice: fach,
                            ArraySize: 1,
                        },
                    },
                },
            };
            let mut ziel = None;
            self.video
                .CreateVideoProcessorOutputView(nach, &self.liste, &aus, Some(&mut ziel))?;
            let ziel = ziel.ok_or(E_FAIL)?;
            let platz = einpassen(teil, self.ziel);
            self.kontext
                .VideoProcessorSetStreamSourceRect(&self.prozessor, 0, true, Some(&teil));
            self.kontext
                .VideoProcessorSetStreamDestRect(&self.prozessor, 0, true, Some(&platz));
            let mut strom = D3D11_VIDEO_PROCESSOR_STREAM {
                Enable: true.into(),
                pInputSurface: ManuallyDrop::new(quelle),
                ..Default::default()
            };
            let r = self.kontext.VideoProcessorBlt(
                &self.prozessor,
                &ziel,
                0,
                std::slice::from_ref(&strom),
            );
            ManuallyDrop::drop(&mut strom.pInputSurface);
            r
        }
    }
}

/// Größtes Rechteck mit den Verhältnissen von `teil`, mittig in `ziel`
fn einpassen(teil: RECT, ziel: (u32, u32)) -> RECT {
    let (b, h) = (
        i64::from(teil.right - teil.left).max(1),
        i64::from(teil.bottom - teil.top).max(1),
    );
    let (zb, zh) = (i64::from(ziel.0), i64::from(ziel.1));
    let (nb, nh) = match b * zh > h * zb {
        true => (zb, (h * zb / b).max(2)),
        false => ((b * zh / h).max(2), zh),
    };
    // Gerade Zahlen: Farben gibt es nur für jeden zweiten Bildpunkt.
    let (x, y) = ((zb - nb) / 4 * 2, (zh - nh) / 4 * 2);
    RECT {
        left: x as i32,
        top: y as i32,
        right: (x + nb) as i32,
        bottom: (y + nh) as i32,
    }
}

/// Der Teil des aufgenommenen Bildes ohne Titelzeile und Rahmen
fn inhalt(f: HWND, bild: SizeInt32) -> RECT {
    let ganz = RECT {
        left: 0,
        top: 0,
        right: bild.Width,
        bottom: bild.Height,
    };
    let mut rahmen = RECT::default();
    let r = unsafe {
        let groesse = size_of::<RECT>() as u32;
        DwmGetWindowAttribute(
            f,
            DWMWA_EXTENDED_FRAME_BOUNDS,
            (&raw mut rahmen).cast(),
            groesse,
        )
    };
    let (Ok(()), Some(i)) = (r, innen(f)) else {
        return ganz;
    };
    let t = RECT {
        left: (i.left - rahmen.left).clamp(0, bild.Width),
        top: (i.top - rahmen.top).clamp(0, bild.Height),
        right: (i.right - rahmen.left).clamp(0, bild.Width),
        bottom: (i.bottom - rahmen.top).clamp(0, bild.Height),
    };
    match t.right - t.left >= 16 && t.bottom - t.top >= 16 {
        true => t,
        false => ganz,
    }
}

/// Bilder für den Kodierer. Vergeben werden sie von Media Foundation, das weiß, wann eines wieder frei ist.
struct Vorrat(IMFVideoSampleAllocatorEx);

impl Vorrat {
    fn neu(g: &Grafik, t: &IMFMediaType) -> Result<Self> {
        let versuch = |binden: u32| unsafe {
            let mut roh = std::ptr::null_mut();
            MFCreateVideoSampleAllocatorEx(&IMFVideoSampleAllocatorEx::IID, &mut roh)?;
            let v = IMFVideoSampleAllocatorEx::from_raw(roh);
            v.SetDirectXManager(&g.verwalter)?;
            let mut a = None;
            MFCreateAttributes(&mut a, 2)?;
            let a: IMFAttributes = a.ok_or(E_FAIL)?;
            a.SetUINT32(&MF_SA_D3D11_BINDFLAGS, binden)?;
            a.SetUINT32(&MF_SA_D3D11_USAGE, D3D11_USAGE_DEFAULT.0 as u32)?;
            v.InitializeSampleAllocatorEx(4, 12, &a, t)?;
            Ok(Self(v))
        };
        let ziel = D3D11_BIND_RENDER_TARGET.0 as u32;
        versuch(ziel | D3D11_BIND_VIDEO_ENCODER.0 as u32)
            .or_else(|_: windows::core::Error| versuch(ziel))
    }

    /// `None`: Gerade sind alle beim Kodierer.
    fn nehmen(&self) -> Result<Option<(IMFSample, ID3D11Texture2D, u32)>> {
        unsafe {
            let s = match self.0.AllocateSample() {
                Ok(s) => s,
                Err(e) if e.code() == MF_E_SAMPLEALLOCATOR_EMPTY => return Ok(None),
                Err(e) => return Err(e),
            };
            let b = s.GetBufferByIndex(0)?;
            // Beim Auffüllen durch die Grafikkarte trägt sonst niemand die Länge ein.
            b.SetCurrentLength(b.GetMaxLength()?)?;
            let b: IMFDXGIBuffer = b.cast()?;
            let mut t = std::ptr::null_mut();
            b.GetResource(&ID3D11Texture2D::IID, &mut t)?;
            Ok(Some((
                s,
                ID3D11Texture2D::from_raw(t),
                b.GetSubresourceIndex()?,
            )))
        }
    }
}

struct Aufnahme {
    becken: Direct3D11CaptureFramePool,
    sitzung: GraphicsCaptureSession,
    wecker: Receiver<()>,
    groesse: SizeInt32,
    grafik: IDirect3DDevice,
}

const FARBEN: DirectXPixelFormat = DirectXPixelFormat::B8G8R8A8UIntNormalized;

impl Aufnahme {
    fn neu(g: &Grafik, f: HWND, bilder: u32) -> Result<Self> {
        let dxgi: IDXGIDevice = g.geraet.cast()?;
        let grafik: IDirect3DDevice =
            unsafe { CreateDirect3D11DeviceFromDXGIDevice(&dxgi)? }.cast()?;
        let holen = windows::core::factory::<GraphicsCaptureItem, IGraphicsCaptureItemInterop>()?;
        let was: GraphicsCaptureItem = unsafe { holen.CreateForWindow(f)? };
        let groesse = was.Size()?;
        let becken = Direct3D11CaptureFramePool::CreateFreeThreaded(&grafik, FARBEN, 2, groesse)?;
        let (an, wecker) = sync_channel(1);
        becken.FrameArrived(&TypedEventHandler::new(move |_, _| {
            let _ = an.try_send(());
            Ok(())
        }))?;
        let sitzung = becken.CreateCaptureSession(&was)?;
        // Den gelben Rand lässt Windows 11 weg, wenn man fragt. Ältere kennen die Frage nicht, dann bleibt er.
        if let Ok(frage) =
            GraphicsCaptureAccess::RequestAccessAsync(GraphicsCaptureAccessKind::Borderless)
        {
            let _ = frage.join();
            let _ = sitzung.SetIsBorderRequired(false);
        }
        // Sonst kopiert Windows jedes Bild des Spiels, auch wenn der Clip nur jedes dritte braucht.
        // Etwas kürzer als der Takt, damit keines fehlt. Vor Windows 11 24H2 gibt es das nicht.
        let abstand = 10_000_000 / i64::from(bilder.max(1)) * 3 / 4;
        let _ = sitzung.SetMinUpdateInterval(TimeSpan { Duration: abstand });
        sitzung.StartCapture()?;
        Ok(Self {
            becken,
            sitzung,
            wecker,
            groesse,
            grafik,
        })
    }

    /// Das neueste Bild. Ändert das Fenster seine Größe, gibt es einmal keines.
    fn bild(&mut self) -> Result<Option<Direct3D11CaptureFrame>> {
        let mut neuestes = None;
        // Ist nichts mehr da, meldet Windows einen Fehler ohne eigenen Code.
        while let Ok(b) = self.becken.TryGetNextFrame() {
            neuestes = Some(b);
        }
        let Some(b) = neuestes else { return Ok(None) };
        let jetzt = b.ContentSize()?;
        if jetzt != self.groesse && jetzt.Width > 0 && jetzt.Height > 0 {
            drop(b);
            self.becken.Recreate(&self.grafik, FARBEN, 2, jetzt)?;
            self.groesse = jetzt;
            return Ok(None);
        }
        Ok(Some(b))
    }
}

impl Drop for Aufnahme {
    fn drop(&mut self) {
        let _ = self.sitzung.Close();
        let _ = self.becken.Close();
    }
}

fn kodierer_finden(
    g: &Grafik,
    wahl: &str,
    w: Bildwerte,
) -> Option<(String, Bildkodierer, Bildwerte)> {
    angebot(wahl).into_iter().find_map(|a| {
        // Wer den Prozessor nicht selbst gewählt hat, soll dadurch nicht die Bilder des Spiels verlieren.
        let w = match a.prozessor && wahl != "software" {
            true => w.sparsam(),
            false => w,
        };
        match Bildkodierer::neu(&a.activate, w, &g.verwalter) {
            Ok(k) => Some((a.name, k, w)),
            Err(e) => {
                eprintln!("{}: {e}", a.name);
                None
            }
        }
    })
}

/// Läuft, bis das Fenster zu ist, jemand pausiert oder Schluss macht.
fn aufnehmen(g: &Gemeinsam, an: &Sender<Zugang>, f: HWND) -> std::result::Result<(), Scheitern> {
    let grafik = Grafik::neu()?;
    let mut gewaehlt = kodierer_finden(&grafik, &g.auftrag.kodierer, g.auftrag.bild);
    let (name, kodierer, w) = gewaehlt.as_mut().ok_or(Scheitern::KeinKodierer)?;
    let w = *w;
    let ziel = (w.breite, w.hoehe);
    let vorrat = Vorrat::neu(&grafik, &typ(&MFVideoFormat_NV12, w)?)?;
    let lager = grafik.textur(ziel, DXGI_FORMAT_NV12, true)?;
    let klein = grafik.textur(KLEIN, DXGI_FORMAT_B8G8R8A8_UNORM, false)?;
    let klein_lager = grafik.textur(KLEIN, DXGI_FORMAT_B8G8R8A8_UNORM, true)?;
    let mut aufnahme = Aufnahme::neu(&grafik, f, w.bilder)?;
    let mut umwandler: Option<(SizeInt32, Umwandler, Umwandler)> = None;
    let mut takt = Bildtakt::neu(w.bilder);
    let mut letztes_klein: Option<Zeit> = None;
    // Fiel ein Schlüsselbild aus, wird das nächste Bild eines.
    let mut nachholen = false;
    let mut gemeldet = false;
    while !g.halt() && !g.pause() {
        let _ = aufnahme.wecker.recv_timeout(Duration::from_millis(100));
        if !unsafe { IsWindow(Some(f)) }.as_bool() {
            return Ok(());
        }
        if let Some(b) = aufnahme.bild()? {
            let zeit = b.SystemRelativeTime()?.Duration / 10;
            let wahl = takt.waehlen(zeit);
            if wahl != Wahl::Auslassen {
                let groesse = aufnahme.groesse;
                if umwandler.as_ref().is_none_or(|u| u.0 != groesse) {
                    let gross = Umwandler::neu(&grafik, groesse, ziel, true)?;
                    umwandler = Some((
                        groesse,
                        gross,
                        Umwandler::neu(&grafik, groesse, KLEIN, false)?,
                    ));
                }
                let Some((_, gross, kleiner)) = &umwandler else {
                    continue;
                };
                let zugang: IDirect3DDxgiInterfaceAccess = b.Surface()?.cast()?;
                let bild: ID3D11Texture2D = unsafe { zugang.GetInterface()? };
                let teil = inhalt(f, groesse);
                let schluessel = wahl == Wahl::AlsSchluessel || nachholen;
                nachholen = schluessel;
                if let Some((s, t, fach)) = vorrat.nehmen()? {
                    gross.umwandeln(&bild, teil, &t, fach)?;
                    let s = match kodierer.in_grafik {
                        true => s,
                        false => {
                            let (b, h) = (ziel.0 as usize, ziel.1 as usize);
                            let daten = grafik
                                .lesen(&t, fach, &lager, |ab, zeile| nv12(ab, zeile, b, h))?;
                            probe_aus(&daten)?
                        }
                    };
                    if kodierer.hinein(&s, zeit, schluessel)? {
                        nachholen = false;
                    }
                }
                if letztes_klein.is_none_or(|l| zeit - l >= SEKUNDE) {
                    letztes_klein = Some(zeit);
                    kleiner.umwandeln(&bild, teil, &klein, 0)?;
                    let rgb = grafik.lesen(&klein, 0, &klein_lager, rgb)?;
                    let jpeg = vorschau::jpeg(&rgb).into();
                    let _ = an.send(Zugang::Kleinbild(Kleinbild { zeit, jpeg }));
                }
            }
        }
        kodierer.heraus(&mut |format, paket| {
            if let Some(f) = format {
                let _ = an.send(Zugang::Bildformat(f));
            }
            if let Some(p) = paket {
                // Erst jetzt ist sicher, dass wirklich etwas aufgenommen wird.
                if !gemeldet {
                    gemeldet = true;
                    let _ = an.send(Zugang::Laeuft {
                        kodierer: name.clone(),
                    });
                }
                let _ = an.send(Zugang::Bild(p));
            }
        })?;
    }
    Ok(())
}

/// Helligkeit und Farben liegen untereinander, jede Zeile kann hinten Füllung haben.
fn nv12(ab: *const u8, zeile: usize, breite: usize, hoehe: usize) -> Vec<u8> {
    let mut raus = Vec::with_capacity(breite * hoehe * 3 / 2);
    for y in 0..hoehe * 3 / 2 {
        raus.extend_from_slice(unsafe { std::slice::from_raw_parts(ab.add(y * zeile), breite) });
    }
    raus
}

fn rgb(ab: *const u8, zeile: usize) -> image::RgbImage {
    image::RgbImage::from_fn(KLEIN.0, KLEIN.1, |x, y| {
        let p = unsafe { ab.add(y as usize * zeile + x as usize * 4) };
        let [b, g, r] = [0, 1, 2].map(|i| unsafe { p.add(i).read() });
        image::Rgb([r, g, b])
    })
}
