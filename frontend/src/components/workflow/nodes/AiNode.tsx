"use client";

import { memo } from "react";
import type { NodeProps, Node } from "@xyflow/react";
import { Sparkles } from "lucide-react";
import { SlabNode } from "./SlabNode";

type AiNodeData = {
  label?: string;
  provider?: string;
  model?: string;
  executionStatus?: "pending" | "running" | "completed" | "failed" | "paused";
};

function AiNode({ data, selected }: NodeProps<Node<AiNodeData, "ai">>) {
  const provider = data.provider || "openai";
  const model = data.model || "gpt-4o-mini";

  return (
    <SlabNode
      typeLabel="ia · llm"
      label={data.label || "AI"}
      subtitle={`${provider} · ${model}`}
      icon={Sparkles}
      selected={selected}
      execStatus={data.executionStatus}
      accentClass="text-signal"
    />
  );
}

export default memo(AiNode);
