//! Die Schritte der Anmeldung: Microsoft, Xbox Live, XSTS, Minecraft, Besitz, Profil.
//! Grundlage: Microsoft Identity Platform (Authorization Code mit PKCE) und Minecraft Wiki.

use crate::fehler::{Ergebnis, Fehler};
use crate::geheim::Geheim;
use crate::jetzt;
use crate::netz::{Abbruch, Antwort, Frist, Inhalt, Netz, Zeiten};
use serde_json::{json, Value};
use std::time::Duration;
use url::{form_urlencoded, Url};
use uuid::Uuid;
use zeroize::Zeroizing;

pub(crate) const BEREICHE: &str = "XboxLive.signin offline_access";

/// Adressen der Dienste. Für Tests auf lokale Nachbauten umstellbar.
#[derive(Clone, Debug)]
pub struct Adressen {
    pub anmeldeseite: Url,
    pub token: Url,
    pub xbox: Url,
    pub xsts: Url,
    pub minecraft: Url,
    pub besitz: Url,
    pub profil: Url,
    /// Nur zum Prüfen, ob überhaupt Internet da ist (Verbindungsaufbau, keine Daten).
    pub proben: Vec<Url>,
}

impl Default for Adressen {
    fn default() -> Self {
        let u = |s: &str| Url::parse(s).expect("feste Adresse");
        // „consumers“: Minecraft-Konten sind immer persönliche Microsoft-Konten.
        let ms = "https://login.microsoftonline.com/consumers/oauth2/v2.0";
        let mc = "https://api.minecraftservices.com";
        Self {
            anmeldeseite: u(&format!("{ms}/authorize")),
            token: u(&format!("{ms}/token")),
            xbox: u("https://user.auth.xboxlive.com/user/authenticate"),
            xsts: u("https://xsts.auth.xboxlive.com/xsts/authorize"),
            minecraft: u(&format!("{mc}/authentication/login_with_xbox")),
            besitz: u(&format!("{mc}/entitlements/mcstore")),
            profil: u(&format!("{mc}/minecraft/profile")),
            proben: vec![
                u("https://piston-meta.mojang.com"),
                u("https://api.modrinth.com"),
            ],
        }
    }
}

impl Adressen {
    fn alle(&self) -> [&Url; 7] {
        [
            &self.anmeldeseite,
            &self.token,
            &self.xbox,
            &self.xsts,
            &self.minecraft,
            &self.besitz,
            &self.profil,
        ]
    }

    /// Token nur verschlüsselt verschicken; Ausnahme ist der eigene Rechner (Tests).
    fn sicher(&self) -> bool {
        self.alle().iter().all(|u| {
            u.scheme() == "https"
                || matches!(u.host(), Some(url::Host::Ipv4(ip)) if ip.is_loopback())
                || matches!(u.host(), Some(url::Host::Ipv6(ip)) if ip.is_loopback())
        })
    }
}

/// Einstellungen der Anmeldung.
#[derive(Clone, Debug)]
pub struct Einstellungen {
    /// Eigene Client-ID (GUID). Kommt beim Bauen aus `SALAMI_MS_CLIENT_ID`.
    pub client_id: Option<String>,
    pub adressen: Adressen,
    pub zeiten: Zeiten,
    /// Ablauf der Anmeldung im Browser.
    pub ablauf: Duration,
    /// Ab dieser Restlaufzeit wird das Minecraft-Token vorsorglich erneuert.
    pub vorsorge: Duration,
}

impl Einstellungen {
    pub fn neu(client_id: Option<&str>) -> Self {
        Self {
            client_id: client_id.map(str::to_owned),
            adressen: Adressen::default(),
            zeiten: Zeiten::default(),
            ablauf: Duration::from_secs(600),
            vorsorge: Duration::from_secs(12 * 3600),
        }
    }

    /// Mit der Client-ID, die beim Bauen in `SALAMI_MS_CLIENT_ID` stand.
    pub fn vom_bau() -> Self {
        Self::neu(option_env!("SALAMI_MS_CLIENT_ID"))
    }
}

pub(crate) struct MsToken {
    pub zugriff: Geheim,
    pub erneuerung: Option<Geheim>,
}

struct XboxToken {
    token: Geheim,
    nutzer: Geheim,
}

pub(crate) struct McToken {
    pub token: Geheim,
    pub ablauf: i64,
}

pub(crate) struct Profil {
    pub id: Uuid,
    pub name: String,
}

pub(crate) struct Kette {
    pub netz: Netz,
    pub einstellungen: Einstellungen,
}

impl Kette {
    pub fn neu(einstellungen: Einstellungen) -> Self {
        assert!(
            einstellungen.adressen.sicher(),
            "Anmeldeadressen müssen https sein"
        );
        let a = &einstellungen.adressen;
        let mut proben: Vec<Url> = a.proben.clone();
        proben.extend([&a.token, &a.xbox, &a.minecraft].map(Url::clone));
        Self {
            netz: Netz::neu(einstellungen.zeiten.clone(), proben),
            einstellungen,
        }
    }

    /// Die Client-ID, geprüft auf das Format einer GUID.
    pub fn client_id(&self) -> Ergebnis<String> {
        self.einstellungen
            .client_id
            .as_deref()
            .and_then(|id| Uuid::parse_str(id.trim()).ok())
            .filter(|id| !id.is_nil())
            .map(|id| id.to_string())
            .ok_or(Fehler::KeineClientId)
    }

    pub fn code_einloesen(
        &self,
        code: &Geheim,
        pruefwort: &Geheim,
        rueckruf: &str,
        frist: Frist,
        abbruch: &Abbruch,
    ) -> Ergebnis<MsToken> {
        self.ms_token(
            &[
                ("grant_type", "authorization_code"),
                ("code", code.offenlegen()),
                ("code_verifier", pruefwort.offenlegen()),
                ("redirect_uri", rueckruf),
            ],
            Fehler::CodeVerfallen,
            frist,
            abbruch,
        )
    }

    pub fn erneuern(
        &self,
        erneuerung: &Geheim,
        frist: Frist,
        abbruch: &Abbruch,
    ) -> Ergebnis<MsToken> {
        self.ms_token(
            &[
                ("grant_type", "refresh_token"),
                ("refresh_token", erneuerung.offenlegen()),
            ],
            Fehler::NeuanmeldungNoetig,
            frist,
            abbruch,
        )
    }

    fn ms_token(
        &self,
        felder: &[(&str, &str)],
        abgelehnt: Fehler,
        frist: Frist,
        abbruch: &Abbruch,
    ) -> Ergebnis<MsToken> {
        let formular = form_urlencoded::Serializer::new(String::new())
            .append_pair("client_id", &self.client_id()?)
            .append_pair("scope", BEREICHE)
            .extend_pairs(felder)
            .finish();
        let antwort = self.netz.anfrage(
            &self.einstellungen.adressen.token,
            Inhalt::Formular(Zeroizing::new(formular)),
            frist,
            abbruch,
        )?;
        if antwort.status == 200 {
            return Ok(MsToken {
                zugriff: geheim(&antwort, "/access_token")?,
                erneuerung: antwort.text("/refresh_token").map(Geheim::neu),
            });
        }
        Err(match antwort.text("/error").unwrap_or_default() {
            "invalid_grant" | "interaction_required" | "consent_required" | "login_required" => {
                abgelehnt
            }
            "temporarily_unavailable" | "server_error" => Fehler::DienstGestoert {
                adresse: antwort.adresse,
            },
            anderer => match app_fehler(anderer) {
                Some(code) => Fehler::AppFalschEingerichtet { code },
                None => antwort.unerwartet(),
            },
        })
    }

    /// Vom Microsoft-Token bis zum Minecraft-Token.
    pub fn bis_minecraft(
        &self,
        ms: &Geheim,
        frist: impl Fn() -> Frist,
        abbruch: &Abbruch,
    ) -> Ergebnis<McToken> {
        let a = &self.einstellungen.adressen;
        let xbox = self.xbox(
            &a.xbox,
            json!({
                "Properties": {
                    "AuthMethod": "RPS",
                    "SiteName": "user.auth.xboxlive.com",
                    "RpsTicket": format!("d={}", ms.offenlegen()),
                },
                "RelyingParty": "http://auth.xboxlive.com",
                "TokenType": "JWT",
            }),
            frist(),
            abbruch,
        )?;
        let xsts = self.xbox(
            &a.xsts,
            json!({
                "Properties": {
                    "SandboxId": "RETAIL",
                    "UserTokens": [xbox.token.offenlegen()],
                },
                "RelyingParty": "rp://api.minecraftservices.com/",
                "TokenType": "JWT",
            }),
            frist(),
            abbruch,
        )?;
        let antwort = self.netz.anfrage(
            &a.minecraft,
            als_json(&json!({
                "identityToken": format!(
                    "XBL3.0 x={};{}",
                    xsts.nutzer.offenlegen(),
                    xsts.token.offenlegen()
                ),
            })),
            frist(),
            abbruch,
        )?;
        if antwort.status == 200 {
            let dauer = antwort
                .json
                .get("expires_in")
                .and_then(Value::as_i64)
                .unwrap_or(0);
            return Ok(McToken {
                token: geheim(&antwort, "/access_token")?,
                ablauf: jetzt().saturating_add(dauer),
            });
        }
        let freigabe_fehlt = antwort.status == 403
            && antwort
                .text("/errorMessage")
                .is_some_and(|t| t.to_ascii_lowercase().contains("app registration"));
        Err(if freigabe_fehlt {
            Fehler::AppNichtFreigeschaltet
        } else {
            antwort.unerwartet()
        })
    }

    fn xbox(
        &self,
        url: &Url,
        inhalt: Value,
        frist: Frist,
        abbruch: &Abbruch,
    ) -> Ergebnis<XboxToken> {
        let antwort = self.netz.anfrage(url, als_json(&inhalt), frist, abbruch)?;
        if antwort.status == 200 {
            return Ok(XboxToken {
                token: geheim(&antwort, "/Token")?,
                nutzer: geheim(&antwort, "/DisplayClaims/xui/0/uhs")?,
            });
        }
        Err(match antwort.json.get("XErr").and_then(Value::as_u64) {
            Some(2148916227) => Fehler::XboxGesperrt,
            Some(2148916233) => Fehler::KeinXboxProfil,
            Some(2148916235) => Fehler::LandNichtUnterstuetzt,
            Some(2148916236 | 2148916237) => Fehler::AltersnachweisNoetig,
            Some(2148916238) => Fehler::Kinderkonto,
            Some(code) => Fehler::XboxAbgelehnt { code },
            None => antwort.unerwartet(),
        })
    }

    /// Gehört zu dem Konto die Java-Edition (gekauft oder über Game Pass)?
    pub fn besitz(&self, token: &Geheim, frist: Frist, abbruch: &Abbruch) -> Ergebnis<()> {
        let antwort = self.netz.anfrage(
            &self.einstellungen.adressen.besitz,
            holen(token),
            frist,
            abbruch,
        )?;
        let Some(liste) = antwort
            .json
            .get("items")
            .and_then(Value::as_array)
            .filter(|_| antwort.status == 200)
        else {
            return Err(antwort.unerwartet());
        };
        let namen: Vec<&str> = liste
            .iter()
            .filter_map(|e| e.get("name")?.as_str())
            .collect();
        let java = namen.iter().any(|n| {
            matches!(*n, "product_minecraft" | "game_minecraft")
                || n.starts_with("product_game_pass")
        });
        if java {
            Ok(())
        } else if namen.iter().any(|n| n.contains("minecraft_bedrock")) {
            Err(Fehler::NurBedrock)
        } else {
            Err(Fehler::KeinMinecraft)
        }
    }

    pub fn profil(&self, token: &Geheim, frist: Frist, abbruch: &Abbruch) -> Ergebnis<Profil> {
        let antwort = self.netz.anfrage(
            &self.einstellungen.adressen.profil,
            holen(token),
            frist,
            abbruch,
        )?;
        if antwort.status == 404 {
            return Err(Fehler::KeinSpielername);
        }
        let id = antwort.text("/id").and_then(|t| Uuid::parse_str(t).ok());
        let name = antwort.text("/name").filter(|n| name_gueltig(n));
        match (antwort.status, id, name) {
            (200, Some(id), Some(name)) => Ok(Profil {
                id,
                name: name.to_owned(),
            }),
            _ => Err(antwort.unerwartet()),
        }
    }
}

/// Der Name landet in Oberfläche und Startbefehl, also keine Steuer- oder Leerzeichen.
pub(crate) fn name_gueltig(name: &str) -> bool {
    (1..=32).contains(&name.chars().count())
        && !name.chars().any(|z| z.is_control() || z.is_whitespace())
}

/// Bekannte OAuth-Fehler, die an der App liegen. Fremder Text wird nicht weitergegeben.
pub(crate) fn app_fehler(code: &str) -> Option<&'static str> {
    [
        "invalid_client",
        "unauthorized_client",
        "invalid_request",
        "invalid_scope",
        "invalid_resource",
        "unsupported_grant_type",
        "unsupported_response_type",
    ]
    .into_iter()
    .find(|c| *c == code)
}

fn geheim(antwort: &Antwort, zeiger: &str) -> Ergebnis<Geheim> {
    antwort
        .text(zeiger)
        .map(Geheim::neu)
        .ok_or_else(|| antwort.unerwartet())
}

fn als_json(wert: &Value) -> Inhalt {
    Inhalt::Json(Zeroizing::new(
        serde_json::to_vec(wert).expect("JSON aus festen Feldern"),
    ))
}

fn holen(token: &Geheim) -> Inhalt {
    Inhalt::Holen(Zeroizing::new(token.offenlegen().to_owned()))
}
