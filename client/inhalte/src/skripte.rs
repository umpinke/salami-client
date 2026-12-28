//! Mods, die Skripte ohne Schranken ausführen, und die Ordner, aus denen sie lesen.
//!
//! Solche Mods sind den Plattformen bekannt, ihre Skripte und Einstellungen aus einem Pack aber nicht. Wer seine
//! Skripte einsperrt (KubeJS, CraftTweaker, GroovyScript, CC: Tweaked, Figura), steht hier nicht.

use crate::modpack::endung;
use crate::plattform::{Plattform, Version};

/// Name, Projekte bei Modrinth, Projekte bei CurseForge
type Skriptmod = (
    &'static str,
    &'static [&'static str],
    &'static [&'static str],
);

const MODS: [Skriptmod; 19] = [
    ("Minescript", &["KcpXWngB"], &["657474"]),
    (
        "JsMacros",
        &["3wGWhm8A", "2m9WfquA", "XcnNwheM"],
        &["403185"],
    ),
    ("ChatTriggers", &["UiTVKucn"], &[]),
    ("ZJS", &["XIzfc6rj"], &[]),
    ("JSCore", &["VIo5vWHt"], &[]),
    ("JsScripts", &["VxHAU9TY"], &[]),
    ("PyFish", &["bdP4b2gP"], &[]),
    ("Lua Runtime", &["cW2kTjpx"], &[]),
    ("Neo Scripts", &["s423R7PC"], &[]),
    ("HollowEngine", &["tDUCPbAl"], &["906903"]),
    ("Katton", &["KAYYDcyu"], &[]),
    ("Kursive", &["y3pxdyS7"], &[]),
    ("KotlinScriptLoader", &["eyvb3TmW"], &[]),
    ("CustomNPCs", &["vFAmwl6B"], &["221826", "1052708"]),
    ("FancyMenu System Interactions", &["i9oIemgf"], &[]),
    ("DebugBridge", &["XluaQP7T"], &[]),
    ("M2Shell", &["d9Zeqv5x"], &[]),
    ("Shell Bridge", &["wTTSpHBr"], &[]),
    ("LinuxMC", &["aCp8g73B"], &[]),
];

/// Alles darin zählt als Skript, auch Textdateien: Dort stehen Selbststart und Befehle.
const ORDNER: [&str; 15] = [
    "minescript/",
    "config/jsmacros/",
    "config/chattriggers/",
    "config/zjs/",
    "config/jscore/",
    "config/jsscripts/",
    "pyfish/",
    "lua/",
    "neoscripts/",
    "hollowengine/",
    "kattonpacks/",
    ".katton/",
    "customnpcs/scripts/",
    // WorldEdit führt diese Skripte erst auf Befehl aus, dann aber ohne Schranken.
    "config/worldedit/craftscripts/",
    "craftscripts/",
];

/// Größer ist keine echte Einstellungsdatei.
pub(crate) const EINSTELLUNG_HOECHSTENS: u64 = 4 << 20;

pub(crate) fn skriptmod(v: &Version) -> Option<&'static str> {
    let treffer = MODS.iter().find(|(_, modrinth, curseforge)| {
        let l = match v.plattform {
            Plattform::Modrinth => modrinth,
            Plattform::CurseForge => curseforge,
        };
        l.contains(&v.projekt.as_str())
    });
    treffer.map(|m| m.0)
}

/// `name` ist schon gefaltet, also klein und mit `/`.
pub(crate) fn im_skriptordner(name: &str) -> bool {
    // Manche dieser Mods lesen auch aus dem Ordner der Welt.
    let in_welt = name
        .strip_prefix("saves/")
        .and_then(|r| r.split_once('/'))
        .map(|(_, r)| r);
    let beginnt = |n: &str| ORDNER.iter().any(|o| n.starts_with(o));
    beginnt(name) || in_welt.is_some_and(beginnt)
}

/// Einstellungen, bei denen erst der Inhalt zeigt, ob sie Schranken aufheben; siehe [`hebt_schranken_auf`].
pub(crate) fn inhalt_zaehlt(name: &str) -> bool {
    name == "kubejs/config/common.properties"
        || name.starts_with("config/fancymenu/") && endung(name) == "txt"
}

pub(crate) fn hebt_schranken_auf(name: &str, inhalt: &[u8]) -> bool {
    let text = String::from_utf8_lossy(inhalt).to_lowercase();
    if name.starts_with("kubejs/") {
        // Java schreibt `:` und `=` in Werten mit `\` davor. Andere Umschreibungen könnten den Namen verstecken.
        let text = ["\\:", "\\=", "\\ ", "\\#", "\\!"]
            .iter()
            .fold(text, |t, z| t.replace(z, ""));
        return text.contains('\\')
            || text
                .split(['\n', '\r'])
                .filter(|z| z.contains("disableclassfilter"))
                .any(|z| !z.trim_end().ends_with("false"));
    }
    // Aktionen von FancyMenu 2 und seinem Zusatz für das System: Befehle ausführen, Dateien holen und bewegen
    [
        "runcmd",
        "execute_terminal_command",
        "downloadfile",
        "unpackzip",
        "openfile",
        "copyfile",
        "movefile",
        "renamefile",
    ]
    .iter()
    .any(|a| text.contains(a))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn schranken() {
        let kube = "kubejs/config/common.properties";
        for frei in [
            "disableClassFilter=true",
            "a=b\r\n  DisableClassFilter : true\r\n",
            "disableClassFilter=false\ndisableClassFilter=true",
            "disable\\u0043lassFilter=true",
            "disableClass\\\nFilter=true",
        ] {
            assert!(hebt_schranken_auf(kube, frei.as_bytes()), "{frei:?}");
        }
        for zu in [
            "",
            "disableClassFilter=false\nserverOnly=false",
            "startupErrorReportUrl=https\\://example.org",
        ] {
            assert!(!hebt_schranken_auf(kube, zu.as_bytes()), "{zu:?}");
        }
        let menue = "config/fancymenu/customization/a.txt";
        assert!(inhalt_zaehlt(menue) && !inhalt_zaehlt("config/fancymenu/assets/a.png"));
        assert!(hebt_schranken_auf(menue, b"buttonaction = runcmd;calc"));
        assert!(!hebt_schranken_auf(menue, b"buttonaction = openlink;x"));
    }
}
