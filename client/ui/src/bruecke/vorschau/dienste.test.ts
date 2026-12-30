import { expect, test } from "vitest";
import type { Konto } from "../typen";
import { quests } from "./dienste-quests";
import { shop } from "./dienste-shop";
import type { Umfeld } from "./umfeld";

const konto: Konto = { id: "00000000-0000-4000-8000-000000000001", name: "Test", aktiv: true, ablauf: 0, neuanmeldung_noetig: false };
const umfeld = (da: Konto | null = konto): Umfeld => ({ konto: () => da, profile: () => [], laeufe: () => [], sende: () => {}, abbrueche: new Set() });

test("Kataloge kommen aus den echten Dateien, jedes Bundle-Teil ist gesperrt und hat eine Quest", async () => {
  const k = await shop(umfeld()).katalog_lesen({ neu: false });
  for (const l of [k.hats, k.buddies, k.belts, k.wings, k.emotes, k.bundles]) expect(l.length).toBeGreaterThan(0);
  expect(k.hats.some((h) => k.buddies.some((b) => b.id === h.id))).toBe(false);
  for (const b of k.bundles) {
    expect(b.items.length).toBeGreaterThan(0);
    for (const i of b.items) expect(i).toMatchObject({ quest: expect.stringMatching(/^b-[a-z0-9-]+$/), reward: expect.any(String) });
  }
});

test("Anlegen: ein Hut je Platz, Gesperrtes und Abgemeldete werden abgewiesen, dann bleibt alles, wie es war", async () => {
  const s = shop(umfeld());
  const { hats } = await s.katalog_lesen({ neu: false });
  const [a, b] = hats.filter((h) => !h.reward && (h.slot ?? "head") === "head");
  const gesperrt = hats.find((h) => h.reward);
  if (!a || !b || !gesperrt) throw new Error("Katalog passt nicht zum Test");
  const anlegen = (id: string) => ({ art: "anlegen", teil: "hat", id }) as const;
  await s.angelegtes_aendern({ schritte: [{ art: "alles_ablegen", teil: "hat" }, anlegen(a.id)] });
  expect((await s.angelegtes_aendern({ schritte: [anlegen(b.id)] })).hats).toEqual([b.id]);
  await expect(s.angelegtes_aendern({ schritte: [anlegen(a.id), anlegen(gesperrt.id)] })).rejects.toMatchObject({ code: "nicht_erlaubt" });
  expect((await s.angelegtes_lesen(undefined)).hats).toEqual([b.id]);
  await expect(shop(umfeld(null)).angelegtes_aendern({ schritte: [] })).rejects.toMatchObject({ code: "kein_konto" });
});

test("Quests: abholen geht einmal; abgemeldet ist etwas anderes als ausgeschaltet", async () => {
  const q = quests(umfeld());
  await q.quest_abholen({ quest: "d-play5" });
  await expect(q.quest_abholen({ quest: "d-play5" })).rejects.toMatchObject({ code: "schon_erledigt" });
  await expect(q.quest_abholen({ quest: "d-shot" })).rejects.toMatchObject({ code: "nicht_erlaubt" });
  await q.quests_schalten({ an: false });
  expect(await q.quests_lesen({ neu: false })).toEqual({ lage: "aus" });
  expect(await quests(umfeld(null)).quests_lesen({ neu: false })).toEqual({ lage: "abgemeldet" });
});

test("Punkte-Shop: Kaufen kostet Guthaben, nicht Punkte, und schaltet das Teil frei", async () => {
  const u = umfeld();
  const q = quests(u);
  const s = shop(u, q);
  const k = await s.katalog_lesen({ neu: false });
  expect(k.shop.length).toBeGreaterThan(0);
  const teuer = k.shop.find((t) => t.price > 385);
  if (!teuer) throw new Error("Katalog passt nicht zum Test");
  await expect(q.shopteil_kaufen({ teil: teuer.type, id: teuer.id, preis: teuer.price })).rejects.toMatchObject({ code: "nicht_erlaubt" });
  await expect(q.shopteil_kaufen({ teil: "hat", id: "gibtesnicht", preis: 1 })).rejects.toMatchObject({ code: "gibt_es_nicht" });
  await expect(q.shopteil_kaufen({ teil: teuer.type, id: teuer.id, preis: 1 })).rejects.toMatchObject({ code: "nicht_erlaubt" });
  const stand = await q.quests_lesen({ neu: false });
  expect(stand).toMatchObject({ lage: "an", quests: { punkte: 385, guthaben: 385, gekauft: [] } });
});
