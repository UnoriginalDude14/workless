import { render } from "@testing-library/react";
import { ReactFlowProvider } from "@xyflow/react";
import type { Node, NodeProps } from "@xyflow/react";
import { describe, expect, it } from "vitest";
import ActionNode from "./ActionNode";
import ScheduleNode from "./ScheduleNode";

type AnyNode = Node<Record<string, unknown>>;

// A node component needs React Flow's store for its handles, and a full
// <ReactFlow> mount needs a layout jsdom does not do — the provider is enough.
function renderNode(
  Component: typeof ActionNode | typeof ScheduleNode,
  data: Record<string, unknown>,
) {
  const props = {
    id: "1",
    data,
    selected: false,
    type: "action",
    dragging: false,
    draggable: true,
    selectable: true,
    deletable: true,
    isConnectable: true,
    positionAbsoluteX: 0,
    positionAbsoluteY: 0,
    zIndex: 0,
  } as unknown as NodeProps<AnyNode>;

  const Node = Component as unknown as (props: NodeProps<AnyNode>) => React.ReactElement;

  return render(
    <ReactFlowProvider>
      <Node {...props} />
    </ReactFlowProvider>,
  );
}

describe("step glyphs", () => {
  it("keeps the palette's icon for a type that shares the action card", () => {
    const { container } = renderNode(ActionNode, { stepType: "database_query", label: "SQL" });

    expect(container.querySelector("svg.lucide-database")).not.toBeNull();
  });

  it("gives each shared-card type its own glyph", () => {
    const glyphs: Array<[string, string]> = [
      ["sub_workflow", "lucide-layers"],
      ["file_upload", "lucide-upload"],
      ["slack_message", "lucide-message-square"],
      ["loop", "lucide-rotate-ccw"],
      ["agent", "lucide-bot"],
    ];

    for (const [stepType, glyph] of glyphs) {
      const { container } = renderNode(ActionNode, { stepType, label: stepType });

      expect(container.querySelector(`svg.${glyph}`), stepType).not.toBeNull();
    }
  });

  it("falls back to the generic play glyph for a type it does not know", () => {
    const { container } = renderNode(ActionNode, { stepType: "mystery", label: "?" });

    expect(container.querySelector("svg.lucide-play")).not.toBeNull();
  });

  it("draws a schedule with its clock, not the trigger's bolt", () => {
    const { container } = renderNode(ScheduleNode, { label: "Chaque matin" });

    expect(container.querySelector("svg.lucide-clock")).not.toBeNull();
    expect(container.querySelector("svg.lucide-zap")).toBeNull();
  });
});
