"use client";
import { useCallback, useId, useMemo } from "react";
import { ParticlesProvider } from "@tsparticles/react";
import Particles from "@tsparticles/react";
import type { Container, Engine, ISourceOptions } from "@tsparticles/engine";
import { loadSlim } from "@tsparticles/slim";
import { cn } from "cn";
import { motion, useAnimation } from "motion/react";

type ParticlesProps = {
  id?: string;
  className?: string;
  background?: string;
  particleSize?: number;
  minSize?: number;
  maxSize?: number;
  speed?: number;
  particleColor?: string;
  particleDensity?: number;
};

const registerParticles = async (engine: Engine) => {
  await loadSlim(engine);
};

export const SparklesCore = (props: ParticlesProps) => {
  const {
    id,
    className,
    background,
    minSize,
    maxSize,
    speed,
    particleColor,
    particleDensity,
  } = props;
  const controls = useAnimation();
  const options = useMemo<ISourceOptions>(
    () => ({
      background: { color: { value: background ?? "transparent" } },
      fullScreen: { enable: false },
      detectRetina: true,
      particles: {
        color: { value: particleColor ?? "#ffffff" },
        move: { enable: true, speed: speed ?? 4 },
        number: { value: particleDensity ?? 120 },
        opacity: { value: { min: 0.1, max: 1 } },
        shape: { type: "circle" },
        size: {
          value: {
            min: minSize ?? 1,
            max: maxSize ?? 3,
          },
        },
      },
    }),
    [background, maxSize, minSize, particleColor, particleDensity, speed],
  );

  const particlesLoaded = useCallback(
    async (container?: Container) => {
      if (container) {
        await controls.start({
          opacity: 1,
          transition: { duration: 1 },
        });
      }
    },
    [controls],
  );

  const generatedId = useId();
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={controls}
      className={cn("opacity-0", className)}
    >
      <ParticlesProvider init={registerParticles}>
        <Particles
          id={id || generatedId}
          className="h-full w-full"
          particlesLoaded={particlesLoaded}
          options={options}
        />
      </ParticlesProvider>
    </motion.div>
  );
};
