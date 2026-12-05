"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps, type Node } from "@xyflow/react";
import { nodeAccent, nodeBorder, nodeInk, nodeTint } from "@/lib/node-ink";
import { Link, XCircle } from "lucide-react";

type WebhookNodeData = {
  label?: string;
  executionStatus?: string;
  [key: string]: unknown;
};

type WebhookNodeType = Node<WebhookNodeData, "webhook">;

function WebhookNode({ data, selected }: NodeProps<WebhookNodeType>) {
  const execStatus = data.executionStatus;

  const getBorderColor = () => nodeBorder(execStatus, data.stepType as string | undefined);

  const getPulseClass = () => {
    if (execStatus === "pending") return "animate-pulse";
    if (execStatus === "running") return "animate-pulse";
    return "";
  };

  const getSelectedShadow = () => {
    if (selected) {
      return "outline outline-1 outline-signal outline-offset-2";
    }
    return "";
  };

  return (
    <div
      className={`relative px-5 py-3 rounded-2xl bg-raised text-paper border-2 transition-shadow ${getPulseClass()} ${getSelectedShadow()}`}
      style={{ borderColor: getBorderColor() }}
    >
      <div className="flex items-center gap-2">
        <div
          className="flex items-center justify-center w-7 h-7 rounded-none"
          style={{ backgroundColor: nodeTint(execStatus) }}
        >
          {execStatus === "failed" ? (
            <XCircle className="h-4 w-4" style={{ color: nodeInk("failed") }} />
          ) : (
            <Link className="h-4 w-4" style={{ color: getBorderColor() }} />
          )}
        </div>
        <span className="text-sm font-medium text-paper">
          {data.label || "Webhook"}
        </span>
        {execStatus === "running" && (
          <span className="w-2 h-2 rounded-none bg-current animate-ping" />
        )}
        {execStatus === "completed" && (
          <span className="text-ok text-xs">✓</span>
        )}
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!bg-rule-strong !border-rule-strong !w-3 !h-3"
      />
    </div>
  );
}

export default memo(WebhookNode);
