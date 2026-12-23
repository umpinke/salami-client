"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { createPortal } from "react-dom";
import { Icon } from "@iconify/react";
import type { UnifiedGalleryImage } from "../../types/unified";

interface ModDetailLightboxProps {
  images: UnifiedGalleryImage[];
  initialIndex: number;
  isOpen: boolean;
  onClose: () => void;
}

export function ModDetailLightbox({
  images,
  initialIndex,
  isOpen,
  onClose,
}: ModDetailLightboxProps) {
  const { t } = useTranslation();
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [isZoomed, setIsZoomed] = useState(false);

  // Reset index when opening
  useEffect(() => {
    if (isOpen) {
      setCurrentIndex(initialIndex);
      setIsZoomed(false);
    }
  }, [isOpen, initialIndex]);

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      switch (e.key) {
        case "Escape":
          // nur das Bild schließen, nicht auch die Schublade dahinter
          e.stopPropagation();
          onClose();
          break;
        case "ArrowLeft":
          goToPrevious();
          break;
        case "ArrowRight":
          goToNext();
          break;
        case " ": // Space to toggle zoom
          e.preventDefault();
          setIsZoomed((prev) => !prev);
          break;
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [isOpen, onClose]);

  const goToPrevious = useCallback(() => {
    setCurrentIndex((prev) => (prev === 0 ? images.length - 1 : prev - 1));
    setIsZoomed(false);
  }, [images.length]);

  const goToNext = useCallback(() => {
    setCurrentIndex((prev) => (prev === images.length - 1 ? 0 : prev + 1));
    setIsZoomed(false);
  }, [images.length]);

  if (!isOpen || images.length === 0) return null;

  const currentImage = images[currentIndex];

  // an <body>, sonst liegt die Leiste über dem Schließen-Knopf; über der Schublade „Mods hinzufügen“ (1001)
  return createPortal(
    <div
      className="look-lightbox fixed inset-0 z-[1050] flex items-center justify-center"
      onClick={onClose}
    >
      {/* Close Button */}
      <button
        type="button"
        onClick={onClose}
        aria-label={t("common.close")}
        title={t("common.close")}
        className="schnitt-icon-btn absolute top-4 right-4 z-10"
      >
        <Icon icon="lucide:x" />
      </button>

      {/* Navigation - Previous */}
      {images.length > 1 && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            goToPrevious();
          }}
          className="schnitt-icon-btn absolute left-4 top-1/2 -translate-y-1/2 z-10"
        >
          <Icon icon="solar:alt-arrow-left-linear" />
        </button>
      )}

      {/* Navigation - Next */}
      {images.length > 1 && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            goToNext();
          }}
          className="schnitt-icon-btn absolute right-4 top-1/2 -translate-y-1/2 z-10"
        >
          <Icon icon="solar:alt-arrow-right-linear" />
        </button>
      )}

      {/* Image Container */}
      <div
        className="relative w-[80vw] h-[60vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={currentImage.url}
          alt={currentImage.title || `Image ${currentIndex + 1}`}
          className={`
            w-full h-full object-contain
            transition-transform duration-300 cursor-pointer
            ${isZoomed ? "scale-150" : "scale-100"}
          `}
          onClick={() => setIsZoomed((prev) => !prev)}
        />
      </div>

      {/* Bottom Info Bar */}
      <div className="absolute bottom-0 left-0 right-0 p-6">
        <div className="max-w-4xl mx-auto">
          {/* Counter */}
          <div className="flex items-center justify-between mb-2">
            <span className="look-mod-note">
              {t('lightbox.counter', { current: currentIndex + 1, total: images.length })}
            </span>
            <div className="flex items-center gap-2 look-mod-note">
              <span>{t('lightbox.press_space_zoom')}</span>
              <span>|</span>
              <span>{t('lightbox.arrow_keys_navigate')}</span>
              <span>|</span>
              <span>{t('lightbox.esc_close')}</span>
            </div>
          </div>

          {/* Title & Description */}
          {(currentImage.title || currentImage.description) && (
            <div className="mt-2">
              {currentImage.title && (
                <h3>
                  {currentImage.title}
                </h3>
              )}
              {currentImage.description && (
                <p className="look-mod-note mt-1">
                  {currentImage.description}
                </p>
              )}
            </div>
          )}

          {/* Thumbnail Navigation */}
          {images.length > 1 && (
            <div className="flex gap-2 mt-4 overflow-x-auto pb-2 justify-center">
              {images.map((image, index) => (
                <button
                  key={image.url}
                  onClick={(e) => {
                    e.stopPropagation();
                    setCurrentIndex(index);
                    setIsZoomed(false);
                  }}
                  aria-current={index === currentIndex}
                  className="look-lightbox-thumb"
                >
                  <img
                    src={image.thumbnail_url || image.url}
                    alt={`Thumbnail ${index + 1}`}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
