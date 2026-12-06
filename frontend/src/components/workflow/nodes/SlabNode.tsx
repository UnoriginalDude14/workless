"use client";

import type { ReactNode } from "react";
import { Handle, Position } from "@xyflow/react";
import { XCircle, type LucideIcon } from "lucide-react";

/**
 * Shared 3D extruded obsidian-gold slab for every node on the builder canvas.
 * Automatically honors the canvas `[data-canvas-mode="flat"]` toggle.
 */
export function SlabNode({
  typeLabel,
  label,
  subtitle,
  icon: Icon,
  selected,
  execStatus,
  accentClass = "text-signal",
  showTargetHandle = true,
  footer,
}: {
  typeLabel: string;
  label: string;
  subtitle?: string | null;
  icon: LucideIcon;
  selected?: boolean;
  execStatus?: string;
  accentClass?: string;
  showTargetHandle?: boolean;
  footer?: ReactNode;
}) {
  const stateClass = [
    selected ? "is-selected" : "",
    execStatus === "failed" ? "is-failed" : "",
    execStatus === "completed" ? "is-completed" : "",
    execStatus === "running" || execStatus === "pending" ? "animate-pulse" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="node3d-wrap">
      <div className={`node3d-slab min-w-[208px] max-w-[248px] px-4 py-3 text-paper ${stateClass}`}>
        {showTargetHandle && <Handle type="target" position={Position.Top} />}

        <div className="flex items-start justify-between gap-2">
          <p className={`truncate font-mono text-[9.5px] uppercase tracking-[0.2em] ${accentClass}`}>
            {typeLabel}
          </p>
          {execStatus === "failed" ? (
            <XCircle className="h-3.5 w-3.5 shrink-0 text-brick" />
          ) : (
            <Icon className={`h-3.5 w-3.5 shrink-0 ${accentClass}`} />
          )}
        </div>

        <p className="mt-1.5 truncate text-[14px] font-bold tracking-tight text-paper">
          {label}
        </p>

        {subtitle && (
          <p className="mt-0.5 truncate font-mono text-[10.5px] text-muted">
            {subtitle}
          </p>
        )}

        <div className="mt-2.5 flex items-center justify-between border-t border-rule pt-2">
          {footer ?? (
            <span
              className={`stamp ${
                execStatus === "failed"
                  ? "text-brick"
                  : execStatus === "completed"
                    ? "text-good"
                    : execStatus === "running"
                      ? "text-signal"
                      : "text-faint"
              }`}
            >
              {execStatus === "failed"
                ? "échoué"
                : execStatus === "completed"
                  ? "terminé"
                  : execStatus === "running"
                    ? "en cours"
                    : "prêt"}
            </span>
          )}
        </div>

        <Handle type="source" position={Position.Bottom} />
      </div>
    </div>
  );
}
