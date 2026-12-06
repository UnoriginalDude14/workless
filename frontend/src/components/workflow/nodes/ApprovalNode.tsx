"use client";

import { memo } from "react";
import type { NodeProps, Node } from "@xyflow/react";
import { UserCheck } from "lucide-react";
import { SlabNode } from "./SlabNode";

type ApprovalNodeData = {
  label?: string;
  executionStatus?: string;
  [key: string]: unknown;
};

type ApprovalNodeType = Node<ApprovalNodeData, "approval">;

function ApprovalNode({ data, selected }: NodeProps<ApprovalNodeType>) {
  return (
    <SlabNode
      typeLabel="validation · hitl"
      label={data.label || "Validation"}
      icon={UserCheck}
      selected={selected}
      execStatus={data.executionStatus}
      accentClass="text-ochre"
    />
  );
}

export default memo(ApprovalNode);
