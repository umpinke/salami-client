"use client";

import React, { useState, useRef } from "react";
import { Icon } from "@iconify/react";
import { useTranslation } from "react-i18next";
import type { UnifiedGalleryImage } from "../../types/unified";
import { ModDetailLightbox } from "./ModDetailLightbox";
import { DeliLabel } from "../../themes/salami/SalamiStage";
import { KanteButton, SectionHeading } from "../modrinth/v2/FeinkostParts";

interface ModDetailGalleryProps {
  images: UnifiedGalleryImage[];
}

export function ModDetailGallery({ images }: ModDetailGalleryProps) {
  const { t } = useTranslation();
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const openLightbox = (index: number) => {
    setLightboxIndex(index);
    setLightboxOpen(true);
  };

  const scrollLeft = () => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollBy({ left: -300, behavior: "smooth" });
    }
  };

  const scrollRight = () => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollBy({ left: 300, behavior: "smooth" });
    }
  };

  // Sort images by ordering, with featured first
  const sortedImages = [...images].sort((a, b) => {
    if (a.featured && !b.featured) return -1;
    if (!a.featured && b.featured) return 1;
    return a.ordering - b.ordering;
  });

  return (
    <>
      <div className="look-mod-gallery relative">
        {/* Section Title */}
        <SectionHeading
          className="mb-3"
          right={
            <span className="look-mod-note">
              {t("mod_detail.gallery.count", { count: images.length })}
            </span>
          }
        >
          {t("mod_detail.gallery.title")}
        </SectionHeading>

        {/* Gallery Container with Navigation */}
        <div className="relative">
          {/* Left Navigation Button */}
          {images.length > 3 && (
            <div className="absolute left-2 top-1/2 z-10 -translate-y-1/2">
              <KanteButton
                iconOnly
                onClick={scrollLeft}
                icon={<Icon icon="solar:alt-arrow-left-linear" className="w-5 h-5" />}
              />
            </div>
          )}

          {/* Right Navigation Button */}
          {images.length > 3 && (
            <div className="absolute right-2 top-1/2 z-10 -translate-y-1/2">
              <KanteButton
                iconOnly
                onClick={scrollRight}
                icon={<Icon icon="solar:alt-arrow-right-linear" className="w-5 h-5" />}
              />
            </div>
          )}

          {/* Image Container */}
          <div
            ref={scrollContainerRef}
            data-few={images.length <= 3 || undefined}
            className="look-mod-shots flex gap-3 overflow-x-auto [&::-webkit-scrollbar]:hidden"
            style={{
              scrollSnapType: "x mandatory",
              scrollbarWidth: "none",
              msOverflowStyle: "none",
            }}
          >
          {sortedImages.map((image, index) => (
            <button
              key={image.url}
              onClick={() => openLightbox(index)}
              className="look-mod-shot"
              style={{ scrollSnapAlign: "start" }}
            >
              <img
                src={image.thumbnail_url || image.url}
                alt={image.title || t("mod_detail.gallery.image", { number: index + 1 })}
                className="h-40 w-auto min-w-[200px] max-w-[320px] object-cover"
                loading="lazy"
              />

              {/* Featured Badge */}
              {image.featured && (
                <div className="pointer-events-none absolute left-2 top-2">
                  <DeliLabel size="sm">{t("mod_detail.gallery.featured")}</DeliLabel>
                </div>
              )}

              {/* Title (if available) */}
              {image.title && (
                <span className="look-mod-shot-title">{image.title}</span>
              )}
            </button>
          ))}
          </div>
        </div>
      </div>

      {/* Lightbox */}
      <ModDetailLightbox
        images={sortedImages}
        initialIndex={lightboxIndex}
        isOpen={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
      />
    </>
  );
}
