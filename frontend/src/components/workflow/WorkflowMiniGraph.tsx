"use client";

/**
 * Deterministic minimalist SVG topology thumbnail for a workflow tile.
 * Draws orthogonal dark-obsidian wires and neon-gold node rings so every tile
 * reads like a real automation blueprint instead of a flat text rectangle.
 */
export function WorkflowMiniGraph({
  seed,
  failed = false,
}: {
  seed: number;
  failed?: boolean;
}) {
  // Choose one of four clean orthogonal topologies from the workflow id
  const variant = Math.abs(seed) % 4;
  const strokeAccent = failed ? "#ff2740" : "#ffd400";

  if (variant === 0) {
    return (
      <svg
        viewBox="0 0 240 44"
        className="my-3 h-[42px] w-full overflow-visible"
        aria-hidden
      >
        <path
          d="M 22 14 H 106 Q 116 14 116 24 V 24 Q 116 32 126 32 H 214"
          fill="none"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.4"
        />
        <circle cx="22" cy="14" r="4.5" fill="#0a0a0d" stroke="#ffd400" strokeWidth="1.5" />
        <circle cx="126" cy="32" r="4.5" fill="#0a0a0d" stroke="#ffd400" strokeWidth="1.5" />
        <circle cx="214" cy="32" r="4.5" fill="#0a0a0d" stroke={strokeAccent} strokeWidth="1.5" />
      </svg>
    );
  }

  if (variant === 1) {
    return (
      <svg
        viewBox="0 0 240 44"
        className="my-3 h-[42px] w-full overflow-visible"
        aria-hidden
      >
        <path
          d="M 22 10 H 92 Q 102 10 102 20 V 22 Q 102 30 112 30 H 214"
          fill="none"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.4"
        />
        <circle cx="22" cy="10" r="4.5" fill="#0a0a0d" stroke="#ffd400" strokeWidth="1.5" />
        <circle cx="112" cy="30" r="4.5" fill="#0a0a0d" stroke="#ffd400" strokeWidth="1.5" />
        <circle cx="214" cy="30" r="4.5" fill="#0a0a0d" stroke={strokeAccent} strokeWidth="1.5" />
      </svg>
    );
  }

  if (variant === 2) {
    return (
      <svg
        viewBox="0 0 240 44"
        className="my-3 h-[42px] w-full overflow-visible"
        aria-hidden
      >
        <path
          d="M 22 32 H 76 Q 86 32 86 22 V 20 Q 86 10 96 10 H 214"
          fill="none"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.4"
        />
        <circle cx="22" cy="32" r="4.5" fill="#0a0a0d" stroke="#ffd400" strokeWidth="1.5" />
        <circle cx="96" cy="10" r="4.5" fill="#0a0a0d" stroke="#ffd400" strokeWidth="1.5" />
        <circle cx="214" cy="10" r="4.5" fill="#0a0a0d" stroke={strokeAccent} strokeWidth="1.5" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 240 44"
      className="my-3 h-[42px] w-full overflow-visible"
      aria-hidden
    >
      <path
        d="M 22 22 H 84 Q 94 22 94 13 H 146 Q 156 13 156 29 H 214"
        fill="none"
        stroke="rgba(255,255,255,0.28)"
        strokeWidth="1.4"
      />
      <circle cx="22" cy="22" r="4.5" fill="#0a0a0d" stroke="#ffd400" strokeWidth="1.5" />
      <circle cx="120" cy="13" r="4.5" fill="#0a0a0d" stroke="#ffd400" strokeWidth="1.5" />
      <circle cx="164" cy="29" r="4.5" fill="#0a0a0d" stroke="#ffd400" strokeWidth="1.5" />
      <circle cx="214" cy="29" r="4.5" fill="#0a0a0d" stroke={strokeAccent} strokeWidth="1.5" />
    </svg>
  );
}
