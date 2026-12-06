"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps, type Node } from "@xyflow/react";
import { nodeAccent, nodeBorder, nodeInk, nodeTint } from "@/lib/node-ink";
import { Zap, XCircle } from "lucide-react";

type TriggerNodeData = {
  label?: string;
  executionStatus?: string;
  [key: string]: unknown;
};

type TriggerNodeType = Node<TriggerNodeData, "trigger">;

function TriggerNode({ data, selected }: NodeProps<TriggerNodeType>) {
  const execStatus = data.executionStatus;
  const iconColor = execStatus ? nodeInk(execStatus) : nodeAccent("trigger");
  const pulseClass =
    execStatus === "pending" || execStatus === "running" ? "animate-pulse" : "";
  const selectedClass = selected
    ? "ring-2 ring-signal-text ring-offset-2 ring-offset-ground"
    : "";

  return (
    <div
      className={`relative min-w-[180px] rounded-[var(--radius)] border bg-surface px-3.5 py-2.5 text-paper transition-colors ${pulseClass} ${selectedClass}`}
      style={{ borderColor: nodeBorder(execStatus, "trigger") }}
    >
      <Handle type="target" position={Position.Top} />
      <div className="flex items-center gap-2.5">
        <div
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px]"
          style={{ backgroundColor: nodeTint(execStatus, "trigger") }}
        >
          {execStatus === "failed" ? (
            <XCircle className="h-4 w-4" style={{ color: nodeInk("failed") }} />
          ) : (
            <Zap className="h-4 w-4" style={{ color: iconColor }} />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-paper">
            {data.label || "Déclencheur"}
          </p>
          <p className="font-mono text-[10px] text-faint">déclencheur</p>
        </div>
        {execStatus === "running" && (
          <span className="h-2 w-2 rounded-full bg-ochre animate-ping" />
        )}
        {execStatus === "completed" && (
          <span className="font-mono text-[12px] text-ok">✓</span>
        )}
      </div>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

export default memo(TriggerNode);
