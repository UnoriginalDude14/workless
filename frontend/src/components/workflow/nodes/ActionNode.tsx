"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps, type Node } from "@xyflow/react";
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
          <p className="font-mono text-[9.5px] uppercase tracking-[0.2em] text-faint">
            {stepType.replace(/_/g, " ")}
          </p>
          {execStatus === "failed" ? (
            <XCircle className="h-3.5 w-3.5 text-brick" />
          ) : (
            <Glyph className="h-3.5 w-3.5 text-signal" />
          )}
        </div>
        <p className="mt-1.5 truncate text-[14px] font-bold tracking-tight text-paper">
          {data.label || "Action"}
        </p>
        <div className="mt-2.5 flex items-center justify-between border-t border-rule pt-2">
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
        </div>
        <Handle type="source" position={Position.Bottom} />
      </div>
    </div>
  );
}

export default memo(ActionNode);
