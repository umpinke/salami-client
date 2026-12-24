import { expect, test } from "vitest";
import { seiten, teile } from "../../skin3d/koerper";
import { quelleAus } from "./Skindialoge";

test("ein Feld versteht Namen, UUID und Link", () => {
  expect(quelleAus(" Notch ")).toEqual({ art: "spieler", spieler: "Notch" });
  expect(quelleAus("069a79f444e94726a5befca90e38aaf5")?.art).toBe("spieler");
  expect(quelleAus("069a79f4-44e9-4726-a5be-fca90e38aaf5")?.art).toBe("spieler");
  expect(quelleAus("https://beispiel.invalid/skin.png")).toEqual({ art: "adresse", adresse: "https://beispiel.invalid/skin.png" });
  for (const falsch of ["", "zwei Wörter", "ein_viel_zu_langer_name", "ftp://x"]) expect(quelleAus(falsch)).toBeNull();
});

test("Flächen eines Kopfs liegen, wo Minecraft sie sucht", () => {
  expect(seiten(0, 0, 8, 8, 8)).toEqual({ oben: [8, 0, 8, 8], unten: [16, 0, 8, 8], rechts: [0, 8, 8, 8], vorn: [8, 8, 8, 8], links: [16, 8, 8, 8], hinten: [24, 8, 8, 8] });
});

test("alle Flächen bleiben im Skin, schmale Arme sind drei breit", () => {
  for (const arme of ["classic", "slim"] as const) {
    for (const t of teile(arme)) {
      for (const [x, y, b, h] of [...Object.values(t.haut), ...Object.values(t.darueber)] as [number, number, number, number][]) {
        expect(x + b).toBeLessThanOrEqual(64);
        expect(y + h).toBeLessThanOrEqual(64);
      }
    }
  }
  expect(teile("slim").find((t) => t.name === "armLinks")?.masse[0]).toBe(3);
});
