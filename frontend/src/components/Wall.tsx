"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/**
 * The wall: a tight masonry of small obsidian cubes with a solid gold bed
 * behind them. The cubes do not shrink — they *move*. Hovering a spot pushes
 * them apart, the joints open, and the gold spills through.
 *
 * Painted on a 2D canvas rather than WebGL on purpose: a background that
 * fails to paint on some GPU is worse than a background that always paints.
 * The maths are those of a fragment shader, so the port is a translation.
 *
 * It is hidden on the builder, which owns its own canvas.
 */
export function Wall() {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const pathname = usePathname();
  const onBuilder = /^\/dashboard\/workflows\/[^/]+$/.test(pathname ?? "");

  useEffect(() => {
    if (onBuilder) return;
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const CELL = 19; // serré : une maçonnerie, pas une grille
    const GAP = 3;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let dpr = 1;

    const mouse = { x: -999, y: -999 };
    const target = { x: -999, y: -999 };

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

    const draw = (time: number) => {
      // the wall is black; the gold exists only around the pointer
      ctx.fillStyle = "#050506";
      ctx.fillRect(0, 0, width, height);

      const R = 22; // ten times tighter: the gold only surrounds the pointer
      const pool = ctx.createRadialGradient(
        mouse.x,
        mouse.y,
        0,
        mouse.x,
        mouse.y,
        R
      );
      pool.addColorStop(0, "#ffe14d");
      pool.addColorStop(0.5, "#ffd400");
      pool.addColorStop(0.82, "rgba(255, 208, 0, 0.55)");
      pool.addColorStop(1, "rgba(255, 200, 0, 0)");
      ctx.fillStyle = pool;
      ctx.beginPath();
      ctx.arc(mouse.x, mouse.y, R, 0, Math.PI * 2);
      ctx.fill();

      const cols = Math.ceil(width / CELL) + 2;
      const rows = Math.ceil(height / CELL) + 2;
      const size = CELL - GAP;

      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const bx = x * CELL + GAP / 2;
          const by = y * CELL + GAP / 2;
          const cx = bx + size / 2;
          const cy = by + size / 2;

          const dx = cx - mouse.x;
          const dy = cy - mouse.y;
          const dist = Math.hypot(dx, dy);

          // les cubes s'écartent, ils ne rétrécissent pas
          const push = Math.max(0, 1 - dist / R) ** 1.4 * 6;
          const ox = (dx / (dist || 1)) * push;
          const oy = (dy / (dist || 1)) * push;

          const seed = ((x * 73 + y * 131) % 97) / 97;
          const wobble =
            reduced ? 0 : Math.sin(time * 1.1 + seed * 6.28) * (push / 6) * 1.2;

          ctx.fillStyle = "#07070a";
          ctx.fillRect(bx + ox + wobble, by + oy + wobble, size, size);
        }
      }
    };

    let raf = 0;
    const loop = (now: number) => {
      mouse.x += (target.x - mouse.x) * 0.14;
      mouse.y += (target.y - mouse.y) * 0.14;
      draw(now / 1000);
      raf = requestAnimationFrame(loop);
    };

    const onMove = (event: PointerEvent) => {
      target.x = event.clientX;
      target.y = event.clientY;
    };

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });

    if (reduced) {
      draw(0);
    } else {
      raf = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
    };
  }, [onBuilder]);

  if (onBuilder) return null;

  return (
    <canvas
      ref={ref}
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10"
    />
  );
}
