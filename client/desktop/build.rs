fn main() {
    println!("cargo:rerun-if-changed=permissions");
    println!("cargo:rerun-if-changed=capabilities");
    println!("cargo:rerun-if-changed=../ui/dist");
    for name in ["SALAMI_DPAPI_ZUSATZ", "SALAMI_CURSEFORGE_KEY"] {
        println!("cargo:rerun-if-env-changed={name}");
    }
    // Ohne gebaute Oberfläche reicht zum Entwickeln eine Ersatzseite; ein Release muss sie haben.
    let fehlt = !std::path::Path::new("../ui/dist/index.html").exists();
    if fehlt && std::env::var("PROFILE").as_deref() == Ok("debug") {
        let ersatz = r#"{"build":{"frontendDist":"platzhalter"}}"#;
        println!("cargo:warning=client/ui/dist fehlt, es gilt die Ersatzseite");
        println!("cargo:rustc-env=TAURI_CONFIG={ersatz}");
        std::env::set_var("TAURI_CONFIG", ersatz);
    }
    tauri_build::build();
}
