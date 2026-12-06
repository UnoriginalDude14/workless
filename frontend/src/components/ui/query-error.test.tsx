import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryError } from "./query-error";

describe("QueryError", () => {
  it("says the load failed, not that the list is empty", () => {
    render(<QueryError what="Les workflows" />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Les workflows n'ont pas pu être chargés."
    );
    expect(screen.getByText(/Ce n'est pas une liste vide/)).toBeInTheDocument();
  });

  it("offers a retry when the caller can refetch", () => {
    const onRetry = vi.fn();

    render(<QueryError what="Le graphe" onRetry={onRetry} />);

    screen.getByRole("button", { name: "Réessayer" }).click();

    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("has no retry button when the caller has nothing to refetch", () => {
    render(<QueryError what="Le graphe" />);

    expect(screen.queryByRole("button", { name: "Réessayer" })).toBeNull();
  });
});
