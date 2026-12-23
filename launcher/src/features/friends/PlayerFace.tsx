import { Icon } from "@iconify/react";
import { usePlayerAvatar } from "../../hooks/usePlayerAvatar";

/** Kopf eines Spielers als Kachel, solange er lädt ein Umriss. Aussehen: `schnitt-face` in freunde.css. */
export function PlayerFace({ uuid, size = 40 }: { uuid: string; size?: number }) {
  const url = usePlayerAvatar({ uuid, size: 64, overlay: true });
  return (
    <span className="schnitt-face" style={{ width: size, height: size }}>
      {url ? <img src={url} alt="" draggable={false} /> : <Icon icon="solar:user-linear" aria-hidden="true" />}
    </span>
  );
}
