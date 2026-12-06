"use client";

import { memo } from "react";
import type { NodeProps, Node } from "@xyflow/react";
import { Clock } from "lucide-react";
import { SlabNode } from "./SlabNode";

type DelayNodeData = {
  label?: string;
  executionStatus?: string;
  [key: string]: unknown;
};

type DelayNodeType = Node<DelayNodeData, "delay">;

function DelayNode({ data, selected }: NodeProps<DelayNodeType>) {
  return (
    <SlabNode
      typeLabel="délai"
      label={data.label || "Délai"}
      icon={Clock}
      selected={selected}
      execStatus={data.executionStatus}
      accentClass="text-ochre"
    />
  );
}

export default memo(DelayNode);
