"use client";

import { memo } from "react";
import type { NodeProps, Node } from "@xyflow/react";
import { Link } from "lucide-react";
import { SlabNode } from "./SlabNode";

type WebhookNodeData = {
  label?: string;
  executionStatus?: string;
  [key: string]: unknown;
};

type WebhookNodeType = Node<WebhookNodeData, "webhook">;

function WebhookNode({ data, selected }: NodeProps<WebhookNodeType>) {
  return (
    <SlabNode
      typeLabel="webhook"
      label={data.label || "Webhook"}
      icon={Link}
      selected={selected}
      execStatus={data.executionStatus}
      accentClass="text-signal"
      showTargetHandle={false}
    />
  );
}

export default memo(WebhookNode);
