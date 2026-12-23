"""Salamischeiben: Fleischrot mit Fettstückchen, Rand aus dunkler Pelle."""
import importlib.util, os
_s = importlib.util.spec_from_file_location("wurst", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "salami_cap", "wurst.py"))
w = importlib.util.module_from_spec(_s)
_s.loader.exec_module(w)

TEXTURES = {"pelle": w.PELLE_GLATT} | {n: w.bild(w.BILDER[n]) for n in ("gross1", "gross2", "mittel1", "mittel2", "klein")}
USE = {n: w.nutze(n) for n in ("gross1", "gross2", "mittel1", "mittel2", "klein")}
COLORS = {n: "#c0564c" for n in USE}
