"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps, type Node } from "@xyflow/react";
import { nodeAccent, nodeBorder, nodeInk, nodeTint } from "@/lib/node-ink";
import { GitBranch, XCircle } from "lucide-react";

type ConditionNodeData = {
  label?: string;
  executionStatus?: string;
  config?: {
    field?: string;
    operator?: string;
    value?: string;
  };
  [key: string]: unknown;
};

type ConditionNodeType = Node<ConditionNodeData, "condition">;

function ConditionNode({ data, selected }: NodeProps<ConditionNodeType>) {
  const execStatus = data.executionStatus;
  const iconColor = execStatus ? nodeInk(execStatus) : nodeAccent("condition");
  const pulseClass =
    execStatus === "pending" || execStatus === "running" ? "animate-pulse" : "";
  const selectedClass = selected
    ? "ring-2 ring-signal-text ring-offset-2 ring-offset-ground"
    : "";

  const cfg = data.config;
  const expr =
    cfg?.field && cfg?.operator
      ? `${cfg.field} ${cfg.operator} ${cfg.value ?? ""}`.trim()
      : null;

  return (
    <div
      className={`relative min-w-[196px] rounded-[var(--radius)] border bg-surface px-3.5 py-2.5 text-paper transition-colors ${pulseClass} ${selectedClass}`}
      style={{ borderColor: nodeBorder(execStatus, "condition") }}
    >
      <Handle type="target" position={Position.Top} />
      <div className="flex items-center gap-2.5">
        <div
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px]"
          style={{ backgroundColor: nodeTint(execStatus, "condition") }}
        >
          {execStatus === "failed" ? (
            <XCircle className="h-4 w-4" style={{ color: nodeInk("failed") }} />
          ) : (
            <GitBranch className="h-4 w-4" style={{ color: iconColor }} />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-paper">
            {data.label || "Condition"}
          </p>
          {expr && (
            <p className="truncate font-mono text-[10px] text-muted">{expr}</p>
          )}
        </div>
        {execStatus === "running" && (
          <span className="h-2 w-2 rounded-full bg-ochre animate-ping" />
        )}
        {execStatus === "completed" && (
          <span className="font-mono text-[12px] text-ok">✓</span>
        )}
      </div>
      <div className="mt-2 flex justify-between border-t border-rule pt-1.5 font-mono text-[10px]">
        <span className="text-good">oui</span>
        <span className="text-brick">non</span>
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        id="yes"
        className="!left-[30%] !bg-good"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="error"
        className="!left-[70%] !bg-brick"
      />
    </div>
  );
}

export default memo(ConditionNode);
