"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps, type Node } from "@xyflow/react";
import { Sparkles } from "lucide-react";
import { nodeBorder, nodeInk } from "@/lib/node-ink";

type AiNodeData = {
  label?: string;
  provider?: string;
  model?: string;
  executionStatus?: "pending" | "running" | "completed" | "failed" | "paused";
};

function AiNode({ data }: NodeProps<Node<AiNodeData, "ai">>) {
  const status = data.executionStatus;
  const provider = data.provider || "openai";
  const model = data.model || "gpt-4o-mini";

  const statusConfig = {
    pending: { dot: "bg-ochre", pulse: "animate-pulse" },
    running: { dot: "bg-current", pulse: "animate-pulse" },
    completed: { dot: "bg-current", pulse: "" },
    failed: { dot: "bg-current", pulse: "" },
    paused: { dot: "bg-ochre", pulse: "" },
  };

  const sc = status ? statusConfig[status] : statusConfig.pending;

  return (
    <div
      className="relative rounded-none border-2 bg-raised px-4 py-3 transition-colors duration-200"
      style={{ borderColor: nodeBorder(status, "ai") }}
    >
      {/* Status dot */}
      <div
        className={`absolute -top-1 -right-1 h-3 w-3 rounded-none ring-2 ring-ground ${sc.dot} ${sc.pulse}`}
      />

      {/* Target handle (receives input) */}
      <Handle
        type="target"
        position={Position.Left}
        className="!h-3 !w-3 !border-2 !border-rule-strong !bg-current"
      />

      <div className="flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-none bg-current/20">
          <Sparkles className="h-4 w-4 text-ok" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-paper">
              {data.label || "AI"}
            </span>
            <span className="rounded bg-current/10 px-1.5 py-0.5 text-[11px] font-medium text-ok">
              AI
            </span>
          </div>
          <div className="text-[11px] text-faint">
            {provider} · {model}
          </div>
        </div>
      </div>

      {/* Source handle (output) */}
      <Handle
        type="source"
        position={Position.Right}
        className="!h-3 !w-3 !border-2 !border-rule-strong !bg-current"
      />
    </div>
  );
}

export default memo(AiNode);
