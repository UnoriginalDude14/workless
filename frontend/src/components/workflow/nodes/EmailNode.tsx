"use client";

import { memo } from "react";
import type { NodeProps, Node } from "@xyflow/react";
import { Mail } from "lucide-react";
import { SlabNode } from "./SlabNode";

type EmailNodeData = {
  label?: string;
  executionStatus?: string;
  [key: string]: unknown;
};

type EmailNodeType = Node<EmailNodeData, "email">;

function EmailNode({ data, selected }: NodeProps<EmailNodeType>) {
  return (
    <SlabNode
      typeLabel="email"
      label={data.label || "Email"}
      icon={Mail}
      selected={selected}
      execStatus={data.executionStatus}
    />
  );
}

export default memo(EmailNode);
