"use client";

import { memo } from "react";
import type { NodeProps, Node } from "@xyflow/react";
import { Code } from "lucide-react";
import { SlabNode } from "./SlabNode";

type TransformNodeData = {
  label?: string;
  executionStatus?: string;
  [key: string]: unknown;
};

type TransformNodeType = Node<TransformNodeData, "transform">;

function TransformNode({ data, selected }: NodeProps<TransformNodeType>) {
  return (
    <SlabNode
      typeLabel="transformation"
      label={data.label || "Transform"}
      icon={Code}
      selected={selected}
      execStatus={data.executionStatus}
    />
  );
}

export default memo(TransformNode);
