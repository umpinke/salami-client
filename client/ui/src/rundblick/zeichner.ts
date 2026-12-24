import { achsen, type Blick } from "./blick";

/** Reihenfolge der Würfelseiten in WebGL: +x, -x, +y, -y, +z, -z */
const SEITEN = ["rechts", "links", "oben", "unten", "vorn", "hinten"] as const;
export const seitenbild = (name: (typeof SEITEN)[number]) => `/rundblick/${name}.webp`;

// Ein Dreieck über die ganze Fläche; jeder Bildpunkt schaut in seine Richtung.
const ECKEN = `#version 300 es
uniform vec3 rechts, oben, vorn;
out vec3 richtung;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  richtung = vorn + p.x * rechts + p.y * oben;
  gl_Position = vec4(p, 0.0, 1.0);
}`;
const PUNKTE = `#version 300 es
precision highp float;
uniform samplerCube welt;
in vec3 richtung;
out vec4 farbe;
void main() {
  farbe = vec4(texture(welt, richtung, -0.5).rgb, 1.0);
}`;

export interface Zeichner {
  zeichnen: (blick: Blick, breite: number, hoehe: number) => void;
  freigeben: () => void;
}

export async function bilderLaden(): Promise<HTMLImageElement[]> {
  return Promise.all(
    SEITEN.map(async (name) => {
      const bild = new Image();
      bild.src = seitenbild(name);
      await bild.decode();
      return bild;
    }),
  );
}

export const kontextHolen = (flaeche: HTMLCanvasElement) =>
  flaeche.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "low-power" });

/** Wirft, wenn die Grafik nicht mitspielt; dann zeigt der Rundblick ein normales Bild. */
export function zeichnerBauen(gl: WebGL2RenderingContext, bilder: HTMLImageElement[]): Zeichner {
  const programm = gl.createProgram();
  for (const [art, text] of [[gl.VERTEX_SHADER, ECKEN], [gl.FRAGMENT_SHADER, PUNKTE]] as const) {
    const teil = gl.createShader(art);
    if (!teil) throw new Error("Rundblick: kein Shader");
    gl.shaderSource(teil, text);
    gl.compileShader(teil);
    gl.attachShader(programm, teil);
    gl.deleteShader(teil);
  }
  gl.linkProgram(programm);
  if (!gl.getProgramParameter(programm, gl.LINK_STATUS)) throw new Error(`Rundblick: ${gl.getProgramInfoLog(programm)}`);
  gl.useProgram(programm);

  // WebGL 2 mischt über Würfelkanten hinweg. Die Seiten liegen von innen gesehen schon richtig, nichts wird gespiegelt.
  const welt = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, welt);
  bilder.forEach((bild, i) => gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bild));
  gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  // zu groß, nicht quadratisch oder ungleich große Seiten
  if (gl.getError() !== gl.NO_ERROR) throw new Error("Rundblick: Würfelseiten passen nicht");

  const ort = (name: string) => gl.getUniformLocation(programm, name);
  const [rechts, oben, vorn] = [ort("rechts"), ort("oben"), ort("vorn")];
  return {
    zeichnen(blick, breite, hoehe) {
      const dichte = Math.min(2, window.devicePixelRatio || 1);
      const [b, h] = [Math.max(1, Math.round(breite * dichte)), Math.max(1, Math.round(hoehe * dichte))];
      if (gl.canvas.width !== b || gl.canvas.height !== h) {
        gl.canvas.width = b;
        gl.canvas.height = h;
        gl.viewport(0, 0, b, h);
      }
      const a = achsen(blick, breite, hoehe);
      gl.uniform3fv(rechts, a.rechts);
      gl.uniform3fv(oben, a.oben);
      gl.uniform3fv(vorn, a.vorn);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    freigeben() {
      gl.deleteTexture(welt);
      gl.deleteProgram(programm);
    },
  };
}
