"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps, type Node } from "@xyflow/react";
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
  const cfg = data.config;
  const expr =
    cfg?.field && cfg?.operator
      ? `${cfg.field} ${cfg.operator} ${cfg.value ?? ""}`.trim()
      : null;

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
      <div className={`node3d-slab min-w-[212px] px-4 py-3 text-paper ${stateClass}`}>
        <Handle type="target" position={Position.Top} />
        <div className="flex items-start justify-between gap-2">
          <p className="font-mono text-[9.5px] uppercase tracking-[0.2em] text-ochre">
            condition
          </p>
          {execStatus === "failed" ? (
            <XCircle className="h-3.5 w-3.5 text-brick" />
          ) : (
            <GitBranch className="h-3.5 w-3.5 text-signal" />
          )}
        </div>
        <p className="mt-1.5 truncate text-[14px] font-bold tracking-tight text-paper">
          {data.label || "Condition"}
        </p>
        {expr && (
          <p className="mt-1 truncate font-mono text-[10.5px] text-signal">
            {expr}
          </p>
        )}
        <div className="mt-2.5 flex justify-between border-t border-rule pt-2 font-mono text-[10px] uppercase tracking-wider">
          <span className="text-good">oui</span>
          <span className="text-brick">non</span>
        </div>
        <Handle
          type="source"
          position={Position.Bottom}
          id="yes"
          className="!left-[30%] !border-good !bg-good"
        />
        <Handle
          type="source"
          position={Position.Bottom}
          id="error"
          className="!left-[70%] !border-brick !bg-brick"
        />
      </div>
    </div>
  );
}

export default memo(ConditionNode);
