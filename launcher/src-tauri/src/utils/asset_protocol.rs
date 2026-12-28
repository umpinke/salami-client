//! Eigene Auslieferung des Asset-Protokolls (`asset://` / `http://asset.localhost`). Tauri prüft einen
//! angefragten Pfad erst gegen den freigegebenen Bereich, nachdem es ihn aufgelöst hat – bei einem
//! Netzwerkpfad (`\\server\…`) hätte Windows den fremden Rechner da schon angesprochen. Hier fallen solche
//! Pfade vorher heraus, ohne die Platte oder das Netz anzufassen. Sonst verhält sich alles wie bei Tauri:
//! derselbe Bereich (`asset_scope`), Teilbereiche für Videos, derselbe CORS-Kopf.

use crate::utils::path_guard;
use log::{error, warn};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use tauri::http::{header, Method, Request, Response, StatusCode};
use tauri::utils::mime_type::MimeType;
use tauri::{Manager, Runtime, UriSchemeContext};

pub const SCHEME: &str = "asset";

/// So viel geht höchstens in einer Teil-Antwort hinaus (wie bei Tauri).
const MAX_RANGE_BYTES: u64 = 1000 * 1024;
const MIME_PROBE_BYTES: u64 = 8192;

pub fn handle<R: Runtime>(ctx: UriSchemeContext<'_, R>, request: Request<Vec<u8>>) -> Response<Vec<u8>> {
    let app = ctx.app_handle();
    let scope = app.asset_protocol_scope();
    let dev_url = if tauri::is_dev() { app.config().build.dev_url.as_ref() } else { None };
    respond(&request, &window_origin(dev_url), |path| scope.is_allowed(path))
}

/// Herkunft der eigenen Oberfläche: nur sie darf die Antwort per `fetch`/Canvas lesen.
fn window_origin(dev_url: Option<&tauri::Url>) -> String {
    match dev_url {
        Some(url) => url.origin().ascii_serialization(),
        None if cfg!(windows) => "http://tauri.localhost".to_string(),
        None => "tauri://localhost".to_string(),
    }
}

fn respond(request: &Request<Vec<u8>>, origin: &str, is_allowed: impl Fn(&str) -> bool) -> Response<Vec<u8>> {
    let builder = || Response::builder().header(header::ACCESS_CONTROL_ALLOW_ORIGIN, origin);
    let status = |code: StatusCode| builder().status(code).body(Vec::new()).unwrap_or_default();

    let encoded = request.uri().path();
    let path = urlencoding::decode_binary(encoded.strip_prefix('/').unwrap_or(encoded).as_bytes());
    let path = String::from_utf8_lossy(&path).into_owned();

    // Nur der Text zählt, und zwar vor allem anderen: schon `exists()` spräche den fremden Rechner an
    if path_guard::is_network_text(&path) {
        warn!("[AssetProtocol] Refused network path: {}", path);
        return status(StatusCode::FORBIDDEN);
    }
    if tauri::path::SafePathBuf::new(path.clone().into()).is_err() || !is_allowed(&path) {
        error!("[AssetProtocol] Path is not allowed: {}", path);
        return status(StatusCode::FORBIDDEN);
    }

    let served = match File::open(&path) {
        Ok(file) => serve(file, &path, request, builder()),
        Err(e) => Err(e),
    };
    served.unwrap_or_else(|e| {
        error!("[AssetProtocol] Could not read {}: {}", path, e);
        status(match e.kind() {
            std::io::ErrorKind::NotFound => StatusCode::NOT_FOUND,
            std::io::ErrorKind::PermissionDenied => StatusCode::FORBIDDEN,
            _ => StatusCode::INTERNAL_SERVER_ERROR,
        })
    })
}

fn serve(
    mut file: File,
    path: &str,
    request: &Request<Vec<u8>>,
    mut response: tauri::http::response::Builder,
) -> std::io::Result<Response<Vec<u8>>> {
    if !file.metadata()?.is_file() {
        return Err(std::io::Error::new(std::io::ErrorKind::NotFound, "not a file"));
    }
    let len = file.seek(SeekFrom::End(0))?;
    file.rewind()?;
    let mut probe = Vec::new();
    (&mut file).take(MIME_PROBE_BYTES).read_to_end(&mut probe)?;
    file.rewind()?;
    response = response.header(header::CONTENT_TYPE, MimeType::parse(&probe, path));

    let range = request.headers().get(header::RANGE).and_then(|value| value.to_str().ok());
    let body = match range.map(|value| parse_range(value, len)) {
        Some(Range::Part(start, end)) => {
            let end = end.min(start + MAX_RANGE_BYTES - 1);
            let mut part = Vec::with_capacity((end + 1 - start) as usize);
            file.seek(SeekFrom::Start(start))?;
            file.take(end + 1 - start).read_to_end(&mut part)?;
            response = response
                .status(StatusCode::PARTIAL_CONTENT)
                .header(header::ACCEPT_RANGES, "bytes")
                .header(header::ACCESS_CONTROL_EXPOSE_HEADERS, "content-range")
                .header(header::CONTENT_RANGE, format!("bytes {start}-{end}/{len}"))
                .header(header::CONTENT_LENGTH, part.len());
            part
        }
        Some(Range::Unsatisfiable) => {
            response = response
                .status(StatusCode::RANGE_NOT_SATISFIABLE)
                .header(header::CONTENT_RANGE, format!("bytes */{len}"));
            Vec::new()
        }
        Some(Range::Whole) | None => {
            response = response.header(header::CONTENT_LENGTH, len);
            if request.method() == Method::HEAD {
                Vec::new()
            } else {
                let mut all = Vec::with_capacity(len as usize);
                file.read_to_end(&mut all)?;
                all
            }
        }
    };
    response.body(body).map_err(std::io::Error::other)
}

#[derive(Debug, PartialEq)]
enum Range {
    /// Erstes und letztes Byte (einschließlich)
    Part(u64, u64),
    Unsatisfiable,
    /// Kein einzelner Bereich – ganze Datei (mehrere Bereiche fragt keine WebView an)
    Whole,
}

fn parse_range(header: &str, len: u64) -> Range {
    let Some(spec) = header.trim().strip_prefix("bytes=").filter(|spec| !spec.contains(',')) else {
        return Range::Whole;
    };
    let Some((first, last)) = spec.split_once('-') else {
        return Range::Whole;
    };
    let (first, last) = (first.trim(), last.trim());
    let bounds = if first.is_empty() {
        // `-500`: die letzten 500 Bytes
        last.parse::<u64>().ok().map(|n| (len.saturating_sub(n), if n == 0 { None } else { len.checked_sub(1) }))
    } else {
        let end = if last.is_empty() { Some(u64::MAX) } else { last.parse().ok() };
        first.parse::<u64>().ok().zip(end).map(|(start, end)| (start, len.checked_sub(1).map(|max| end.min(max))))
    };
    match bounds {
        None => Range::Whole,
        Some((start, Some(end))) if start <= end => Range::Part(start, end),
        Some(_) => Range::Unsatisfiable,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;

    const ORIGIN: &str = "tauri://localhost";

    fn request(path: &str, range: Option<&str>) -> Request<Vec<u8>> {
        let mut builder = Request::builder().uri(format!("asset://localhost/{}", urlencoding::encode(path)));
        if let Some(range) = range {
            builder = builder.header("range", range);
        }
        builder.body(Vec::new()).unwrap()
    }

    /// Netzwerkpfade werden abgelehnt, bevor irgendwer den Pfad auflöst.
    #[test]
    fn network_paths_never_reach_the_scope_check() {
        let asked = Cell::new(false);
        for path in [r"\\evil.example\s\x.png", "//evil.example/s/x.png", r"\\?\UNC\evil.example\s\x", r"/\evil.example\s", r"\??\UNC\evil.example\s"] {
            let response = respond(&request(path, None), ORIGIN, |_| {
                asked.set(true);
                true
            });
            assert_eq!(response.status(), StatusCode::FORBIDDEN, "{path}");
        }
        // auch unverschlüsselt mit zusätzlichen Schrägstrichen
        let raw = Request::builder().uri("asset://localhost///evil.example/s/x.png").body(Vec::new()).unwrap();
        assert_eq!(respond(&raw, ORIGIN, |_| { asked.set(true); true }).status(), StatusCode::FORBIDDEN);
        assert!(!asked.get());
    }

    #[test]
    fn files_are_served_like_before() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("Bild 1 ü.png");
        let mut content = b"\x89PNG\r\n\x1a\n".to_vec();
        content.resize(2_000_000, 7);
        std::fs::write(&file, &content).unwrap();
        let path = file.to_str().unwrap();
        let get = |path: &str, range: Option<&str>| respond(&request(path, range), ORIGIN, |p| std::path::Path::new(p).starts_with(dir.path()));
        let head = |r: &Response<Vec<u8>>, name: &str| r.headers().get(name).map(|v| v.to_str().unwrap().to_string());

        let whole = get(path, None);
        assert_eq!(whole.status(), StatusCode::OK);
        assert_eq!(whole.body(), &content);
        assert_eq!(head(&whole, "content-type").as_deref(), Some("image/png"));
        assert_eq!(head(&whole, "access-control-allow-origin").as_deref(), Some(ORIGIN));

        let part = get(path, Some("bytes=10-19"));
        assert_eq!(part.status(), StatusCode::PARTIAL_CONTENT);
        assert_eq!(part.body().len(), 10);
        assert_eq!(head(&part, "content-range").as_deref(), Some("bytes 10-19/2000000"));
        assert_eq!(get(path, Some("bytes=0-")).body().len() as u64, MAX_RANGE_BYTES);
        assert_eq!(get(path, Some("bytes=2000000-")).status(), StatusCode::RANGE_NOT_SATISFIABLE);

        assert_eq!(get("/etc/hostname", None).status(), StatusCode::FORBIDDEN);
        let missing = dir.path().join("fehlt.png");
        assert_eq!(get(missing.to_str().unwrap(), None).status(), StatusCode::NOT_FOUND);
        let outside = format!("{}/../x.png", dir.path().display());
        assert_eq!(get(&outside, None).status(), StatusCode::FORBIDDEN);
        assert_eq!(get(dir.path().to_str().unwrap(), None).status(), StatusCode::NOT_FOUND);
    }

    #[test]
    fn ranges() {
        assert_eq!(parse_range("bytes=0-0", 5), Range::Part(0, 0));
        assert_eq!(parse_range("bytes=2-", 5), Range::Part(2, 4));
        assert_eq!(parse_range("bytes=2-99", 5), Range::Part(2, 4));
        assert_eq!(parse_range("bytes=-2", 5), Range::Part(3, 4));
        assert_eq!(parse_range("bytes=-99", 5), Range::Part(0, 4));
        for bad in ["bytes=5-", "bytes=3-2", "bytes=-0"] {
            assert_eq!(parse_range(bad, 5), Range::Unsatisfiable, "{bad}");
        }
        assert_eq!(parse_range("bytes=0-", 0), Range::Unsatisfiable);
        for odd in ["bytes=0-1,3-4", "bytes=a-b", "items=0-1", ""] {
            assert_eq!(parse_range(odd, 5), Range::Whole, "{odd}");
        }
    }
}
