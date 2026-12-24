import DOMPurify from "dompurify";
import { Marked } from "marked";
import { bildErlaubt } from "./gemeinsam";

const markdown = new Marked({ gfm: true, async: false });

const ERLAUBT = {
  ALLOWED_TAGS: (
    "a abbr b blockquote br caption center code dd del details div dl dt em h1 h2 h3 h4 h5 h6 hr i img ins kbd li mark ol p pre q s small span strike strong " +
    "sub summary sup table tbody td tfoot th thead tr tt u ul"
  ).split(" "),
  // Weder id, class noch style: Fremder Text darf nichts am Launcher umgestalten oder überdecken.
  ALLOWED_ATTR: ["href", "src", "alt", "align", "colspan", "rowspan", "start", "width"],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
  RETURN_DOM_FRAGMENT: true,
} as const;

/** Nur `https`, ohne Zugangsdaten in der Adresse */
export function sichererLink(adresse: string | null): string | null {
  try {
    const u = new URL(adresse ?? "");
    return u.protocol === "https:" && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

/**
 * Macht aus fremdem Markdown oder HTML ein Stück Seite: ohne Skripte, Formulare, Rahmen und Stile. Links nur über https;
 * Bilder nur von den erlaubten Rechnern, andere werden zum Link. Das Ergebnis liegt bis zum Einhängen in einem
 * eigenen Dokument, deshalb lädt vorher auch kein Bild.
 */
export function bereinigen(text: string, istHtml: boolean, bildText: string): DocumentFragment {
  let html: string;
  try {
    html = istHtml ? text : (markdown.parse(text) as string);
  } catch {
    html = text;
  }
  const raus = DOMPurify.sanitize(html, { ...ERLAUBT, ALLOWED_TAGS: [...ERLAUBT.ALLOWED_TAGS], ALLOWED_ATTR: [...ERLAUBT.ALLOWED_ATTR] }) ?? document.createDocumentFragment();
  const neu = (name: string) => raus.ownerDocument.createElement(name);

  for (const a of raus.querySelectorAll("a")) {
    const ziel = sichererLink(a.getAttribute("href"));
    if (!ziel) {
      a.replaceWith(...a.childNodes);
      continue;
    }
    a.setAttribute("href", ziel);
    a.setAttribute("rel", "noreferrer noopener");
    // Damit man vor dem Klick sieht, wohin es geht
    a.setAttribute("title", ziel);
  }
  for (const b of raus.querySelectorAll("img")) {
    const adresse = b.getAttribute("src");
    if (bildErlaubt(adresse)) {
      b.setAttribute("loading", "lazy");
      b.setAttribute("decoding", "async");
      b.setAttribute("referrerpolicy", "no-referrer");
      b.setAttribute("alt", b.getAttribute("alt") ?? "");
      continue;
    }
    const name = b.getAttribute("alt")?.trim();
    const ziel = sichererLink(adresse);
    if (b.closest("a")) b.replaceWith(name || bildText);
    else if (!ziel) b.replaceWith(name ?? "");
    else {
      const a = neu("a");
      a.setAttribute("href", ziel);
      a.setAttribute("rel", "noreferrer noopener");
      a.setAttribute("title", ziel);
      a.textContent = name ? `${bildText}: ${name}` : bildText;
      b.replaceWith(a, " ");
    }
  }
  // Die Seite hat schon eine Überschrift; fremde ordnen sich darunter ein.
  for (const h of raus.querySelectorAll("h1, h2, h3, h4, h5, h6")) {
    const tiefer = neu(`h${Math.min(6, Number(h.tagName[1]) + 2)}`);
    tiefer.append(...h.childNodes);
    h.replaceWith(tiefer);
  }
  // Breite Tabellen rollen für sich.
  for (const t of raus.querySelectorAll("table")) {
    const rahmen = neu("div");
    rahmen.setAttribute("data-breit", "");
    t.replaceWith(rahmen);
    rahmen.append(t);
  }
  return raus;
}
