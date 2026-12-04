import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Node } from "@xyflow/react";
import { describe, expect, it, vi } from "vitest";
import StepConfigPanel from "./StepConfigPanel";

// The panel reads the workflow id from the route and the webhook list from the
// API; neither is needed to check which fields it renders for a step type.
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "1" }) }));

function renderPanel(stepType: string) {
  const node = {
    id: "7",
    type: "action",
    position: { x: 0, y: 0 },
    data: { stepType, label: stepType, config: {} },
  } as unknown as Node;

  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  return render(
    <QueryClientProvider client={client}>
      <StepConfigPanel
        node={node}
        onClose={vi.fn()}
        onDelete={vi.fn()}
        onApply={vi.fn()}
        onLabelChange={vi.fn()}
      />
    </QueryClientProvider>
  );
}

describe("StepConfigPanel", () => {
  it("renders the HTTP fields for an http_request step", () => {
    renderPanel("http_request");

    expect(screen.getByText("URL")).toBeInTheDocument();
    expect(screen.getByText("Headers (JSON)")).toBeInTheDocument();
    expect(screen.getByText("Body")).toBeInTheDocument();
    expect(screen.getByText("Timeout (seconds)")).toBeInTheDocument();
    expect(screen.queryByText("Delay (seconds)")).not.toBeInTheDocument();
  });

  it("says what each HTTP field expects, and a preset fills it (#53)", () => {
    renderPanel("http_request");

    expect(screen.getByText(/called by the Workless server/)).toBeInTheDocument();
    expect(screen.getByText(/replaced by the value the previous step produced/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "GitHub : mon profil" }));

    expect(screen.getByDisplayValue("https://api.github.com/user")).toBeInTheDocument();
    expect(screen.getByDisplayValue('{"Authorization": "Bearer {{token}}"}')).toBeInTheDocument();
  });

  it("keeps the raw JSON escape hatch beside a hand-written form (#53)", () => {
    renderPanel("http_request");

    fireEvent.click(screen.getByRole("button", { name: /config brute/i }));

    // the raw editor is what lets a key the form does not surface survive
    expect(screen.getByDisplayValue("{}")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /revenir au formulaire/i })).toBeInTheDocument();
  });

  it("renders the delay field for a delay step and no HTTP field", () => {
    renderPanel("delay");

    expect(screen.getByText("Delay (seconds)")).toBeInTheDocument();
    expect(screen.queryByText("Headers (JSON)")).not.toBeInTheDocument();
    expect(screen.queryByText("URL")).not.toBeInTheDocument();
  });
});
