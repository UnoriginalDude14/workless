"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps, type Node } from "@xyflow/react";
import { nodeBorder, nodeInk, nodeTint } from "@/lib/node-ink";
import { GitBranch, XCircle } from "lucide-react";

type ConditionNodeData = {
  label?: string;
  executionStatus?: string;
  config?: Record<string, unknown>;
  [key: string]: unknown;
};

type ConditionNodeType = Node<ConditionNodeData, "condition">;

/** The branch labels are not configurable in the engine: field/operator/value
 *  are the only keys the runner reads. So the node shows the test itself —
 *  a condition that says "Condition" tells the reader nothing — and the two
 *  exits are captioned in their own colour instead of two empty boxes. */
function ConditionNode({ data, selected }: NodeProps<ConditionNodeType>) {
  const execStatus = data.executionStatus;
  const config = (data.config ?? {}) as Record<string, unknown>;

  const field = typeof config.field === "string" ? config.field : "";
  const operator = typeof config.operator === "string" ? config.operator : "";
  const value = config.value === undefined || config.value === null ? "" : String(config.value);
  const test = [field, operator, value].filter(Boolean).join(" ");

  const getBorderColor = () => nodeBorder(execStatus, "condition");

  const getSelectedShadow = () =>
    selected ? "outline outline-1 outline-signal outline-offset-2" : "";

  return (
    <div
      className={`relative min-w-[13rem] max-w-[15rem] border-2 bg-raised px-4 py-3 text-paper transition-shadow ${getSelectedShadow()}`}
      style={{ borderColor: getBorderColor() }}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!h-3 !w-3 !border-rule-strong !bg-rule-strong"
      />

      <div className="flex items-center gap-2">
        <div
          className="flex h-7 w-7 shrink-0 items-center justify-center"
          style={{ backgroundColor: nodeTint(execStatus) }}
        >
          {execStatus === "failed" ? (
            <XCircle className="h-4 w-4" style={{ color: nodeInk("failed") }} />
          ) : (
            <GitBranch className="h-4 w-4" style={{ color: "#f472b6" }} />
          )}
        </div>
        <span className="truncate text-sm font-medium text-paper">
          {data.label || "Condition"}
        </span>
      </div>

      {test ? (
        <p className="mt-2 truncate font-mono text-[11px] text-muted" title={test}>
          {test}
        </p>
      ) : (
        <p className="mt-2 text-[11px] italic text-faint">aucun test défini</p>
      )}

      <div className="mt-2 flex items-end justify-between font-mono text-[10px] uppercase tracking-[0.14em]">
        <span style={{ color: "#3ddc84" }}>oui</span>
        <span className="text-signal-text">non</span>
      </div>

      <Handle
        type="source"
        position={Position.Bottom}
        id="yes"
        className="!h-3 !w-3 !border-[#3ddc84] !bg-[#3ddc84] !left-[30%]"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="error"
        className="!h-3 !w-3 !border-brick !bg-brick !left-[70%]"
      />
    </div>
  );
}

export default memo(ConditionNode);
