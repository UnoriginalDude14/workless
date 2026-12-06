"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps, type Node } from "@xyflow/react";
import { Zap, XCircle } from "lucide-react";

type TriggerNodeData = {
  label?: string;
  executionStatus?: string;
  [key: string]: unknown;
};

type TriggerNodeType = Node<TriggerNodeData, "trigger">;

function TriggerNode({ data, selected }: NodeProps<TriggerNodeType>) {
  const execStatus = data.executionStatus;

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
      <div className={`node3d-slab min-w-[204px] px-4 py-3 text-paper ${stateClass}`}>
        <Handle type="target" position={Position.Top} />
        <div className="flex items-start justify-between gap-2">
          <p className="font-mono text-[9.5px] uppercase tracking-[0.2em] text-signal">
            déclencheur
          </p>
          {execStatus === "failed" ? (
            <XCircle className="h-3.5 w-3.5 text-brick" />
          ) : (
            <Zap className="h-3.5 w-3.5 text-signal" />
          )}
        </div>
        <p className="mt-1.5 truncate text-[14px] font-bold tracking-tight text-paper">
          {data.label || "Déclencheur"}
        </p>
        <div className="mt-2.5 flex items-center justify-between border-t border-rule pt-2">
          <span
            className={`stamp ${
              execStatus === "failed"
                ? "text-brick"
                : execStatus === "completed"
                  ? "text-good"
                  : "text-signal"
            }`}
          >
            {execStatus === "failed"
              ? "échoué"
              : execStatus === "completed"
                ? "terminé"
                : "entrée"}
          </span>
        </div>
        <Handle type="source" position={Position.Bottom} />
      </div>
    </div>
  );
}

export default memo(TriggerNode);
