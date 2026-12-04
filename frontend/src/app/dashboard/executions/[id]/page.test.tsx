import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ExecutionDetailPage from "./page";

// The page reads the run id from the route and the run itself from the API;
// the test only checks which state is shown when the API answers 404/500.
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "999" }) }));
vi.mock("@/lib/api", () => ({
  executionsApi: {
    get: vi.fn(() => Promise.reject(new Error("API Error: 404"))),
    stream: vi.fn(() => () => {}),
  },
}));

describe("ExecutionDetailPage", () => {
  it("affiche un message d'erreur et pas « Chargement… » quand l'API échoue", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={client}>
        <ExecutionDetailPage />
      </QueryClientProvider>
    );

    expect(await screen.findByText("Impossible de charger cette exécution.")).toBeInTheDocument();
    // A purged run used to read "Chargement…" forever (#92).
    expect(screen.queryByText("Chargement…")).not.toBeInTheDocument();
  });
});
