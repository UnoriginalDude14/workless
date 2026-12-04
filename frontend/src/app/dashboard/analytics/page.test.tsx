import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AnalyticsPage from "./page";

// The test only checks which state is shown when the analytics API is down.
vi.mock("@/lib/api", () => ({
  analyticsApi: {
    summary: vi.fn(() => Promise.reject(new Error("API Error: 500"))),
  },
}));

describe("AnalyticsPage", () => {
  it("affiche le message d'erreur seul, sans « Chargement… », quand l'API échoue", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={client}>
        <AnalyticsPage />
      </QueryClientProvider>
    );

    expect(
      await screen.findByText("Impossible de charger les statistiques.")
    ).toBeInTheDocument();
    // The error card used to show next to an endless "Chargement…" (#92).
    expect(screen.queryByText("Chargement…")).not.toBeInTheDocument();
  });
});
