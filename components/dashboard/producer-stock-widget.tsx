"use client";

import Link from "next/link";
import { Ticket } from "lucide-react";
import { cn } from "@/lib/utils";
import { useProducerStockSummary } from "@/hooks/use-producer-stock-summary";
import { useRef } from "react";
import useIsomorphicLayoutEffect from "@/hooks/useIsometricLayoutEffect";

const FLASH_RED = "#f87171";
const FLASH_GREEN = "#4ade80";
const TRANSLATE_Y = 45;

// Same motion the gsap timelines produced: the clone travels 45px over 2s
// and shrinks/fades out between 0.5s and 1.5s. Web Animations API keeps
// gsap (+ its plugins) out of every dashboard page bundle.
const DECREASE_FRAMES: Keyframe[] = [
  { transform: "translateY(0) scale(1)", opacity: 1, offset: 0 },
  { transform: `translateY(-${TRANSLATE_Y * 0.25}px) scale(1)`, opacity: 1, offset: 0.25 },
  { transform: `translateY(-${TRANSLATE_Y * 0.75}px) scale(0.5)`, opacity: 0, offset: 0.75 },
  { transform: `translateY(-${TRANSLATE_Y}px) scale(0.5)`, opacity: 0, offset: 1 },
];
const INCREASE_FRAMES: Keyframe[] = [
  { transform: `translateY(-${TRANSLATE_Y}px) scale(1.5)`, opacity: 1, offset: 0 },
  { transform: `translateY(-${TRANSLATE_Y * 0.75}px) scale(1.5)`, opacity: 1, offset: 0.25 },
  { transform: `translateY(-${TRANSLATE_Y * 0.25}px) scale(0.5)`, opacity: 0, offset: 0.75 },
  { transform: "translateY(0) scale(0.5)", opacity: 0, offset: 1 },
];

/** `initialAvailable` comes from the dashboard layout (server render). */
export function ProducerStockWidget({
  initialAvailable,
}: {
  initialAvailable?: number;
}) {
  const { available, isLoading } = useProducerStockSummary(initialAvailable);

  const prevAvailable = useRef<number | null>(null);
  const valueCloneRef = useRef<HTMLParagraphElement>(null);

  useIsomorphicLayoutEffect(() => {
    if (available === null) return;

    const prev = prevAvailable.current;
    prevAvailable.current = available;
    if (prev === null || prev === available) return;

    const el = valueCloneRef.current;
    if (!el || typeof el.animate !== "function") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const isDecrease = available < prev;
    el.style.color = isDecrease ? FLASH_RED : FLASH_GREEN;
    const animation = el.animate(isDecrease ? DECREASE_FRAMES : INCREASE_FRAMES, {
      duration: 2000,
      easing: "ease-out",
      fill: "forwards",
    });
    return () => animation.cancel();
  }, [available]);

  if (isLoading && available === null) {
    return (
      <div className="mx-4 rounded-lg bg-neutral-800 px-4 py-3 animate-pulse">
        <div className="h-3 w-24 rounded bg-neutral-700 mb-2" />
        <div className="h-6 w-12 rounded bg-neutral-700" />
      </div>
    );
  }

  if (available === null) return null;

  const valueColor =
    available === 0
      ? "text-red-400"
      : available <= 29
        ? "text-red-300"
        : "text-ey-turquoise-dark";

  const formatted = available.toLocaleString("es-AR");

  return (
    <Link
      href="/dashboard/ticket-stock"
      className="mx-4 rounded-lg bg-neutral-800 px-4 py-3 flex items-start gap-3 hover:bg-neutral-700 transition-colors"
    >
      <Ticket className={cn("h-5 w-5 shrink-0", valueColor)} />
      <div className="min-w-0">
        <div className="relative leading-none">
          <p className={cn("text-xl font-semibold leading-none", valueColor)}>
            {formatted}
          </p>
          <p
            ref={valueCloneRef}
            aria-hidden="true"
            className="text-xl font-semibold leading-none absolute top-0 opacity-0 pointer-events-none"
          >
            {formatted}
          </p>
        </div>
        <p className="text-xs text-neutral-400 leading-none mt-1">
          Disponibles
        </p>
      </div>
    </Link>
  );
}
