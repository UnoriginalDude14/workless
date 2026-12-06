"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/**
 * The obsidian masonry wall: a sculptural grid of dark beveled blocks over a
 * molten gold bed. Subtle ambient gold breathes behind the joints, and the
 * cursor physically parts and recesses nearby blocks so neon gold spills
 * through. Route changes and clicks emit a restrained golden shockwave.
 */
export function Wall() {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const pathname = usePathname();
  const onBuilder = /^\/dashboard\/workflows\/[^/]+$/.test(pathname ?? "");
  const waveRef = useRef<{ x: number; y: number; start: number } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    waveRef.current = {
      x: window.innerWidth * 0.28,
      y: window.innerHeight * 0.24,
      start: performance.now(),
    };
  }, [pathname]);

  useEffect(() => {
    if (onBuilder) return;
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const CELL = 24;
    const GAP = 4;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let dpr = 1;

    const mouse = { x: window.innerWidth * 0.45, y: window.innerHeight * 0.42 };
    const target = { x: mouse.x, y: mouse.y };

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = (nowMs: number) => {
      const t = nowMs / 1000;

      // Void obsidian base
      ctx.fillStyle = "#050506";
      ctx.fillRect(0, 0, width, height);

      // Slow ambient breathing gold bed in the center-field so the masonry
      // always has subtle architectural depth even when the pointer is still.
      const ax = width * (0.48 + Math.sin(t * 0.18) * 0.08);
      const ay = height * (0.46 + Math.cos(t * 0.14) * 0.07);
      const ambientR = Math.max(width, height) * 0.42;
      const ambient = ctx.createRadialGradient(ax, ay, 0, ax, ay, ambientR);
      ambient.addColorStop(0, "rgba(255, 212, 0, 0.20)");
      ambient.addColorStop(0.45, "rgba(255, 196, 0, 0.08)");
      ambient.addColorStop(1, "rgba(255, 180, 0, 0)");
      ctx.fillStyle = ambient;
      ctx.fillRect(0, 0, width, height);

      // Pointer gold illumination pool beneath the blocks
      const R = 190;
      const pool = ctx.createRadialGradient(
        mouse.x,
        mouse.y,
        0,
        mouse.x,
        mouse.y,
        R
      );
      pool.addColorStop(0, "rgba(255, 240, 122, 0.92)");
      pool.addColorStop(0.28, "rgba(255, 212, 0, 0.65)");
      pool.addColorStop(0.62, "rgba(255, 200, 0, 0.18)");
      pool.addColorStop(1, "rgba(255, 190, 0, 0)");
      ctx.fillStyle = pool;
      ctx.beginPath();
      ctx.arc(mouse.x, mouse.y, R, 0, Math.PI * 2);
      ctx.fill();

      // Active shockwave ring (on route change or click)
      let waveRadius = -1;
      let waveStrength = 0;
      let wx = 0;
      let wy = 0;
      const wave = waveRef.current;
      if (wave && !reduced) {
        const age = (nowMs - wave.start) / 1000;
        if (age < 1.15) {
          waveRadius = age * 820;
          waveStrength = (1 - age / 1.15) ** 1.6;
          wx = wave.x;
          wy = wave.y;

          const ring = ctx.createRadialGradient(
            wx,
            wy,
            Math.max(0, waveRadius - 55),
            wx,
            wy,
            waveRadius + 55
          );
          ring.addColorStop(0, "rgba(255, 212, 0, 0)");
          ring.addColorStop(0.5, `rgba(255, 212, 0, ${(0.34 * waveStrength).toFixed(3)})`);
          ring.addColorStop(1, "rgba(255, 212, 0, 0)");
          ctx.fillStyle = ring;
          ctx.fillRect(0, 0, width, height);
        } else {
          waveRef.current = null;
        }
      }

      const cols = Math.ceil(width / CELL) + 1;
      const rows = Math.ceil(height / CELL) + 1;
      const baseSize = CELL - GAP;

      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const bx = x * CELL + GAP * 0.5;
          const by = y * CELL + GAP * 0.5;
          const cx = bx + baseSize * 0.5;
          const cy = by + baseSize * 0.5;

          const dx = cx - mouse.x;
          const dy = cy - mouse.y;
          const dist = Math.hypot(dx, dy);

          let proximity = Math.max(0, 1 - dist / R);
          proximity = proximity * proximity;

          // Subtle shockwave impulse
          let waveBump = 0;
          if (waveRadius > 0) {
            const wd = Math.hypot(cx - wx, cy - wy);
            const band = Math.max(0, 1 - Math.abs(wd - waveRadius) / 68);
            waveBump = band * waveStrength;
          }

          const push = proximity * 5.2 + waveBump * 2.5;
          const ox = (dx / (dist || 1)) * push;
          const oy = (dy / (dist || 1)) * push;

          const seed = ((x * 73 + y * 131) % 97) / 97;
          const wobble = reduced
            ? 0
            : Math.sin(t * 1.1 + seed * 6.28) * (proximity * 0.9);

          const shrink = proximity * 3.0 + waveBump * 1.6;
          const sz = Math.max(10, baseSize - shrink);
          const rx = bx + ox + wobble + (baseSize - sz) * 0.5;
          const ry = by + oy + wobble + (baseSize - sz) * 0.5;

          ctx.fillStyle = "#07070a";
          ctx.fillRect(rx, ry, sz, sz);

          // Crisp architectural micro-bevel border on each obsidian cube
          const rimAlpha = 0.032 + proximity * 0.24 + waveBump * 0.16;
          ctx.strokeStyle =
            proximity > 0.08 || waveBump > 0.08
              ? `rgba(255, 212, 0, ${rimAlpha.toFixed(3)})`
              : "rgba(255, 255, 255, 0.032)";
          ctx.lineWidth = 1;
          ctx.strokeRect(rx + 0.5, ry + 0.5, sz - 1, sz - 1);
        }
      }
    };

    let raf = 0;
    const loop = (now: number) => {
      mouse.x += (target.x - mouse.x) * 0.12;
      mouse.y += (target.y - mouse.y) * 0.12;
      draw(now);
      raf = requestAnimationFrame(loop);
    };

    const onMove = (event: PointerEvent) => {
      target.x = event.clientX;
      target.y = event.clientY;
    };

    const onClick = (event: MouseEvent) => {
      if (reduced) return;
      waveRef.current = {
        x: event.clientX,
        y: event.clientY,
        start: performance.now(),
      };
    };

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onClick, { passive: true });

    if (reduced) {
      draw(0);
    } else {
      raf = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onClick);
    };
  }, [onBuilder]);

  if (onBuilder) return null;

  return (
    <canvas
      ref={ref}
      aria-hidden
      className="pointer-events-none fixed inset-0 z-0"
    />
  );
}
