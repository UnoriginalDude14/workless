"use client";

import { memo, useState, useCallback } from "react";
import { useWorkflowStore } from "@/store/workflowStore";
import {
  BaseEdge,
  getBezierPath,
  type EdgeProps,
  type Edge,
} from "@xyflow/react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";

export type DataFlowEdgeData = {
  edgeType?: "success" | "error" | "condition";
  sourceLabel?: string;
  targetLabel?: string;
  lastOutput?: Record<string, unknown>;
  status?: "pending" | "success" | "error" | "running";
};

type DataFlowEdgeType = Edge<DataFlowEdgeData, "dataflow">;
type Props = EdgeProps<DataFlowEdgeType>;

function DataFlowEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style,
  data,
  source,
  target,
  selected,
}: Props) {
  const [tooltipVisible, setTooltipVisible] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);

  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const status = data?.status || "pending";
  const isErrorEdge = data?.edgeType === "error" || status === "error";
  const strokeColor = isErrorEdge
    ? "#ff2740"
    : status === "success"
      ? "#3ddc84"
      : "#ffd400";

  const sourceLabel = data?.sourceLabel || source;
  const targetLabel = data?.targetLabel || target;

  const handleMouseEnter = useCallback(() => setTooltipVisible(true), []);
  const handleMouseLeave = useCallback(() => {
    if (!contextOpen) setTooltipVisible(false);
  }, [contextOpen]);

  const handleContextMenu = useCallback((event: React.MouseEvent) => {
    event.preventDefault();
    setContextOpen(true);
  }, []);

  const handleDelete = useCallback(() => {
    document.dispatchEvent(
      new CustomEvent("workflow:delete-edge", { detail: { edgeId: id } })
    );
    setContextOpen(false);
    setTooltipVisible(false);
  }, [id]);

  const retypeEdge = useWorkflowStore((state) => state.retypeEdge);

  const handleRetype = useCallback(
    (edgeType: string) => {
      retypeEdge(id, edgeType);
      setContextOpen(false);
      setTooltipVisible(false);
    },
    [id, retypeEdge]
  );

  const handleViewData = useCallback(() => {
    document.dispatchEvent(
      new CustomEvent("workflow:view-edge-data", {
        detail: { edgeId: id, data: data },
      })
    );
    setContextOpen(false);
    setTooltipVisible(false);
  }, [id, data]);

  return (
    <>
      <path
        d={edgePath}
        fill="none"
        stroke="transparent"
        strokeWidth={20}
        className="react-flow__edge-interaction"
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onClick={() => setContextOpen(true)}
        onContextMenu={handleContextMenu}
      />

      <BaseEdge
        path={edgePath}
        style={{
          stroke: strokeColor,
          strokeWidth: selected ? 2.4 : 1.9,
          strokeDasharray: isErrorEdge ? "5 4" : undefined,
          opacity: isErrorEdge || selected ? 0.95 : 0.7,
          filter: isErrorEdge
            ? "drop-shadow(0 0 6px rgba(255,39,64,0.75))"
            : selected
              ? "drop-shadow(0 0 8px rgba(255,212,0,0.65))"
              : undefined,
          ...style,
        }}
      />

      {/* Luminous energy pulse travelling along the conduit */}
      <circle r="2.6" fill={strokeColor}>
        <animateMotion dur="2.1s" repeatCount="indefinite" path={edgePath} />
      </circle>

      {tooltipVisible && (
        <foreignObject
          x={labelX - 105}
          y={labelY - 78}
          width={210}
          height={72}
          className="overflow-visible"
          style={{ pointerEvents: "none" }}
        >
          <div className="panel px-3 py-2 text-[11px]">
            <div className="mb-1 truncate font-semibold text-paper">
              {sourceLabel} → {targetLabel}
            </div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-muted">
              {isErrorEdge
                ? "branche erreur"
                : status === "success"
                  ? "succès"
                  : status === "running"
                    ? "en cours"
                    : "flux"}
            </div>
          </div>
        </foreignObject>
      )}

      <DropdownMenu open={contextOpen} onOpenChange={setContextOpen}>
        <DropdownMenuTrigger asChild>
          <g
            role="button"
            aria-label="Options de la connexion"
            style={{ cursor: "pointer", pointerEvents: "all" }}
            onClick={() => setContextOpen(true)}
            onContextMenu={handleContextMenu}
          >
            <rect
              x={labelX - 36}
              y={labelY - 12}
              width={72}
              height={24}
              fill="transparent"
            />
            <circle
              cx={labelX}
              cy={labelY}
              r={10}
              fill="#0d0d11"
              stroke={selected || contextOpen ? strokeColor : "rgba(255,255,255,0.28)"}
              strokeWidth={1.5}
              className={selected || contextOpen ? "opacity-100" : "opacity-55"}
            />
            {[-3.5, 0, 3.5].map((dx) => (
              <circle key={dx} cx={labelX + dx} cy={labelY} r={1.2} fill={strokeColor} />
            ))}
          </g>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          side="top"
          sideOffset={4}
          className="min-w-[165px] border-rule-strong bg-raised text-paper"
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          <DropdownMenuItem
            className="cursor-pointer text-brick focus:bg-brick/15"
            onClick={handleDelete}
          >
            Supprimer la connexion
          </DropdownMenuItem>
          <DropdownMenuSeparator className="bg-rule" />
          {(
            [
              ["success", "Succès"],
              ["error", "Erreur"],
              ["condition", "Condition"],
            ] as const
          ).map(([value, label]) => (
            <DropdownMenuItem
              key={value}
              className="cursor-pointer text-paper focus:bg-surface"
              onClick={() => handleRetype(value)}
            >
              <span className="w-3 text-signal">
                {data?.edgeType === value ? "✓" : ""}
              </span>
              {label}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator className="bg-rule" />
          <DropdownMenuItem
            className="cursor-pointer text-paper focus:bg-surface"
            onClick={handleViewData}
          >
            Voir les données
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

export default memo(DataFlowEdge);
