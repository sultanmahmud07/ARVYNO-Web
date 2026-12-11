"use client";

import React, {
  useState,
  useEffect,
  useCallback,
  useRef,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import Image from "next/image";
import { Product, ProductSize } from "@/types/product";
import { useCart } from "@/hooks/use-cart";
import { formatPrice } from "@/lib/utils";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  ShoppingBag,
  Check,
  Minimize2,
  Minus,
  Plus,
} from "lucide-react";

interface DressShowcaseBannerProps {
  dresses: Product[];
}

const AUTO_LOOP_INTERVAL_MS = 5000;
const SWIPE_THRESHOLD_PX = 42;

const BANNER_ACCENT_RGB: Record<string, string> = {
  "arv-hd-001": "220, 38, 38",   // Spider-Man Webbed Crimson
  "arv-hd-004": "16, 185, 129",  // Eren Jaeger Attack Emerald
  "arv-hd-005": "249, 115, 22",  // Money Flame Orange
  "arv-hd-008": "190, 46, 78",   // Stonehead Burgundy Wine
  "arv-hd-010": "239, 68, 68",   // White Spider Crimson
  "arv-hd-011": "220, 38, 38",   // Ornamental Dimension Crimson
  "arv-hd-012": "239, 68, 68",   // Ferrari Racing Scarlet
  "arv-hd-013": "59, 130, 246",  // Spider-Man Multiverse Electric Blue
  "arv-ds-008": "245, 158, 11",  // Programmer Code Amber Gold
  "arv-ds-009": "34, 197, 94",   // Social Introvert Neon Green
  "arv-ds-010": "22, 163, 74",   // Forest Racing Emerald
  "arv-ds-012": "234, 179, 8",   // Vitamin Cash Gold
  "arv-bg-001": "201, 162, 39",  // Obsidian Baggy Atelier Gold
  "arv-bg-002": "216, 195, 165", // Biscuit Beige Sand
};

function hexToRgbTuple(hex: string): [number, number, number] | null {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return [r, g, b];
}

function getProductGlowRgb(product: Product, selectedColorName?: string): string {
  // If user chose a distinct bright/vibrant swatch, honor it
  if (selectedColorName) {
    const matched = product.colors.find((c) => c.name === selectedColorName);
    const rgb = matched ? hexToRgbTuple(matched.hex) : null;
    if (rgb && Math.max(...rgb) > 75) {
      return `${rgb[0]}, ${rgb[1]}, ${rgb[2]}`;
    }
  }

  if (BANNER_ACCENT_RGB[product.id]) {
    return BANNER_ACCENT_RGB[product.id];
  }

  for (const c of product.colors) {
    const rgb = hexToRgbTuple(c.hex);
    if (rgb && Math.max(...rgb) > 75) {
      return `${rgb[0]}, ${rgb[1]}, ${rgb[2]}`;
    }
  }

  return "201, 162, 39";
}

/**
 * Computes shortest circular offset in [-floor(total/2), floor(total/2)]
 * so garments form a seamless 3D loop in both directions.
 */
function getCircularOffset(
  index: number,
  activeIndex: number,
  total: number
): number {
  if (total <= 1) return 0;
  const half = Math.floor(total / 2);
  let offset = index - activeIndex;
  if (offset > half) offset -= total;
  if (offset < -half) offset += total;
  return offset;
}

function subscribeReducedMotion(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

function getReducedMotionSnapshot() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getReducedMotionServerSnapshot() {
  return false;
}

export function DressShowcaseBanner({ dresses }: DressShowcaseBannerProps) {
  const total = dresses.length;
  const { addItem } = useCart();

  const [activeIndex, setActiveIndex] = useState(0);
  const [isExpanded, setIsExpanded] = useState(false);
  const [displayedIndex, setDisplayedIndex] = useState(0);
  const [displayedExpanded, setDisplayedExpanded] = useState(false);
  const [isContentFadingOut, setIsContentFadingOut] = useState(false);

  const [isPaused, setIsPaused] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [dragX, setDragX] = useState(0);
  const [spreadPx, setSpreadPx] = useState(215);
  const [selectedSizes, setSelectedSizes] = useState<
    Record<string, ProductSize>
  >({});
  const [selectedColors, setSelectedColors] = useState<Record<string, string>>(
    {}
  );
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [addedProductId, setAddedProductId] = useState<string | null>(null);
  const [liveStatus, setLiveStatus] = useState("");

  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );

  const pointerStartXRef = useRef<number | null>(null);
  const didSwipeRef = useRef(false);

  // Sync responsive 3D arc spread for the 8-column right stage
  useEffect(() => {
    const updateLayout = () => {
      if (window.innerWidth < 640) {
        setSpreadPx(125);
      } else if (window.innerWidth < 1024) {
        setSpreadPx(170);
      } else if (window.innerWidth < 1280) {
        setSpreadPx(190);
      } else {
        setSpreadPx(215);
      }
    };

    const rafId = requestAnimationFrame(updateLayout);
    window.addEventListener("resize", updateLayout);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", updateLayout);
    };
  }, []);

  // Slow, smooth in-and-out transition for left-side content
  useEffect(() => {
    if (
      activeIndex === displayedIndex &&
      isExpanded === displayedExpanded
    ) {
      return;
    }

    const outDelay = prefersReducedMotion ? 0 : 340;
    const startTimer = setTimeout(() => {
      setIsContentFadingOut(true);
    }, 0);

    const swapTimer = setTimeout(() => {
      setDisplayedIndex(activeIndex);
      setDisplayedExpanded(isExpanded);
      setIsContentFadingOut(false);
    }, outDelay);

    return () => {
      clearTimeout(startTimer);
      clearTimeout(swapTimer);
    };
  }, [
    activeIndex,
    isExpanded,
    displayedIndex,
    displayedExpanded,
    prefersReducedMotion,
  ]);

  const announceSlide = useCallback(
    (nextIdx: number) => {
      const target = dresses[nextIdx];
      if (target) {
        setLiveStatus(
          `Dress ${nextIdx + 1} of ${total}: ${target.name}`
        );
      }
    },
    [dresses, total]
  );

  const goToNext = useCallback(
    (userInitiated = false) => {
      if (total <= 1) return;
      setActiveIndex((prev) => {
        const next = (prev + 1) % total;
        if (userInitiated) announceSlide(next);
        return next;
      });
    },
    [total, announceSlide]
  );

  const goToPrev = useCallback(
    (userInitiated = false) => {
      if (total <= 1) return;
      setActiveIndex((prev) => {
        const next = (prev - 1 + total) % total;
        if (userInitiated) announceSlide(next);
        return next;
      });
    },
    [total, announceSlide]
  );

  const goToIndex = useCallback(
    (idx: number) => {
      setActiveIndex(idx);
      announceSlide(idx);
    },
    [announceSlide]
  );

  // Continuous 3D auto-loop timer (paused while inspecting enlarged image or dragging)
  useEffect(() => {
    if (
      isPaused ||
      isExpanded ||
      isDragging ||
      prefersReducedMotion ||
      total <= 1
    ) {
      return;
    }

    const timer = setInterval(() => {
      goToNext(false);
    }, AUTO_LOOP_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [isPaused, isExpanded, isDragging, prefersReducedMotion, total, goToNext]);

  // Unified Pointer Swipe / Drag Handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    pointerStartXRef.current = e.clientX;
    didSwipeRef.current = false;
    setIsDragging(true);
    setDragX(0);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || pointerStartXRef.current === null) return;
    const delta = e.clientX - pointerStartXRef.current;
    if (Math.abs(delta) > 8) {
      didSwipeRef.current = true;
    }
    const clamped = Math.max(-240, Math.min(240, delta));
    setDragX(clamped);
  };

  const finishSwipe = () => {
    if (!isDragging) return;
    if (dragX <= -SWIPE_THRESHOLD_PX) {
      setIsExpanded(false);
      goToNext(true);
    } else if (dragX >= SWIPE_THRESHOLD_PX) {
      setIsExpanded(false);
      goToPrev(true);
    }
    setIsDragging(false);
    setDragX(0);
    pointerStartXRef.current = null;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (e.key === "Escape" && isExpanded) {
      setIsExpanded(false);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setIsExpanded(false);
      goToNext(true);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setIsExpanded(false);
      goToPrev(true);
    }
  };

  const handleAddToCart = (product: Product) => {
    const chosenSize = selectedSizes[product.id] ?? product.sizes[0] ?? "M";
    const chosenColor =
      selectedColors[product.id] ?? product.colors[0]?.name ?? "Default";
    const chosenQty = quantities[product.id] ?? 1;

    addItem({
      productId: product.id,
      slug: product.slug,
      name: product.name,
      price: product.price,
      image: product.images[0] || product.banner_feature || "",
      size: chosenSize,
      color: chosenColor,
      quantity: chosenQty,
      maxStock: product.stock,
    });

    setAddedProductId(product.id);
    setTimeout(() => {
      setAddedProductId((curr) => (curr === product.id ? null : curr));
    }, 1600);
  };

  if (!dresses || dresses.length === 0) return null;

  const shownDress = dresses[displayedIndex] || dresses[0];
  const centerDress = dresses[activeIndex] || dresses[0];
  const activeSize =
    selectedSizes[shownDress.id] ?? shownDress.sizes[0] ?? "M";
  const activeColor =
    selectedColors[shownDress.id] ??
    shownDress.colors[0]?.name ??
    "Default";
  const centerSelectedColor = selectedColors[centerDress.id];
  const activeCenterGlowRgb = getProductGlowRgb(
    centerDress,
    centerSelectedColor
  );
  const activeQty = quantities[shownDress.id] ?? 1;
  const isActiveAdded = addedProductId === shownDress.id;
  const dragRatio = isDragging ? dragX / Math.max(spreadPx, 1) : 0;

  return (
    <section
      aria-roledescription="carousel"
      aria-label="ARVYNO 3D Dress Showcase"
      onKeyDown={handleKeyDown}
      className="relative overflow-hidden bg-[#080808] py-8 sm:py-12 lg:py-16 select-none"
    >
      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
          {/* LEFT COLUMN (4 cols): Strictly Aligned with Site Container & Cleanly Above */}
          <div className="lg:col-span-4 order-2 lg:order-1 relative z-20 min-w-0">
            <div
              className={`space-y-4 sm:space-y-5 text-left transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isContentFadingOut
                  ? "opacity-0 translate-y-3"
                  : "opacity-100 translate-y-0"
              }`}
            >
              {/* Minimal Category Tag */}
              <span className="inline-block text-[11px] font-bold uppercase tracking-[0.25em] text-[#c9a227]">
                {shownDress.category}
              </span>

              {/* Clean Product Title */}
              <h1 className="font-serif text-2xl sm:text-3xl xl:text-4xl font-bold tracking-tight text-[#f8f8f6] leading-[1.16]">
                {shownDress.name}
              </h1>

              {/* Concise Description */}
              <p className="text-xs sm:text-sm text-[#9a9a9a] leading-relaxed line-clamp-2 max-w-md">
                {shownDress.shortDescription}
              </p>

              {displayedExpanded ? (
                /* =======================================================
                   CART OPTIONS VIEW (Shown when main image is clicked)
                   ======================================================= */
                <div className="space-y-4 pt-1">
                  {/* Size Selector */}
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#888888] mr-1">
                      Size
                    </span>
                    {shownDress.sizes.map((size) => {
                      const isSelected = activeSize === size;
                      return (
                        <button
                          key={size}
                          type="button"
                          onClick={() =>
                            setSelectedSizes((prev) => ({
                              ...prev,
                              [shownDress.id]: size,
                            }))
                          }
                          className={`min-w-9 h-8 px-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c9a227] ${
                            isSelected
                              ? "bg-[#c9a227] text-black shadow-md shadow-[#c9a227]/25"
                              : "bg-[#151515] text-[#cccccc] hover:bg-[#222222]"
                          }`}
                        >
                          {size}
                        </button>
                      );
                    })}
                  </div>

                  {/* Color & Quantity */}
                  <div className="flex flex-wrap items-center gap-5">
                    {shownDress.colors.length > 0 && (
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#888888]">
                          Color
                        </span>
                        <div className="flex items-center gap-2">
                          {shownDress.colors.map((color) => {
                            const isSelected = activeColor === color.name;
                            return (
                              <button
                                key={color.name}
                                type="button"
                                title={color.name}
                                aria-label={`Select color ${color.name}`}
                                onClick={() =>
                                  setSelectedColors((prev) => ({
                                    ...prev,
                                    [shownDress.id]: color.name,
                                  }))
                                }
                                className={`w-6 h-6 rounded-full transition-all cursor-pointer touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c9a227] ${
                                  isSelected
                                    ? "ring-2 ring-[#c9a227] ring-offset-2 ring-offset-[#080808] scale-110"
                                    : "opacity-75 hover:opacity-100"
                                }`}
                                style={{ backgroundColor: color.hex }}
                              />
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Minimal Quantity Stepper */}
                    <div className="inline-flex items-center bg-[#151515] rounded-lg">
                      <button
                        type="button"
                        aria-label="Decrease quantity"
                        onClick={() =>
                          setQuantities((prev) => ({
                            ...prev,
                            [shownDress.id]: Math.max(1, activeQty - 1),
                          }))
                        }
                        className="w-8 h-8 flex items-center justify-center text-[#cccccc] hover:text-[#e5c76b] cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-7 text-center text-xs font-bold text-[#f8f8f6]">
                        {activeQty}
                      </span>
                      <button
                        type="button"
                        aria-label="Increase quantity"
                        onClick={() =>
                          setQuantities((prev) => ({
                            ...prev,
                            [shownDress.id]: Math.min(
                              shownDress.stock || 10,
                              activeQty + 1
                            ),
                          }))
                        }
                        className="w-8 h-8 flex items-center justify-center text-[#cccccc] hover:text-[#e5c76b] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Simple Action Row: Add to Cart + Close */}
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => handleAddToCart(shownDress)}
                      className={`inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full font-bold text-xs uppercase tracking-[0.16em] transition-all cursor-pointer touch-manipulation active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e5c76b] ${
                        isActiveAdded
                          ? "bg-[#22c55e] text-black"
                          : "bg-[#c9a227] hover:bg-[#e5c76b] text-black shadow-lg shadow-[#c9a227]/20"
                      }`}
                    >
                      {isActiveAdded ? (
                        <>
                          <Check className="w-4 h-4" />
                          <span>Added ({activeQty})</span>
                        </>
                      ) : (
                        <>
                          <ShoppingBag className="w-4 h-4" />
                          <span>
                            Add to Cart &bull;{" "}
                            {formatPrice(shownDress.price * activeQty)}
                          </span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsExpanded(false)}
                      className="inline-flex items-center gap-1.5 px-4 py-3 rounded-full text-[11px] font-semibold uppercase tracking-wider text-[#999999] hover:text-[#f8f8f6] transition-colors cursor-pointer"
                    >
                      <Minimize2 className="w-3.5 h-3.5" />
                      <span>Back</span>
                    </button>
                  </div>
                </div>
              ) : (
                /* =======================================================
                   SIMPLE DEFAULT ACTION BUTTON (No Price, Clean & Minimal)
                   ======================================================= */
                <div className="pt-1">
                  <Link
                    href={`/products/${shownDress.slug}`}
                    className="inline-flex items-center gap-2.5 px-6 py-3 rounded-full bg-[#c9a227] hover:bg-[#e5c76b] text-black text-xs font-extrabold uppercase tracking-[0.18em] transition-all duration-300 shadow-lg shadow-[#c9a227]/20 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e5c76b]"
                  >
                    <span>Explore Piece</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN (8 cols — Contained 3D Transparent PNG Slider Stage) */}
          <div className="lg:col-span-8 order-1 lg:order-2 flex flex-col items-center w-full min-w-0">
            {/* Unmasked Focus Container */}
            <div
              role="group"
              aria-label="3D Transparent Dress Slides"
              tabIndex={0}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishSwipe}
              onPointerCancel={finishSwipe}
              onPointerLeave={finishSwipe}
              style={{ touchAction: "pan-y" }}
              className={`relative w-full transition-[height] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#c9a227] ${
                isExpanded
                  ? "h-[380px] sm:h-[500px] lg:h-[580px]"
                  : "h-[340px] sm:h-[440px] lg:h-[500px]"
              } ${isDragging ? "cursor-grabbing" : "cursor-grab"}`}
            >
              {/* Contained & Edge-Masked 3D Perspective Viewport (Never Overlaps Left Column) */}
              <div
                style={{ perspective: "1500px" }}
                className="relative w-full h-full flex items-center justify-center overflow-hidden [mask-image:linear-gradient(to_right,transparent_0%,black_10%,black_90%,transparent_100%)]"
              >
              {/* Bottom-Only Colored Floor Shadow Under Centered Product */}
              <div
                aria-hidden="true"
                style={{
                  background: `radial-gradient(ellipse at center, rgba(${activeCenterGlowRgb}, 0.65) 0%, rgba(${activeCenterGlowRgb}, 0.22) 48%, rgba(0, 0, 0, 0) 76%)`,
                }}
                className={`absolute bottom-0 sm:bottom-1 left-1/2 -translate-x-1/2 h-8 sm:h-10 rounded-full blur-xl pointer-events-none transition-all duration-1000 ${
                  isExpanded
                    ? "w-[320px] sm:w-[460px]"
                    : "w-[220px] sm:w-[320px]"
                }`}
              />

              {/* 3D Floating Transparent Dress Track */}
              <div
                className="relative w-full h-full flex items-center justify-center"
                style={{ transformStyle: "preserve-3d" }}
              >
                {dresses.map((dress, index) => {
                  const circularOffset = getCircularOffset(
                    index,
                    activeIndex,
                    total
                  );
                  const effectiveOffset = circularOffset + dragRatio;
                  const absOffset = Math.abs(effectiveOffset);
                  const isCenter = circularOffset === 0;
                  const imgSrc = dress.banner_feature || dress.images[0];

                  const isVisible = isExpanded ? isCenter : absOffset <= 2.35;
                  const translateX = isExpanded ? 0 : effectiveOffset * spreadPx;
                  const translateZ = isExpanded
                    ? isCenter
                      ? 125
                      : -320
                    : isCenter && !isDragging
                      ? 100
                      : -absOffset * 165;
                  const rotateY = isExpanded
                    ? 0
                    : Math.max(-46, Math.min(46, -effectiveOffset * 26));
                  const scale = isExpanded
                    ? isCenter
                      ? 1
                      : 0.5
                    : Math.max(0.64, 1 - absOffset * 0.17);
                  const opacity = !isVisible
                    ? 0
                    : isExpanded
                      ? 1
                      : Math.max(0.3, 1 - absOffset * 0.34);
                  const zIndex = Math.max(1, 40 - Math.round(absOffset * 10));
                  const skipTransition =
                    isDragging || (!isExpanded && absOffset > 2.6);

                  return (
                    <div
                      key={dress.id}
                      role="group"
                      aria-roledescription="slide"
                      aria-label={`${index + 1} of ${total}: ${dress.name}`}
                      aria-hidden={!isVisible}
                      onClick={() => {
                        if (didSwipeRef.current) return;
                        if (isCenter) {
                          setIsExpanded((prev) => !prev);
                        } else if (isVisible && !isExpanded) {
                          goToIndex(index);
                        }
                      }}
                      style={{
                        transform: `translate3d(${translateX}px, 0px, ${translateZ}px) rotateY(${rotateY}deg) scale(${scale})`,
                        opacity,
                        zIndex,
                        transitionProperty: skipTransition
                          ? "none"
                          : "transform, opacity, width, height",
                        transitionDuration: skipTransition ? "0ms" : "900ms",
                        transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
                        pointerEvents: isVisible ? "auto" : "none",
                      }}
                      className={`absolute flex items-center justify-center ${
                        isExpanded && isCenter
                          ? "w-[330px] sm:w-[480px] lg:w-[640px] h-[350px] sm:h-[480px] lg:h-[560px] cursor-zoom-out"
                          : "w-[240px] sm:w-[320px] lg:w-[400px] h-[280px] sm:h-[380px] lg:h-[450px] cursor-pointer"
                      } ${
                        isCenter && !isDragging && !isExpanded
                          ? "animate-dress-float"
                          : ""
                      }`}
                    >
                      <Image
                        src={imgSrc}
                        alt={dress.name}
                        fill
                        priority={
                          index === 0 || index === 1 || index === total - 1
                        }
                        sizes={
                          isExpanded
                            ? "(max-width: 640px) 340px, 640px"
                            : "(max-width: 640px) 250px, 420px"
                        }
                        draggable={false}
                        className="object-contain pointer-events-none select-none"
                      />
                    </div>
                  );
                })}
              </div>
              </div>
            </div>

            {/* Minimal Controls & Slide Dots Below Stage */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-4">
              <div className="inline-flex items-center gap-1 bg-[#121212]/80 rounded-full p-1">
                <button
                  type="button"
                  onClick={() => {
                    setIsExpanded(false);
                    goToPrev(true);
                  }}
                  aria-label="Previous dress"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#f8f8f6] hover:bg-[#c9a227] hover:text-black active:scale-95 transition-all cursor-pointer touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c9a227]"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (isExpanded) {
                      setIsExpanded(false);
                      setIsPaused(false);
                    } else {
                      setIsPaused((p) => !p);
                    }
                  }}
                  aria-label={
                    isPaused || isExpanded
                      ? "Play 3D dress loop"
                      : "Pause 3D dress loop"
                  }
                  className="inline-flex items-center gap-1.5 px-3 h-9 rounded-full text-[10px] font-bold uppercase tracking-wider text-[#e5c76b] hover:bg-[#1e1e1e] active:scale-95 transition-all cursor-pointer touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c9a227]"
                >
                  {isPaused || isExpanded ? (
                    <>
                      <Play className="w-3 h-3 fill-current" />
                      <span>Play</span>
                    </>
                  ) : (
                    <>
                      <Pause className="w-3 h-3" />
                      <span>Pause</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsExpanded(false);
                    goToNext(true);
                  }}
                  aria-label="Next dress"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#f8f8f6] hover:bg-[#c9a227] hover:text-black active:scale-95 transition-all cursor-pointer touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c9a227]"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <nav
                aria-label="Choose a dress slide"
                className="flex items-center justify-center gap-0.5 max-w-full overflow-x-auto no-scrollbar"
              >
                {dresses.map((dress, idx) => {
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={dress.id}
                      type="button"
                      onClick={() => {
                        setIsExpanded(false);
                        goToIndex(idx);
                      }}
                      aria-label={`Show dress ${idx + 1} of ${total}: ${dress.name}`}
                      aria-current={isActive ? "true" : undefined}
                      className="group min-w-6 min-h-6 flex items-center justify-center p-1 cursor-pointer touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c9a227] rounded-full"
                    >
                      <span
                        className={`block h-1.5 rounded-full transition-all duration-300 ${
                          isActive
                            ? "w-6 bg-gradient-to-r from-[#c9a227] to-[#e5c76b]"
                            : "w-1.5 bg-[#333333] group-hover:bg-[#666666]"
                        }`}
                      />
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Screen-reader live region (only announced after user interaction) */}
            <p className="sr-only" role="status" aria-live="polite">
              {liveStatus}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
