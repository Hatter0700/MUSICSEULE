"use client";

import { useEffect, useRef } from "react";
import { modes, tunings, type Tuning } from "@/utils/discovery";

export function DiscoveryWave({ tuning }: { tuning: Tuning }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({ x: 0.5, y: 0.5 });
  const modeIndex = modes.indexOf(tuning);
  const mode = tunings[tuning];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const context = canvas.getContext("2d");
    if (!context) {
      return;
    }

    let animationFrame = 0;
    let visible = true;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0;
    let height = 0;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(Math.floor(width * pixelRatio), 1);
      canvas.height = Math.max(Math.floor(height * pixelRatio), 1);
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    };

    const render = (time: number) => {
      context.clearRect(0, 0, width, height);
      context.fillStyle = "#101314";
      context.fillRect(0, 0, width, height);

      const gradient = context.createRadialGradient(
        width * (0.18 + pointerRef.current.x * 0.18),
        height * (0.22 + pointerRef.current.y * 0.1),
        0,
        width * 0.45,
        height * 0.25,
        width * 0.78
      );
      gradient.addColorStop(0, `${mode.color}33`);
      gradient.addColorStop(0.48, "rgba(145, 214, 193, 0.08)");
      gradient.addColorStop(1, "rgba(6, 9, 11, 0)");
      context.fillStyle = gradient;
      context.fillRect(0, 0, width, height);

      const lineCount = 34 + modeIndex * 8;
      const amplitude = 18 + modeIndex * 7;
      const frequency = 0.013 + modeIndex * 0.004;

      for (let index = 0; index < lineCount; index += 1) {
        const progress = index / Math.max(lineCount - 1, 1);
        const yBase = height * (0.18 + progress * 0.68);
        const hueShift = Math.sin(time * 0.001 + index * 0.7) * 0.5 + 0.5;

        context.beginPath();
        for (let x = 0; x <= width; x += 12) {
          const pointerPull = (pointerRef.current.x - 0.5) * 28 * Math.sin(progress * Math.PI);
          const wave =
            Math.sin(x * frequency + time * 0.0018 + index * 0.42) * amplitude * (0.18 + progress * 0.82) +
            Math.cos(x * frequency * 1.8 - time * 0.0012 + index) * 5;
          const y = yBase + wave + pointerPull;

          if (x === 0) {
            context.moveTo(x, y);
          } else {
            context.lineTo(x, y);
          }
        }

        context.strokeStyle =
          index % 5 === 0
            ? mode.color
            : `rgba(${80 + hueShift * 120}, ${210 + hueShift * 30}, ${230 + hueShift * 25}, ${0.11 + progress * 0.16})`;
        context.lineWidth = index % 5 === 0 ? 1.4 : 0.8;
        context.stroke();
      }

      context.fillStyle = "rgba(255, 255, 255, 0.08)";
      for (let index = 0; index < 44; index += 1) {
        const x = (Math.sin(index * 19.17 + time * 0.0004) * 0.5 + 0.5) * width;
        const y = (Math.cos(index * 11.31 + time * 0.0006) * 0.5 + 0.5) * height;
        const radius = index % 7 === 0 ? 2.1 : 1.2;
        context.beginPath();
        context.arc(x, y, radius, 0, Math.PI * 2);
        context.fill();
      }

      if (visible && !motion.matches && !document.hidden) animationFrame = requestAnimationFrame(render);
    };

    const redraw = () => {
      cancelAnimationFrame(animationFrame);
      resize();
      render(performance.now());
    };
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      redraw();
    });
    if (observer) observer.observe(canvas);
    else redraw();
    document.addEventListener("visibilitychange", redraw);
    motion.addEventListener("change", redraw);
    window.addEventListener("resize", redraw);

    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", redraw);
      motion.removeEventListener("change", redraw);
      window.removeEventListener("resize", redraw);
      cancelAnimationFrame(animationFrame);
    };
  }, [mode.color, modeIndex]);

  return (
    <canvas aria-hidden="true" ref={canvasRef} onPointerMove={event => {
      const rect = event.currentTarget.getBoundingClientRect();
      pointerRef.current = {
        x: (event.clientX - rect.left) / rect.width,
        y: (event.clientY - rect.top) / rect.height,
      };
    }} />
  );
}
