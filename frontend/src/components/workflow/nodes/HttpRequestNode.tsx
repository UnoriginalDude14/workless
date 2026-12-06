"use client";

import { memo } from "react";
import type { NodeProps, Node } from "@xyflow/react";
import { Globe } from "lucide-react";
import { SlabNode } from "./SlabNode";

type HttpRequestNodeData = {
  label?: string;
  executionStatus?: string;
  [key: string]: unknown;
};

type HttpRequestNodeType = Node<HttpRequestNodeData, "http_request">;

function HttpRequestNode({ data, selected }: NodeProps<HttpRequestNodeType>) {
  return (
    <SlabNode
      typeLabel="requête http"
      label={data.label || "Requête HTTP"}
      icon={Globe}
      selected={selected}
      execStatus={data.executionStatus}
    />
  );
}

export default memo(HttpRequestNode);
