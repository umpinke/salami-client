import { useEffect, useState, type ComponentProps } from "react";

/** Webviews mit WebKit spielen aus einem eigenen Schema nicht ab, wohl aber dieselben Bytes aus dem Speicher. Windows bekommt http-Adressen. */
const anfang = (url: string) => (url.startsWith("salami-bild:") ? null : url);

/** Film aus dem Programm */
export function Video({ url, name, kaputt, ...rest }: { url: string; name: string; kaputt: () => void } & Omit<ComponentProps<"video">, "src" | "onError">) {
  const [versuch, setVersuch] = useState<{ url: string; quelle: string | null }>({ url, quelle: anfang(url) });
  const quelle = versuch.url === url ? versuch.quelle : anfang(url);

  useEffect(() => {
    if (quelle !== null) return;
    let weg = false;
    fetch(url)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((b) => !weg && setVersuch({ url, quelle: URL.createObjectURL(b) }))
      .catch(() => !weg && kaputt());
    return () => {
      weg = true;
    };
  }, [url, quelle, kaputt]);
  useEffect(() => {
    if (quelle?.startsWith("blob:")) return () => URL.revokeObjectURL(quelle);
  }, [quelle]);

  return <video src={quelle ?? undefined} controls preload="metadata" aria-label={name} {...rest} onError={() => (quelle === url ? setVersuch({ url, quelle: null }) : quelle && kaputt())} />;
}
