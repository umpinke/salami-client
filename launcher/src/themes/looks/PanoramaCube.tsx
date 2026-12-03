import { useEffect, useRef } from "react";
import { CubeTextureLoader, LinearFilter, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer } from "three";
import "./panorama-cube.css";

/** Wie im Titelmenü: einmal herum in dieser Zeit, leicht nach unten geneigt. */
const TURN_SECONDS = 240;
const PITCH_RAD = (-8 * Math.PI) / 180;
/** Senkrechter Blickwinkel; der waagerechte ergibt sich aus der Breite. */
const FOV = 70;

/**
 * Das Minecraft-Panorama als langsam drehender Würfel (three.js, die sechs Bilder als Himmelswürfel,
 * die Kamera in der Mitte). Füllt den Elternrahmen (`position: absolute`). Bei „weniger Bewegung“
 * steht es still. `faces`: Seiten 0 vorne, 1 rechts, 2 hinten, 3 links, 4 oben, 5 unten – die
 * Reihenfolge der Minecraft-Dateien `panorama_0..5.png`.
 */
export function PanoramaCube({ faces, className }: { faces: string[]; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const key = faces.join("|");

  useEffect(() => {
    const host = ref.current;
    if (!host) return;

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return; // ohne WebGL bleibt der Hintergrund des Elternrahmens stehen
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.domElement.className = "panorama-cube__canvas";
    host.appendChild(renderer.domElement);

    const scene = new Scene();
    const camera = new PerspectiveCamera(FOV, 1, 0.1, 10);
    camera.rotation.order = "YXZ";
    camera.rotation.x = PITCH_RAD;

    // three erwartet +x, -x, +y, -y, +z, -z (von innen gesehen gespiegelt, daher links/rechts
    // getauscht); die Kamera schaut nach -z (= Minecraft „vorne“)
    const texture = new CubeTextureLoader().load([faces[3], faces[1], faces[4], faces[5], faces[2], faces[0]], () => draw());
    texture.colorSpace = SRGBColorSpace;
    texture.minFilter = LinearFilter;
    scene.background = texture;

    const draw = () => renderer.render(scene, camera);

    const resize = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      if (width === 0 || height === 0) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      draw();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(host);

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      camera.rotation.y = -(((now - start) / 1000) * 2 * Math.PI) / TURN_SECONDS;
      draw();
      frame = requestAnimationFrame(tick);
    };
    if (!still) frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      texture.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
    // nur neu aufbauen, wenn sich die Bilder ändern
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return <div ref={ref} className={`panorama-cube ${className ?? ""}`} aria-hidden="true" />;
}
