"use client";

import { useRef, useState } from "react";
import { Icon } from "@iconify/react";
import { useThemeStore } from "../store/useThemeStore";
import { BACKGROUND_EFFECTS } from "../store/background-effect-store";
import { useQualitySettingsStore } from "../store/quality-settings-store";
import { MatrixRainEffect } from "./effects/MatrixRainEffect";
import { EnchantmentParticlesEffect } from "./effects/EnchantmentParticlesEffect";
import { NebulaWaves } from "./effects/NebulaWaves";
import { NebulaParticles } from "./effects/NebulaParticles";
import { NebulaGrid } from "./effects/NebulaGrid";
import { NebulaVoxels } from "./effects/NebulaVoxels";
import { NebulaLightning } from "./effects/NebulaLightning";
import { NebulaLiquidChrome } from "./effects/NebulaLiquidChrome";

interface EffectPreviewCardProps {
  effectId: string;
  name: string;
  icon: string;
  onClick: () => void;
  isActive: boolean;
}

export default function EffectPreviewCard({
  effectId,
  name,
  icon,
  onClick,
  isActive,
}: EffectPreviewCardProps) {
  const { accentColor } = useThemeStore();
  const [isHovered, setIsHovered] = useState(false);
  const cardRef = useRef<HTMLButtonElement>(null);
  const { qualityLevel } = useQualitySettingsStore();

  const getQualityParams = () => {
    switch (qualityLevel) {
      case "low":
        return { particleCount: 30, opacity: 0.3, speed: 0.5 };
      case "high":
        return { particleCount: 80, opacity: 0.4, speed: 1.5 };
      default: // medium
        return { particleCount: 50, opacity: 0.3, speed: 1 };
    }
  };

  const qualityParams = getQualityParams();

  const renderEffect = () => {
    const previewProps = {
      ...qualityParams,
      className: "pointer-events-none",
      forceEnable: true,
    };

    switch (effectId) {
      case BACKGROUND_EFFECTS.MATRIX_RAIN:
        return <MatrixRainEffect {...previewProps} />;
      case BACKGROUND_EFFECTS.ENCHANTMENT_PARTICLES:
        return (
          <EnchantmentParticlesEffect
            particleCount={qualityParams.particleCount}
            interactive={false}
            {...previewProps}
          />
        );
      case BACKGROUND_EFFECTS.NEBULA_WAVES:
        return <NebulaWaves {...previewProps} />;
      case BACKGROUND_EFFECTS.NEBULA_PARTICLES:
        return (
          <NebulaParticles
            particleCount={qualityParams.particleCount}
            {...previewProps}
          />
        );
      case BACKGROUND_EFFECTS.NEBULA_GRID:
        return <NebulaGrid gridSize={20} {...previewProps} />;
      case BACKGROUND_EFFECTS.NEBULA_VOXELS:
        return (
          <NebulaVoxels
            cubeCount={qualityParams.particleCount / 2}
            {...previewProps}
          />
        );
      case BACKGROUND_EFFECTS.NEBULA_LIGHTNING:
        return (
          <NebulaLightning
            speed={qualityParams.speed}
            intensity={0.8}
            {...previewProps}
          />
        );
      case BACKGROUND_EFFECTS.NEBULA_LIQUID_CHROME:
        return (
          <NebulaLiquidChrome
            speed={qualityParams.speed * 0.15}
            {...previewProps}
          />
        );
      default:
        return null;
    }
  };

  return (
    <button
      ref={cardRef}
      type="button"
      aria-pressed={isActive}
      data-selected={isActive || undefined}
      className="look-option look-set-effect"
      onClick={onClick}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <span className="look-set-effect-picture">{renderEffect()}</span>
      <Icon icon={icon} />
      <span>{name}</span>
    </button>
  );
}
