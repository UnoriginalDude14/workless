"use client";

import { memo } from "react";
import type { NodeProps, Node } from "@xyflow/react";
import { Code2 } from "lucide-react";
import { SlabNode } from "./SlabNode";

type CodeNodeData = {
  label?: string;
  executionStatus?: string;
  [key: string]: unknown;
};

type CodeNodeType = Node<CodeNodeData, "code">;

function CodeNode({ data, selected }: NodeProps<CodeNodeType>) {
  return (
    <SlabNode
      typeLabel="code"
      label={data.label || "Code"}
      icon={Code2}
      selected={selected}
      execStatus={data.executionStatus}
    />
  );
}

export default memo(CodeNode);
