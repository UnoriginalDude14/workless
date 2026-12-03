"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps, type Node } from "@xyflow/react";
import { UserCheck, XCircle } from "lucide-react";

type ApprovalNodeData = {
  label?: string;
  executionStatus?: string;
  [key: string]: unknown;
};

type ApprovalNodeType = Node<ApprovalNodeData, "approval">;

function ApprovalNode({ data, selected }: NodeProps<ApprovalNodeType>) {
  const execStatus = data.executionStatus;

  const getBorderColor = () => {
    if (execStatus === "pending") return "#eab308";
    if (execStatus === "running") return "#3b82f6";
    if (execStatus === "paused") return "#f59e0b";
    if (execStatus === "completed") return "#22c55e";
    if (execStatus === "failed") return "#ef4444";
    return "#ec4899";
  };

  const getPulseClass = () => {
    if (execStatus === "pending") return "animate-pulse";
    if (execStatus === "running") return "animate-pulse";
    if (execStatus === "paused") return "animate-pulse";
    return "";
  };

  const getSelectedShadow = () => {
    if (selected) {
      const color = getBorderColor();
      return `shadow-[0_0_0_2px_${color}]`;
    }
    return "";
  };

  return (
    <div
      className={`relative px-5 py-3 rounded-none bg-raised text-paper border-2 transition-shadow ${getPulseClass()} ${getSelectedShadow()}`}
      style={{ borderColor: getBorderColor() }}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!bg-rule-strong !border-rule-strong !w-3 !h-3"
      />
      <div className="flex items-center gap-2">
        <div
          className="flex items-center justify-center w-7 h-7 rounded-none"
          style={{ backgroundColor: execStatus === "failed" ? "rgba(239,68,68,0.2)" : "rgba(236,72,153,0.2)" }}
        >
          {execStatus === "failed" ? (
            <XCircle className="h-4 w-4" style={{ color: "#ef4444" }} />
          ) : (
            <UserCheck className="h-4 w-4" style={{ color: getBorderColor() }} />
          )}
        </div>
        <span className="text-sm font-medium text-paper">
          {data.label || "Approval"}
        </span>
        {execStatus === "running" && (
          <span className="w-2 h-2 rounded-none bg-blue-500 animate-ping" />
        )}
        {execStatus === "completed" && (
          <span className="text-green-500 text-xs">✓</span>
        )}
        {execStatus === "paused" && (
          <span className="text-ochre text-xs">⏸</span>
        )}
        {/* HITL badge */}
        <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 bg-ochre/12 text-ochre border border-ochre/40">
          HITL
        </span>
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!bg-rule-strong !border-rule-strong !w-3 !h-3"
      />
    </div>
  );
}

export default memo(ApprovalNode);
