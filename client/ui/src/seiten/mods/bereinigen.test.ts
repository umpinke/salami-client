import { describe, expect, it } from "vitest";
import { bereinigen, sichererLink } from "./bereinigen";

function als(text: string, istHtml = true): HTMLElement {
  const kasten = document.createElement("div");
  kasten.append(bereinigen(text, istHtml, "Bild ansehen"));
  return kasten;
}

describe("Beschreibungen von fremden Leuten", () => {
  it.each([
    ["Skript", "<p>gut</p><script>window.boese = 1</script>"],
    ["Rahmen", '<p>gut</p><iframe src="https://example.com"></iframe><object data="x"></object><embed src="x">'],
    ["Stil", "<p>gut</p><style>body{display:none}</style><link rel=stylesheet href='https://example.com/x.css'>"],
    ["Formular", '<p>gut</p><form action="https://example.com"><input name="kennwort"><button>Los</button><textarea></textarea></form>'],
    ["SVG und MathML", "<p>gut</p><svg onload=alert(1)><script>1</script></svg><math><mi xlink:href='javascript:1'></mi></math>"],
    ["Basis und Weiterleitung", "<p>gut</p><base href='https://example.com/'><meta http-equiv=refresh content='0;url=https://example.com'>"],
  ])("%s verschwindet, der Text bleibt", (_, html) => {
    for (const istHtml of [true, false]) {
      const k = als(html, istHtml);
      expect(k.textContent).toContain("gut");
      expect(k.querySelector("script, iframe, object, embed, style, link, form, input, button, textarea, svg, math, base, meta")).toBeNull();
    }
  });

  it("lässt keine Ereignisse, Stile, Klassen, Namen und Daten übrig", () => {
    const k = als('<div id="wurzel" class="dialog" style="position:fixed" onclick="x()" data-stelle="1" name="body" tabindex="0"><img src="https://cdn.modrinth.com/a.png" onerror="x()" srcset="https://boese.example/a 2x"></div>');
    expect(k.querySelector("div")?.attributes).toHaveLength(0);
    const namen = [...(k.querySelector("img")?.attributes ?? [])].map((a) => a.name).sort();
    expect(namen).toEqual(["alt", "decoding", "loading", "referrerpolicy", "src"]);
  });

  it("macht aus Links ohne https schlichten Text", () => {
    for (const ziel of ["javascript:alert(1)", " JaVa\tScript:alert(1)", "data:text/html,x", "file:///etc/passwd", "http://example.com", "//example.com", "salami://x", "/pfad", "#oben", "https://nutzer:wort@example.com"]) {
      const a = document.createElement("a");
      a.setAttribute("href", ziel);
      a.textContent = "hier";
      const k = als(a.outerHTML);
      expect(k.querySelector("a"), ziel).toBeNull();
      expect(k.textContent).toBe("hier");
    }
    expect(als("[klick](javascript:alert(1))", false).querySelector("a")).toBeNull();
  });

  it("zeigt bei guten Links das Ziel", () => {
    const a = als("[Seite](https://example.com/a)", false).querySelector("a");
    expect(a?.getAttribute("href")).toBe("https://example.com/a");
    expect(a?.title).toBe("https://example.com/a");
  });

  it("lädt Bilder nur von den erlaubten Rechnern", () => {
    const k = als(
      "![eins](https://cdn.modrinth.com/a.png) ![zwei](https://media.forgecdn.net/b.png) ![drei](https://zaehler.example/c.gif) " +
        "![vier](https://cdn.modrinth.com.boese.example/d.png) ![fünf](http://cdn.modrinth.com/e.png) ![](data:image/png;base64,AAAA)",
      false,
    );
    expect([...k.querySelectorAll("img")].map((b) => b.alt)).toEqual(["eins", "zwei"]);
    expect([...k.querySelectorAll("a")].map((a) => a.textContent)).toEqual(["Bild ansehen: drei", "Bild ansehen: vier"]);
  });

  it("schachtelt keine Links, wenn ein fremdes Bild selbst verlinkt ist", () => {
    const k = als('<a href="https://example.com"><img src="https://fremd.example/x.png"></a>');
    expect(k.querySelectorAll("a")).toHaveLength(1);
    expect(k.querySelector("a")?.textContent).toBe("Bild ansehen");
  });

  it("ordnet Überschriften unter die der Seite und lässt breite Tabellen für sich rollen", () => {
    const k = als("# Oben\n\n###### Unten\n\n| a | b |\n| - | - |\n| 1 | 2 |", false);
    expect([...k.querySelectorAll("h1, h2, h3, h6")].map((h) => h.tagName)).toEqual(["H3", "H6"]);
    expect(k.querySelector("[data-breit] > table td")?.textContent).toBe("1");
  });
});

it("Links: nur https ohne Zugangsdaten", () => {
  expect(sichererLink("https://example.com/x")).toBe("https://example.com/x");
  for (const x of [null, "", "http://example.com", "javascript:1", "https://a@example.com"]) expect(sichererLink(x)).toBeNull();
});
