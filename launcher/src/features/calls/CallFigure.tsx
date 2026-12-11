/**
 * „Kamera“ eines Anrufs: die Minecraft-Figur mit der übertragenen Haltung (skinview3d), oder – wenn die
 * Kamera aus ist oder WebGL fehlt – das Kopfbild. Es gibt nie echte Kamerabilder.
 *
 * Haltung und Pegel kommen aus `callLive` (außerhalb von React) und werden in jedem Bild gesetzt.
 */
import { useEffect, useRef, useState } from "react";
import type { SkinViewer } from "skinview3d";
import { Icon } from "@iconify/react";
import { SkinViewer3D } from "../../lib/skin3d";
import { usePlayerAvatar } from "../../hooks/usePlayerAvatar";
import { MinecraftSkinService } from "../../services/minecraft-skin-service";
import { SURFACE } from "../../components/ui/design-system";
import { SALAMI_COLORS } from "../../themes/salami/salami-theme";
import { callLive } from "./call-store";
import { poseJoints } from "./call-pose";
import type { Pose } from "./call-protocol";

/** Skins anderer Spieler, einmal pro Sitzung geladen (Mojang-Profil über das Backend). */
const skinCache = new Map<string, Promise<string | null>>();

function loadSkin(uuid: string): Promise<string | null> {
  const key = uuid.replace(/-/g, "").toLowerCase();
  let pending = skinCache.get(key);
  if (!pending) {
    pending = MinecraftSkinService.getBase64FromSkinSource({ type: "Profile", details: { query: key } })
      .then((base64) => (base64 && base64.length < 2_000_000 ? `data:image/png;base64,${base64}` : null))
      .catch(() => {
        skinCache.delete(key);
        return null;
      });
    skinCache.set(key, pending);
  }
  return pending;
}

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

interface CallFigureProps {
  uuid: string;
  /** `peer`: Haltung des anderen; `own`: die eigene, wie sie gesendet wird. */
  source: "peer" | "own";
  /** Figur zeigen (Kamera an); sonst das Kopfbild. */
  figure: boolean;
  width: number;
  height: number;
}

export function CallFigure({ uuid, source, figure, width, height }: CallFigureProps) {
  const [texture, setTexture] = useState<string | null>(null);
  const [webgl, setWebgl] = useState(true);

  useEffect(() => {
    if (!figure) return;
    let cancelled = false;
    void loadSkin(uuid).then((url) => {
      if (!cancelled) setTexture(url);
    });
    return () => {
      cancelled = true;
    };
  }, [uuid, figure]);

  const viewerRef = useRef<SkinViewer | null>(null);
  useEffect(() => {
    if (!figure || !webgl) return;
    let frame = 0;
    const still = reducedMotion();
    let bodyTurn = 0;
    let lastBody: number | null = null;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const viewer = viewerRef.current;
      if (!viewer) return;
      const pose: Pose = source === "peer" ? callLive.peerPose : callLive.ownPose;
      const level = source === "peer" ? Math.max(pose.level, callLive.peerLevel) : pose.level;
      const time = still ? 0 : performance.now() / 1000;
      const joints = poseJoints({ ...pose, level }, time);
      // Körper: nur die Änderung der Drehung zeigen, gedämpft und begrenzt (die Figur bleibt uns zugewandt)
      if (lastBody !== null) {
        let delta = pose.body - lastBody;
        if (delta > 180) delta -= 360;
        if (delta < -180) delta += 360;
        bodyTurn = Math.max(-0.6, Math.min(0.6, bodyTurn - (delta * Math.PI) / 180));
      }
      lastBody = pose.body;
      bodyTurn *= 0.92;
      const { skin } = viewer.playerObject;
      skin.head.rotation.set(joints.headX, joints.headY, 0);
      skin.body.rotation.x = joints.bodyX;
      skin.rightArm.rotation.set(joints.rightArmX, 0, joints.rightArmZ);
      skin.leftArm.rotation.x = joints.leftArmX;
      skin.rightLeg.rotation.x = joints.rightLegX;
      skin.leftLeg.rotation.x = joints.leftLegX;
      viewer.playerObject.position.y = joints.dropY;
      viewer.playerObject.rotation.y = bodyTurn;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [figure, webgl, source]);

  if (!figure || !webgl) return <HeadPicture uuid={uuid} source={source} width={width} height={height} />;
  return (
    <SkinViewer3D
      textureUrl={texture}
      animation="none"
      draggable={false}
      zoom={0.82}
      style={{ width, height }}
      onViewer={(viewer) => {
        viewerRef.current = viewer;
      }}
      onUnsupported={() => setWebgl(false)}
      unsupportedFallback={<HeadPicture uuid={uuid} source={source} width={width} height={height} />}
    />
  );
}

/** Kopfbild mit Sprechring (zeigt den Pegel). */
function HeadPicture({ uuid, source, width, height }: { uuid: string; source: "peer" | "own"; width: number; height: number }) {
  const url = usePlayerAvatar({ uuid, size: 64, overlay: true });
  const ringRef = useRef<HTMLSpanElement>(null);
  const size = Math.round(Math.min(width, height) * 0.55);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const level = source === "peer" ? callLive.peerLevel : callLive.micLevel;
      if (ringRef.current) ringRef.current.style.opacity = String(Math.min(1, level * 1.6));
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [source]);

  return (
    <div className="flex items-center justify-center" style={{ width, height }}>
      <span className="relative" style={{ width: size, height: size }}>
        <span
          ref={ringRef}
          className="absolute -inset-1.5"
          style={{ borderRadius: "calc(var(--border-radius) * 1.1)", boxShadow: `0 0 0 3px ${SALAMI_COLORS.fat}`, opacity: 0 }}
        />
        <span
          className="flex h-full w-full items-center justify-center overflow-hidden"
          style={{ backgroundColor: SURFACE.raised, borderRadius: "calc(var(--border-radius) * 0.8)" }}
        >
          {url ? (
            <img src={url} alt="" className="h-full w-full" style={{ imageRendering: "pixelated" }} draggable={false} />
          ) : (
            <Icon icon="solar:user-bold" className="h-1/2 w-1/2 text-white/30" />
          )}
        </span>
      </span>
    </div>
  );
}
