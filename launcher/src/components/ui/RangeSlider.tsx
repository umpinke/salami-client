"use client";

import type React from "react";
import { useEffect, useRef, useState, useCallback } from "react";
import { cn } from "../../lib/utils";
import { Icon } from "@iconify/react";
import { 
  getAccessibilityProps,
  type ComponentSize,
  type ComponentVariant 
} from "./design-system";

interface RangeSliderProps {
  value: number;
  onChange: (value: number) => void;
  onChangeEnd?: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  valueLabel?: string;
  minLabel?: string;
  maxLabel?: string;
  disabled?: boolean;
  showValue?: boolean;
  size?: ComponentSize;
  className?: string;
  variant?: ComponentVariant;
  icon?: React.ReactNode;
  label?: string;
  description?: string;
  recommendedValue?: number | number[]; // Single or multiple recommended values
  recommendedRange?: [number, number]; // Range between two values
  unit?: string;
}

export function RangeSlider({
  value,
  onChange,
  onChangeEnd,
  min,
  max,
  step = 1,
  valueLabel,
  minLabel,
  maxLabel,
  disabled = false,
  showValue = true,
  size = "md",
  className,
  icon,
  label,
  description,
  recommendedValue,
  recommendedRange,
  unit,
}: RangeSliderProps) {
  const [isHovered, setIsHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [localValue, setLocalValue] = useState(value);
  const sliderRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastChangeTimeRef = useRef(0);
  
  const accessibilityProps = getAccessibilityProps({
    label,
    description,
    disabled,
    required: false
  });

  useEffect(() => {
    if (!isDragging) {
      setLocalValue(value);
    }
  }, [value, isDragging]);
  const getPercentage = useCallback((val: number) => {
    return ((val - min) / (max - min)) * 100;
  }, [min, max]);

  const updateVisualPosition = useCallback((newValue: number) => {
    if (!progressRef.current || !thumbRef.current) return;

    const percentage = getPercentage(newValue);
    progressRef.current.style.width = `${percentage}%`;
    thumbRef.current.style.left = `${percentage}%`;
    // Die Zahl rendert React aus localValue. Früher wurde sie hier per innerHTML gesetzt –
    // danach blieb sie bei Änderungen von außen (z. B. „Zurücksetzen“) stehen.
  }, [getPercentage]);

  const calculateValueFromMouseEvent = useCallback((e: MouseEvent | React.MouseEvent) => {
    if (!trackRef.current) return localValue;
    
    const rect = trackRef.current.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const width = rect.width;
    const percentage = Math.max(0, Math.min(1, offsetX / width));
    let newValue = min + percentage * (max - min);

    if (step > 0) {
      newValue = Math.round(newValue / step) * step;
    }

    return Math.max(min, Math.min(max, newValue));
  }, [min, max, step, localValue]);

  const handleMouseEnter = () => {
    if (disabled) return;
    setIsHovered(true);
  };

  const handleMouseLeave = () => {
    if (disabled) return;
    setIsHovered(false);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (disabled) return;
    
    setIsDragging(true);
    const newValue = calculateValueFromMouseEvent(e);
    
    setLocalValue(newValue);
    updateVisualPosition(newValue);
    
    const now = Date.now();
    if (now - lastChangeTimeRef.current > 16) {
      onChange(newValue);
      lastChangeTimeRef.current = now;
    }

    if (inputRef.current) {
      inputRef.current.focus();
    }
    e.preventDefault();
  };

  const handleMouseUp = useCallback(() => {
    if (!isDragging) return;
    
    setIsDragging(false);
    
    if (onChangeEnd) {
      onChangeEnd(localValue);
    }
  }, [isDragging, localValue, onChangeEnd]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = Number(e.target.value);
    setLocalValue(newValue);
    updateVisualPosition(newValue);
    onChange(newValue);
  };

  useEffect(() => {
    const handleGlobalMouseMove = (e: MouseEvent) => {
      if (!isDragging) return;

      const newValue = calculateValueFromMouseEvent(e);
      setLocalValue(newValue);
      updateVisualPosition(newValue);
      
      const now = Date.now();
      if (now - lastChangeTimeRef.current > 16) {
        onChange(newValue);
        lastChangeTimeRef.current = now;
      }
    };

    const handleGlobalMouseUp = () => {
      if (isDragging) {
        handleMouseUp();
      }
    };

    if (isDragging) {
      document.addEventListener("mousemove", handleGlobalMouseMove);
      document.addEventListener("mouseup", handleGlobalMouseUp);
    }

    return () => {
      document.removeEventListener("mousemove", handleGlobalMouseMove);
      document.removeEventListener("mouseup", handleGlobalMouseUp);
    };
  }, [isDragging, calculateValueFromMouseEvent, onChange, handleMouseUp]);

  const recommended =
    (recommendedValue !== undefined &&
      (Array.isArray(recommendedValue) ? recommendedValue.includes(localValue) : localValue === recommendedValue)) ||
    (recommendedRange !== undefined && localValue >= recommendedRange[0] && localValue <= recommendedRange[1]);

  return (
    <div ref={sliderRef} className={cn("look-range", className)} data-size={size} data-disabled={disabled || undefined}>
      {(valueLabel || showValue) && (
        <div className="look-range-value">
          {valueLabel ? icon : null}
          <span>{valueLabel ?? `${localValue}${unit ? `${unit === "%" ? "" : " "}${unit}` : ""}`}</span>
          {recommended && <Icon icon="solar:star-bold" />}
        </div>
      )}

      <div
        className="look-range-area"
        onMouseDown={handleMouseDown}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      >
        <div className="look-range-track" ref={trackRef}>
          <div ref={progressRef} style={{ width: `${getPercentage(localValue)}%` }} />
        </div>
        <div
          ref={thumbRef}
          className="look-range-thumb"
          data-active={isHovered || isDragging || undefined}
          style={{ left: `${getPercentage(localValue)}%` }}
        />
      </div>

      {showValue && (minLabel || maxLabel) && (
        <div className="look-range-ends">
          <span>{minLabel}</span>
          <span>{maxLabel}</span>
        </div>
      )}

      <input
        ref={inputRef}
        type="range"
        min={min}
        max={max}
        step={step}
        value={localValue}
        onChange={handleChange}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        disabled={disabled}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={localValue}
        aria-valuetext={valueLabel ? `${valueLabel}: ${localValue}` : `${localValue}`}
        {...accessibilityProps}
      />
      {description && (
        <p id={accessibilityProps["aria-describedby"]} className="look-set-hint">
          {description}
        </p>
      )}
    </div>
  );
}
