// Zeigt ohne Oberfläche, dass Brücke und Kern antworten.
const stand = document.getElementById('stand');
const rufe = (befehl, a = {}) => window.__TAURI_INTERNALS__.invoke(befehl, a);
(async () => {
  try {
    const start = await rufe('programm_start');
    const profile = await rufe('profile_liste');
    const fenster = await rufe('fenster_zustand');
    stand.textContent = JSON.stringify({ start, profile, fenster }, null, 2);
  } catch (f) {
    stand.textContent = JSON.stringify(f, null, 2);
  }
})();
