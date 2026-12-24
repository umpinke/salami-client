import { useEffect, useState } from "react";
import { SkinViewer } from "skinview3d";
import { Box3, InstancedMesh, Mesh } from "three";
import type { CatalogEmote } from "../../services/salami-cosmetics-service";
import type { Piece } from "../../services/salami-outfit";
import {
  attachEmoteExtras,
  attachMiniMe,
  attachPiece,
  frameFigure,
  headTop,
  poseEmote,
  resetBody,
  viewOf,
  type BodyObject,
  type EmoteExtrasObject,
  type MiniMeObject,
  type MiniMePlace,
} from "./cosmetics";
import { DEFAULT_SKIN_URL, cosmeticsModelOf } from "./CosmeticsViewer";
import { disposeViewer } from "./dispose";
import type { SkinVariant } from "./flat-render";
import { isWebGLAvailable } from "./webgl";

/** Was auf ein Vorschaubild soll: die Figur mit Hüten, Gürteln, Flügeln und Buddys, in der Haltung eines Emotes oder mit Mini Me. */
export interface CosmeticSnapshotRequest {
  /** Skin-Textur; `null` = Standard-Skin (Steve). */
  textureUrl: string | null;
  variant?: SkinVariant | "auto";
  pieces?: Piece[];
  emote?: CatalogEmote;
  miniMe?: MiniMePlace;
  /** Kantenlänge des quadratischen Bildes in Pixeln. */
  size: number;
}

/** Nach so langer Ruhe wird der WebGL-Kontext freigegeben. */
const IDLE_DISPOSE_MS = 15_000;

let shared: SkinViewer | null = null;
let sharedSkin: string | null = null;
let disposeTimer: ReturnType<typeof setTimeout> | null = null;
let queue: Promise<unknown> = Promise.resolve();

/** So viele Pixel der Figur sind bei Vergrößerung 1 im quadratischen Bild zu sehen, mit etwas Rand. */
const FULL_VIEW = 31;

/**
 * Rückt ein Emote in die Bildmitte und so nah heran, wie Figur und Requisiten es zulassen: Das Bild zeigt nur
 * einen Augenblick, der Platz für den ganzen Sprung wäre leer. Teilchen zählen nicht mit.
 */
function fitEmote(viewer: SkinViewer): void {
  const wrapper = viewer.playerWrapper;
  wrapper.position.y = 0;
  wrapper.updateMatrixWorld(true);
  const bounds = new Box3();
  wrapper.traverseVisible((object) => {
    if (!(object instanceof Mesh) || object instanceof InstancedMesh) return;
    object.geometry.computeBoundingBox();
    if (object.geometry.boundingBox) bounds.union(object.geometry.boundingBox.clone().applyMatrix4(object.matrixWorld));
  });
  if (bounds.isEmpty()) return;
  wrapper.position.y = -(bounds.min.y + bounds.max.y) / 2;
  // seitlich bleibt die Figur in der Mitte, also zählt die weiter entfernte Seite doppelt
  const width = 2 * Math.max(-bounds.min.x, bounds.max.x);
  viewer.zoom = Math.min(0.8, FULL_VIEW / Math.max(bounds.max.y - bounds.min.y, width));
}

async function draw(request: CosmeticSnapshotRequest): Promise<string> {
  if (disposeTimer) clearTimeout(disposeTimer);
  if (!shared) {
    shared = new SkinViewer({
      width: request.size,
      height: request.size,
      preserveDrawingBuffer: true,
      renderPaused: true,
      enableControls: false,
      pixelRatio: 1,
    });
    sharedSkin = null;
  }
  const viewer = shared;
  let worn: BodyObject[] = [];
  let extras: EmoteExtrasObject | null = null;
  let mini: MiniMeObject | null = null;
  try {
    viewer.setSize(request.size, request.size);
    const model = cosmeticsModelOf(request.textureUrl, request.variant);
    const skin = `${model}|${request.textureUrl ?? DEFAULT_SKIN_URL}`;
    if (skin !== sharedSkin) {
      sharedSkin = null;
      await viewer.loadSkin(request.textureUrl ?? DEFAULT_SKIN_URL, { model });
      sharedSkin = skin;
    }
    const player = viewer.playerObject;
    player.skin.resetJoints();
    resetBody(player.skin);
    const pieces = request.pieces ?? [];
    const head = headTop(pieces);
    worn = pieces.map((piece) => attachPiece(player, piece, head));
    if (request.emote) {
      poseEmote(player.skin, request.emote, request.emote.iconTime, 1);
      extras = attachEmoteExtras(player, request.emote);
      extras?.update(request.emote.iconTime, 1);
    }
    if (request.miniMe) {
      mini = attachMiniMe(player, request.miniMe, head);
      mini.syncSkin(player);
    }
    frameFigure(viewer, viewOf(request));
    if (request.emote) fitEmote(viewer);
    viewer.render();
    return viewer.canvas.toDataURL("image/png");
  } finally {
    worn.forEach((object) => object.dispose());
    extras?.dispose();
    mini?.dispose();
    disposeTimer = setTimeout(() => {
      if (shared) disposeViewer(shared);
      shared = null;
    }, IDLE_DISPOSE_MS);
  }
}

/** Rendert ein Vorschaubild (Data-URL). Aufträge laufen nacheinander über einen gemeinsamen Viewer. */
export function renderCosmeticSnapshot(request: CosmeticSnapshotRequest): Promise<string> {
  const job = queue.then(() => draw(request));
  queue = job.catch(() => undefined);
  return job;
}

// Bilder je Katalog-Eintrag merken: lädt der Launcher den Katalog neu, sind es neue Einträge und neue Bilder.
const MINI_ME_KEYS: Record<MiniMePlace, object> = { hand: {}, shoulder: {}, head: {}, follow: {} };
const cache = new WeakMap<object, Map<string, Promise<string>>>();

/** Was die Figur trägt, als Text zum Vergleichen. */
const keyOf = (pieces: Piece[] | undefined) =>
  (pieces ?? []).map((piece) => `${piece.type}:${piece.item.id}${piece.type === "buddy" ? `:${piece.place}` : ""}`).join(",");

function cached(request: CosmeticSnapshotRequest): Promise<string> {
  const item = request.pieces?.[0]?.item ?? request.emote ?? (request.miniMe ? MINI_ME_KEYS[request.miniMe] : null);
  if (!item) return renderCosmeticSnapshot(request);
  let images = cache.get(item);
  if (!images) cache.set(item, (images = new Map()));
  const key = `${request.size}|${request.variant ?? "auto"}|${keyOf(request.pieces)}|${request.textureUrl ?? ""}`;
  let image = images.get(key);
  if (!image) {
    image = renderCosmeticSnapshot(request);
    images.set(key, image);
    // ein fehlgeschlagener Versuch soll den nächsten nicht blockieren
    image.catch(() => images.delete(key));
  }
  return image;
}

/**
 * Vorschaubild eines Cosmetics als Data-URL. `null`, solange es gerendert wird, ohne WebGL oder
 * wenn `request` fehlt (z. B. der Skin noch lädt).
 */
export function useCosmeticSnapshot(request: CosmeticSnapshotRequest | null): string | null {
  const [image, setImage] = useState<string | null>(null);
  const { textureUrl, variant, pieces, emote, miniMe, size } = request ?? ({} as Partial<CosmeticSnapshotRequest>);
  // die Liste ist bei jedem Aufruf neu, es zählt, was darin steht
  const key = keyOf(pieces);
  const first = pieces?.[0]?.item;
  const wanted = request !== null;
  useEffect(() => {
    setImage(null);
    if (!wanted || !isWebGLAvailable()) return;
    let cancelled = false;
    cached({ textureUrl: textureUrl ?? null, variant, pieces, emote, miniMe, size: size ?? 128 })
      .then((url) => {
        if (!cancelled) setImage(url);
      })
      .catch((error: unknown) => console.warn("[cosmetics] Vorschaubild konnte nicht erstellt werden:", error));
    return () => {
      cancelled = true;
    };
  }, [wanted, textureUrl, variant, key, first, emote, miniMe, size]);
  return image;
}
