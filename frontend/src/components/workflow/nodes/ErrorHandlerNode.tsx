"use client";

import { memo } from "react";
import type { NodeProps, Node } from "@xyflow/react";
import { ShieldAlert } from "lucide-react";
import { SlabNode } from "./SlabNode";

type ErrorHandlerNodeData = {
  label?: string;
  executionStatus?: string;
  [key: string]: unknown;
};

type ErrorHandlerNodeType = Node<ErrorHandlerNodeData, "error_handler">;

function ErrorHandlerNode({ data, selected }: NodeProps<ErrorHandlerNodeType>) {
  return (
    <SlabNode
      typeLabel="gestion d'erreur"
      label={data.label || "Error Handler"}
      icon={ShieldAlert}
      selected={selected}
      execStatus={data.executionStatus}
      accentClass="text-brick"
    />
  );
}

export default memo(ErrorHandlerNode);
