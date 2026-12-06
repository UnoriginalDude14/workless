"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps, type Node } from "@xyflow/react";
import { nodeAccent, nodeBorder, nodeInk, nodeTint } from "@/lib/node-ink";
import {
  Bot,
  Code,
  Database,
  Layers,
  MessageSquare,
  Play,
  RotateCcw,
  Upload,
  XCircle,
  type LucideIcon,
} from "lucide-react";

const STEP_GLYPHS: Record<string, LucideIcon> = {
  loop: RotateCcw,
  slack_message: MessageSquare,
  discord_message: MessageSquare,
  telegram_message: MessageSquare,
  database_query: Database,
  sub_workflow: Layers,
  file_upload: Upload,
  agent: Bot,
  action: Code,
  transform: Code,
};

type ActionNodeData = {
  label?: string;
  executionStatus?: string;
  [key: string]: unknown;
};

type ActionNodeType = Node<ActionNodeData, "action">;

function ActionNode({ data, selected }: NodeProps<ActionNodeType>) {
  const execStatus = data.executionStatus;
  const stepType = typeof data.stepType === "string" ? data.stepType : "action";
  const Glyph = STEP_GLYPHS[stepType] ?? Play;

  const iconColor = execStatus ? nodeInk(execStatus) : nodeAccent(stepType);
  const pulseClass =
    execStatus === "pending" || execStatus === "running" ? "animate-pulse" : "";
  const selectedClass = selected
    ? "ring-2 ring-signal-text ring-offset-2 ring-offset-ground"
    : "";

  return (
    <div
      className={`relative min-w-[180px] rounded-[var(--radius)] border bg-surface px-3.5 py-2.5 text-paper transition-colors ${pulseClass} ${selectedClass}`}
      style={{ borderColor: nodeBorder(execStatus, stepType) }}
    >
      <Handle type="target" position={Position.Top} />
      <div className="flex items-center gap-2.5">
        <div
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px]"
          style={{ backgroundColor: nodeTint(execStatus, stepType) }}
        >
          {execStatus === "failed" ? (
            <XCircle className="h-4 w-4" style={{ color: nodeInk("failed") }} />
          ) : (
            <Glyph className="h-4 w-4" style={{ color: iconColor }} />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-paper">
            {data.label || "Action"}
          </p>
          <p className="truncate font-mono text-[10px] text-faint">
            {stepType.replace(/_/g, " ")}
          </p>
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

export default memo(ActionNode);
