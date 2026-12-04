import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ExecutionsPage from "./page";

// The test only checks which state is shown when the executions API is down;
// no run is fetched, so nothing from the API matters beyond the failure.
vi.mock("@/lib/api", () => ({
  executionsApi: {
    all: vi.fn(() => Promise.reject(new Error("API Error: 500"))),
    retry: vi.fn(),
    cancel: vi.fn(),
    stream: vi.fn(() => () => {}),
  },
}));

describe("ExecutionsPage", () => {
  it("affiche un message d'erreur et pas « Aucune exécution » quand l'API échoue", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={client}>
        <ExecutionsPage />
      </QueryClientProvider>
    );

    expect(await screen.findByText("Impossible de charger les exécutions.")).toBeInTheDocument();
    // An API failure used to read like an empty workspace (#92).
    expect(screen.queryByText("Aucune exécution")).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Lancez un workflow pour voir apparaître une ligne ici/)
    ).not.toBeInTheDocument();
  });
});
