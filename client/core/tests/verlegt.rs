//! Verlegte Spieldaten: Neu Ladbares liegt direkt im gewählten Ordner, Java bleibt.
use salami_core::Ordner;

#[test]
fn java_bleibt_am_normalen_ort() {
    let o = tempfile::tempdir().unwrap();
    let normal = Ordner::neu(o.path()).unwrap();
    let java = normal.java();
    let laeufe = normal.laeufe();
    let x = o.path().join("x");
    let v = normal.verlegt(&x);
    assert_eq!((v.meta.clone(), v.java(), v.laeufe()), (x, java, laeufe));
}
