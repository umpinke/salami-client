import { describe, expect, it } from "vitest";
import type { Kurzinfo, Plan, Version } from "../../bruecke/typen";
import { brauchtRueckfrage, hatShadermod, packversion } from "./einbau";
import { bildErlaubt, passung, versionsbereiche, type Ware } from "./gemeinsam";
import { merken, merklisteLesen, useMerkliste, vergessen } from "./merkliste";
import { genauePassung } from "./Zielwahl";

const ware = (teil: Partial<Ware> = {}): Ware => ({ plattform: "modrinth", projekt: "a", titel: "A", bild: null, minecraft: ["26.3"], lader: ["fabric"], art: "mod", ...teil });

describe("Merkliste", () => {
  it("nimmt nur Einträge der eigenen Form", () => {
    const gut = ware();
    expect(merklisteLesen(JSON.stringify([gut, null, 5, { titel: "B" }, { ...gut, art: "modpack" }, { ...gut, plattform: "anderswo" }, gut]))).toEqual([gut]);
    for (const kaputt of [null, "", "{", "{}", '"x"', "null"]) expect(merklisteLesen(kaputt)).toEqual([]);
  });
  it("legt drauf, nimmt weg und überlebt den Neustart", () => {
    merken(ware());
    merken(ware({ projekt: "b" }));
    merken(ware());
    expect(merklisteLesen(localStorage.getItem("salami-merkliste")).map((w) => w.projekt)).toEqual(["b"]);
    vergessen([ware({ projekt: "b" })]);
    expect(useMerkliste.getState().liste).toEqual([]);
  });
});

describe("Passt es ins Profil?", () => {
  it("nach den Angaben der Suche", () => {
    expect(passung(ware(), { game_version: "26.3", loader: "fabric" })).toBe("passt");
    expect(passung(ware(), { game_version: "26.3", loader: "quilt" })).toBe("passt");
    expect(passung(ware(), { game_version: "26.3", loader: "forge" })).toBe("lader");
    expect(passung(ware(), { game_version: "1.20.1", loader: "fabric" })).toBe("version");
    expect(passung(ware(), { game_version: "26.3", loader: "vanilla" })).toBe("ohne_lader");
    expect(passung(ware({ art: "shader", lader: [] }), { game_version: "26.3", loader: "vanilla" })).toBe("passt");
  });
  it("nach den Versionen genauer: Version und Loader müssen zusammen passen", () => {
    const v = (minecraft: string, lader: Version["lader"]) => ({ minecraft: [minecraft], lader, plattform: "modrinth", datenpaket: false }) as unknown as Version;
    const liste = [v("26.3", ["fabric"]), v("1.20.1", ["forge"])];
    const beide = ware({ minecraft: ["26.3", "1.20.1"], lader: ["fabric", "forge"] });
    expect(passung(beide, { game_version: "26.3", loader: "forge" })).toBe("passt");
    expect(genauePassung(beide, liste, { game_version: "26.3", loader: "forge" })).toBe("version");
    expect(genauePassung(beide, liste, { game_version: "1.20.1", loader: "forge" })).toBe("passt");
    expect(genauePassung(beide, liste, { game_version: "26.3", loader: "neoforge" })).toBe("lader");
  });
});

it("nimmt beim Modpack die Version, die zu den Filtern passt", () => {
  const v = (id: string, minecraft: string, lader: Version["lader"], reife = "fertig") => ({ id, minecraft: [minecraft], lader, reife }) as unknown as Version;
  const alle = [v("a", "26.4", ["fabric"], "beta"), v("b", "26.3", ["neoforge"]), v("c", "26.3", ["fabric"]), v("d", "1.21.11", ["fabric"], "beta")];
  const id = (minecraft: string[], lader: Version["lader"]) => packversion(alle, { minecraft, lader })?.id;
  expect(id([], [])).toBe("b");
  expect(id([], ["fabric"])).toBe("c");
  expect(id(["1.21.11"], ["fabric"])).toBe("d");
  expect(id(["1.8.9"], [])).toBe("b");
});

it("fasst aufeinanderfolgende Minecraft-Versionen zusammen", () => {
  const alle = ["26.3", "26.2", "26.1", "1.21.4", "1.21.3", "1.21.2", "1.21.1"];
  const text = versionsbereiche(["26.3", "26.2", "1.21.1", "1.21.4", "1.21.3"], alle).join(" | ");
  expect(text).toContain("1.21.3");
  expect(text).toContain("1.21.1");
  expect(text).not.toContain("1.21.2");
});

it("Bilder nur von den zwei Rechnern der Plattformen", () => {
  expect(bildErlaubt("https://cdn.modrinth.com/a.png")).toBe(true);
  for (const x of ["http://cdn.modrinth.com/a.png", "https://cdn.modrinth.com.x.example/a", "https://x@cdn.modrinth.com:81/a", "javascript:1", null]) expect(bildErlaubt(x)).toBe(false);
});

describe("Vor dem Installieren fragen", () => {
  const plan = (teil: Partial<Plan>): { plan: Plan; shadermod: Kurzinfo | null; geht_nicht: string[] } => ({
    plan: { plan: "p", posten: [], optional: [], konflikte: [], fehlt: [], einschalten: [], ...teil },
    shadermod: null,
    geht_nicht: [],
  });
  const posten = (fuer: string | null, unpassend = false) => ({ fuer, unpassend }) as Plan["posten"][number];
  it("nur, wenn mehr passiert als verlangt", () => {
    expect(brauchtRueckfrage(plan({ posten: [posten(null)] }), false)).toBe(false);
    expect(brauchtRueckfrage(plan({ posten: [posten(null), posten("A")] }), false)).toBe(true);
    expect(brauchtRueckfrage(plan({ posten: [posten(null), posten("A")] }), true)).toBe(false);
  });
  it("bei Problemen auch mit „nicht mehr fragen“", () => {
    expect(brauchtRueckfrage(plan({ konflikte: [{ titel: "A", mit: "B" }] }), true)).toBe(true);
    expect(brauchtRueckfrage(plan({ fehlt: [{ titel: "A", fuer: "B" }] }), true)).toBe(true);
    expect(brauchtRueckfrage(plan({ posten: [posten(null, true)] }), true)).toBe(true);
    expect(brauchtRueckfrage({ ...plan({}), geht_nicht: ["A"] }, true)).toBe(true);
  });
});

it("erkennt eine Shader-Mod im Profil, eine ausgeschaltete zählt nicht", () => {
  const mit = (enabled: boolean) =>
    ({ projekte: new Map(), roh: { inhalte: [{ kind: "mod", enabled, display_name: "Iris Shaders", source: {} }], eigene: [], kaputt: [] } }) as unknown as Parameters<typeof hatShadermod>[0];
  expect(hatShadermod(mit(true), [])).toBe(true);
  expect(hatShadermod(mit(false), [])).toBe(false);
  expect(hatShadermod(mit(false), ["iris"])).toBe(true);
});
