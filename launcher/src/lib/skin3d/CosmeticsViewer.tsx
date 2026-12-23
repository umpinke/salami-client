import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { FunctionAnimation, SkinViewer } from "skinview3d";
import type { CatalogBelt, CatalogBuddy, CatalogEmote, CatalogHat, CatalogWings } from "../../services/salami-cosmetics-service";
import {
  attachBelt,
  attachBuddy,
  attachEmoteExtras,
  attachHat,
  attachMiniMe,
  attachWings,
  buildHat,
  emoteClock,
  frameFigure,
  poseEmote,
  poseIdle,
  viewOf,
  type BodyObject,
  type BuddyObject,
  type BuddyPlace,
  type EmoteExtrasObject,
  type HatObject,
  type MiniMeObject,
  type MiniMePlace,
} from "./cosmetics";
import { disposeViewer } from "./dispose";
import type { SkinVariant } from "./flat-render";
import { getWebGLSupport } from "./webgl";
import { SHEET_UNITS, capeAnimation, currentFrame, frameOrigin } from "../../components/salami-capes/animated-capes";
import { TEXTURE_HEIGHT, TEXTURE_WIDTH } from "../../components/salami-capes/cape-layout";

export interface CosmeticsViewerProps {
  /** Skin-Textur (Data-URL oder Asset-URL). `null` = Standard-Skin (Steve). */
  textureUrl: string | null;
  variant?: SkinVariant | "auto";
  /** Hut, den die Figur trägt. */
  hat?: CatalogHat | null;
  /** Gürtel am Oberkörper. */
  belt?: CatalogBelt | null;
  /** Flügel am Rücken. */
  wings?: CatalogWings | null;
  /** Buddy, der die Figur begleitet, und wo er ist (ohne Angabe: über der Schulter). */
  buddy?: CatalogBuddy | null;
  buddyPlace?: BuddyPlace;
  /** Emote, das die Figur in Dauerschleife zeigt – mit Requisiten und Verwandlung, wenn es welche hat. */
  emote?: CatalogEmote | null;
  miniMe?: MiniMePlace | null;
  /** Cape am Rücken: Bild im Cape-Layout (64x32). Die mitgelieferten animierten Capes (`/capes/<name>.png`) laufen. */
  cape?: string | null;
  /** Das Cape als Umhang oder als Elytra zeigen. */
  back?: "cape" | "elytra";
  className?: string;
  style?: CSSProperties;
  /** Wird statt der 3D-Ansicht gezeigt, wenn WebGL fehlt. */
  unsupportedFallback?: ReactNode;
}

/** Standard-Skin, solange kein eigener da ist (liegt in `public/skins`). */
export const DEFAULT_SKIN_URL = "/skins/steve.png";
/**
 * Armform zum Skin. Beim Standard-Skin entscheidet das Bild: bei erhobenen Armen (Emotes) sieht man
 * ihre Rückseite, und die passt nur zur richtigen Armbreite.
 */
export const cosmeticsModelOf = (textureUrl: string | null, variant: SkinVariant | "auto" | undefined) =>
  !textureUrl || !variant || variant === "auto" ? "auto-detect" : variant === "slim" ? "slim" : "default";

/** Was gerade an der Figur hängt – die Animation liest es in jedem Bild. */
interface Stage {
  hat: HatObject | null;
  belt: BodyObject | null;
  wings: BodyObject | null;
  buddy: BuddyObject | null;
  mini: MiniMeObject | null;
  emote: CatalogEmote | null;
  extras: EmoteExtrasObject | null;
  emoteStart: number;
  now: number;
  /** Zeichnet den nächsten Frame eines animierten Capes, wenn er dran ist. */
  cape: (() => void) | null;
}

/** 3D-Figur mit Salami-Cosmetics: Hut, Gürtel, Flügel, Buddy, Emote und Mini Me wie im Spiel. Mit der Maus drehbar. */
export function CosmeticsViewer({
  textureUrl,
  variant = "auto",
  hat = null,
  belt = null,
  wings = null,
  buddy = null,
  buddyPlace = "shoulder",
  emote = null,
  miniMe = null,
  cape = null,
  back = "cape",
  className,
  style,
  unsupportedFallback = null,
}: CosmeticsViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage>({ hat: null, belt: null, wings: null, buddy: null, mini: null, emote: null, extras: null, emoteStart: 0, now: 0, cape: null });
  const [viewer, setViewer] = useState<SkinViewer | null>(null);
  const [support] = useState(getWebGLSupport);
  const [failed, setFailed] = useState(false);

  // Viewer einmal anlegen, Größe folgt dem Container
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!support.available || !container || !canvas) return;
    let created: SkinViewer;
    try {
      created = new SkinViewer({
        canvas,
        width: Math.max(1, container.clientWidth),
        height: Math.max(1, container.clientHeight),
        pixelRatio: "match-device",
      });
    } catch (error) {
      console.warn("[CosmeticsViewer] WebGL konnte nicht gestartet werden:", error);
      setFailed(true);
      return;
    }
    created.controls.enableZoom = false;
    created.controls.enablePan = false;
    // nur ein Stück nach oben und unten kippen – von unten gibt es nichts zu sehen
    created.controls.minPolarAngle = Math.PI / 2 - 0.7;
    created.controls.maxPolarAngle = Math.PI / 2 + 0.25;
    created.animation = new FunctionAnimation((player, progress) => {
      const current = stage.current;
      current.now = progress;
      poseIdle(player.skin, progress);
      if (current.emote) {
        const { t, weight } = emoteClock(current.emote, progress - current.emoteStart);
        if (weight > 0) poseEmote(player.skin, current.emote, t, weight);
        current.extras?.update(t, weight);
      }
      current.hat?.animate(progress);
      current.belt?.animate(progress);
      current.wings?.animate(progress);
      current.buddy?.animate(progress);
      current.mini?.animate(progress);
      current.cape?.();
    });
    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) created.setSize(width, height);
    });
    resize.observe(container);
    setViewer(created);
    return () => {
      resize.disconnect();
      disposeViewer(created);
      setViewer(null);
    };
  }, [support]);

  useEffect(() => {
    if (!viewer) return;
    viewer
      .loadSkin(textureUrl || DEFAULT_SKIN_URL, { model: cosmeticsModelOf(textureUrl, variant) })
      // das Mini Me trägt denselben Skin: nach jedem Laden neu übernehmen
      .then(() => stage.current.mini?.syncSkin(viewer.playerObject))
      .catch((error: unknown) => console.warn("[CosmeticsViewer] Skin konnte nicht geladen werden:", error));
  }, [viewer, textureUrl, variant]);

  // Ausschnitt und Drehung passen zum gezeigten Cosmetic (Hut am Kopf, Mini Me neben der Figur …)
  const view = useMemo(
    () => viewOf({ hat, belt, wings, buddy: buddy ? buddyPlace : null, emote, miniMe, back: cape ? back : null }),
    [hat, belt, wings, buddy, buddyPlace, emote, miniMe, cape, back],
  );
  useEffect(() => {
    if (viewer) frameFigure(viewer, view);
  }, [viewer, view.focus, view.rotation, view.close]);

  // Cape: ein Bild einfach laden; bei den animierten wird der aktuelle Frame aus dem Raster kopiert
  useEffect(() => {
    if (!viewer) return;
    if (!cape) {
      viewer.loadCape(null);
      return;
    }
    const animation = capeAnimation(cape);
    let cancelled = false;
    if (!animation) {
      viewer.loadCape(cape, { backEquipment: back }).catch((error: unknown) => {
        if (!cancelled) console.warn("[CosmeticsViewer] Cape konnte nicht geladen werden:", error);
      });
      return () => {
        cancelled = true;
      };
    }
    const { sheet } = animation;
    const canvas = document.createElement("canvas");
    canvas.width = TEXTURE_WIDTH * sheet.scale;
    canvas.height = TEXTURE_HEIGHT * sheet.scale;
    const context = canvas.getContext("2d");
    const image = new Image();
    let shown = -1;
    image.onload = () => {
      if (cancelled || !context) return;
      const draw = () => {
        const frame = currentFrame(animation);
        if (frame === shown) return;
        shown = frame;
        const w = SHEET_UNITS.width * sheet.scale;
        const h = SHEET_UNITS.height * sheet.scale;
        const [x, y] = frameOrigin(sheet, frame, SHEET_UNITS.width, SHEET_UNITS.height);
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, x, y, w, h, 0, 0, w, h);
        viewer.loadCape(canvas, { backEquipment: back });
      };
      stage.current.cape = draw;
      draw();
    };
    image.src = sheet.url;
    return () => {
      cancelled = true;
      stage.current.cape = null;
    };
  }, [viewer, cape, back]);

  useEffect(() => {
    if (!viewer || !hat) return;
    const object = buildHat(hat);
    attachHat(viewer.playerObject, hat, object);
    stage.current.hat = object;
    return () => {
      stage.current.hat = null;
      object.dispose();
    };
  }, [viewer, hat]);

  useEffect(() => {
    if (!viewer || !belt) return;
    const object = attachBelt(viewer.playerObject, belt);
    stage.current.belt = object;
    return () => {
      stage.current.belt = null;
      object.dispose();
    };
  }, [viewer, belt]);

  useEffect(() => {
    if (!viewer || !wings) return;
    const object = attachWings(viewer.playerObject, wings);
    stage.current.wings = object;
    return () => {
      stage.current.wings = null;
      object.dispose();
    };
  }, [viewer, wings]);

  useEffect(() => {
    if (!viewer || !buddy) return;
    const object = attachBuddy(viewer.playerObject, buddy, buddyPlace);
    stage.current.buddy = object;
    return () => {
      stage.current.buddy = null;
      object.dispose();
    };
  }, [viewer, buddy, buddyPlace]);

  useEffect(() => {
    if (!viewer || !miniMe) return;
    const object = attachMiniMe(viewer.playerObject, miniMe);
    object.syncSkin(viewer.playerObject);
    stage.current.mini = object;
    return () => {
      stage.current.mini = null;
      object.dispose();
    };
  }, [viewer, miniMe]);

  // ein anderes Emote beginnt von vorn – mit dem, was es mitbringt (Requisiten, Verwandlung)
  useEffect(() => {
    stage.current.emote = emote;
    stage.current.emoteStart = stage.current.now;
    if (!viewer || !emote) return;
    const extras = attachEmoteExtras(viewer.playerObject, emote);
    stage.current.extras = extras;
    return () => {
      stage.current.extras = null;
      extras?.dispose();
    };
  }, [viewer, emote]);

  if (!support.available || failed) return <>{unsupportedFallback}</>;
  return (
    <div ref={containerRef} className={className} style={{ position: "relative", ...style }}>
      <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
    </div>
  );
}
