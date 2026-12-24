import { Bookmark, X } from "lucide-react";
import { Klappe, useKlappe } from "../../bausteine/Klappe";
import { Knopf, Symbolknopf } from "../../bausteine/Knopf";
import { useT } from "../../sprache";
import { einbauen } from "./einbau";
import { detailZeigen, schluessel } from "./gemeinsam";
import { Kachel } from "./Kachel";
import { useMerkliste, vergessen } from "./merkliste";

export function Merkliste({ profil }: { profil?: string }) {
  const t = useT().modsSeite;
  const liste = useMerkliste((s) => s.liste);
  const klappe = useKlappe();
  return (
    <>
      <button type="button" className="knopf modmerk" aria-label={t.merklisteAnzahl(liste.length)} data-hinweis={t.merkliste} {...klappe.knopf}>
        <Bookmark aria-hidden />
        {liste.length > 0 && <small>{liste.length}</small>}
      </button>
      {klappe.an && (
        <Klappe name={t.merkliste} an={klappe.an} zu={klappe.zu}>
          <div className="modmerkliste">
            <h2>{t.merkliste}</h2>
            {liste.length ? (
              <>
                <ul>
                  {liste.map((w) => (
                    <li key={schluessel(w)}>
                      <Kachel titel={w.titel} bild={w.bild} groesse="klein" />
                      <button
                        type="button"
                        className="modmerkliste-name"
                        onClick={() => {
                          klappe.zu();
                          detailZeigen(w, w.art, profil);
                        }}
                      >
                        <b>{w.titel}</b>
                        <small>{t.artEinzeln[w.art]}</small>
                      </button>
                      <Symbolknopf name={t.merklisteWeg(w.titel)} onClick={() => vergessen([w])}>
                        <X />
                      </Symbolknopf>
                    </li>
                  ))}
                </ul>
                <div className="modmerkliste-fuss">
                  <Knopf stufe="still" onClick={() => vergessen(liste)}>
                    {t.merklisteLeeren}
                  </Knopf>
                  <Knopf
                    stufe="haupt"
                    onClick={() => {
                      klappe.zu();
                      einbauen({ waren: liste, ausMerkliste: true }, profil);
                    }}
                  >
                    {t.alleInstallieren}
                  </Knopf>
                </div>
              </>
            ) : (
              <p>
                <b>{t.merklisteLeer}</b>
                {t.merklisteLeerText}
              </p>
            )}
          </div>
        </Klappe>
      )}
    </>
  );
}
