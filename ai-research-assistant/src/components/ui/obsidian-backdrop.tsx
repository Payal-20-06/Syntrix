"use client";

import { motion, useReducedMotion } from "motion/react";

interface ObsidianBackdropProps {
  variant?: "landing" | "studio";
  className?: string;
}

/**
 * Animated Obsidian + Molten Amber ambient backdrop inspired by the reference design:
 * - Sculpted glowing copper/amber light ribbon
 * - Subtle architectural hairline grid with coordinate crosshairs
 * - Soft radial vignette for crisp contrast on glass cards and chat windows
 */
export function ObsidianBackdrop({
  variant = "landing",
  className = "",
}: ObsidianBackdropProps) {
  const reduceMotion = useReducedMotion() === true;

  return (
    <div
      className={`obsidian-backdrop obsidian-backdrop--${variant} ${className}`}
      aria-hidden="true"
    >
      <div className="obsidian-backdrop__grid" />

      <motion.div
        className="obsidian-backdrop__ribbon obsidian-backdrop__ribbon--primary"
        animate={
          reduceMotion
            ? undefined
            : {
                x: [0, 26, -18, 0],
                y: [0, -14, 10, 0],
                scale: [1, 1.06, 0.98, 1],
                rotate: [0, 2.5, -2, 0],
              }
        }
        transition={{
          duration: 18,
          repeat: Infinity,
          ease: "easeInOut",
        }}
      />

      <motion.div
        className="obsidian-backdrop__ribbon obsidian-backdrop__ribbon--secondary"
        animate={
          reduceMotion
            ? undefined
            : {
                x: [0, -24, 16, 0],
                y: [0, 18, -12, 0],
                scale: [1, 0.95, 1.07, 1],
              }
        }
        transition={{
          duration: 22,
          repeat: Infinity,
          ease: "easeInOut",
        }}
      />

      <motion.div
        className="obsidian-backdrop__core-glow"
        animate={
          reduceMotion
            ? undefined
            : {
                opacity: [0.55, 0.9, 0.55],
                scale: [0.96, 1.05, 0.96],
              }
        }
        transition={{
          duration: 9,
          repeat: Infinity,
          ease: "easeInOut",
        }}
      />
    </div>
  );
}
