"use client";

import { memo } from "react";
import type { NodeProps, Node } from "@xyflow/react";
import { Clock } from "lucide-react";
import { SlabNode } from "./SlabNode";

type ScheduleNodeData = {
  label?: string;
  executionStatus?: string;
  [key: string]: unknown;
};

type ScheduleNodeType = Node<ScheduleNodeData, "schedule">;

function ScheduleNode({ data, selected }: NodeProps<ScheduleNodeType>) {
  return (
    <SlabNode
      typeLabel="planification"
      label={data.label || "Planification"}
      icon={Clock}
      selected={selected}
      execStatus={data.executionStatus}
      accentClass="text-signal"
    />
  );
}

export default memo(ScheduleNode);
