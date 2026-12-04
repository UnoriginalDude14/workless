import { beforeEach, describe, expect, it } from "vitest";
import type { Edge } from "@xyflow/react";
import { useWorkflowStore } from "./workflowStore";

function edge(id: string, edgeType: string): Edge {
  return {
    id,
    source: `${id}-source`,
    target: `${id}-target`,
    type: "dataflow",
    data: { edgeType },
  } as Edge;
}

describe("retypeEdge", () => {
  beforeEach(() => {
    useWorkflowStore.setState({ edges: [edge("e1", "success"), edge("e2", "success")] });
  });

  it("retypes one connection and leaves the others alone", () => {
    useWorkflowStore.getState().retypeEdge("e1", "error");

    const [first, second] = useWorkflowStore.getState().edges;

    expect(first.data?.edgeType).toBe("error");
    expect(second.data?.edgeType).toBe("success");
    expect(first.source).toBe("e1-source");
  });

  it("keeps the payload the connection already carried", () => {
    useWorkflowStore.setState({
      edges: [{ ...edge("e3", "success"), data: { edgeType: "success", sourceLabel: "Triage" } }],
    });

    useWorkflowStore.getState().retypeEdge("e3", "condition");

    expect(useWorkflowStore.getState().edges[0].data).toEqual({
      edgeType: "condition",
      sourceLabel: "Triage",
    });
  });

  it("does nothing when the id is unknown", () => {
    useWorkflowStore.getState().retypeEdge("missing", "error");

    expect(useWorkflowStore.getState().edges.map((e) => e.data?.edgeType)).toEqual([
      "success",
      "success",
    ]);
  });
});
