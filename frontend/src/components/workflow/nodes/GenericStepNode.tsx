"use client";

import { memo } from "react";
import type { NodeProps, Node } from "@xyflow/react";
import { Puzzle } from "lucide-react";
import { SlabNode } from "./SlabNode";

type GenericStepData = {
  label?: string;
  stepType?: string;
  executionStatus?: string;
  [key: string]: unknown;
};

type GenericStepNodeType = Node<GenericStepData, string>;

function GenericStepNode({ data, selected }: NodeProps<GenericStepNodeType>) {
  return (
    <SlabNode
      typeLabel={data.stepType ?? "custom"}
      label={data.label || data.stepType || "Étape personnalisée"}
      icon={Puzzle}
      selected={selected}
      execStatus={data.executionStatus}
      accentClass="text-muted"
    />
  );
}

export default memo(GenericStepNode);
