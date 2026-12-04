import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import CronField, { buildCron, describeCron, describeSentence } from "./CronField";

// The panel owns the config, so the test owns the value: a stub onChange would
// make the form snap back to the expression it was given.
function Harness({ initial = "0 7 * * *" }: { initial?: string }) {
  const [value, setValue] = useState(initial);

  return <CronField value={value} onChange={setValue} />;
}

describe("CronField", () => {
  it("reads a daily expression back into the form", () => {
    const draft = describeCron("0 7 * * *");

    expect(draft.mode).toBe("daily");
    expect(draft.time).toBe("07:00");
    expect(buildCron(draft)).toBe("0 7 * * *");
  });

  it("reads a weekly expression and names the day", () => {
    const draft = describeCron("30 9 * * 1");

    expect(draft.mode).toBe("weekly");
    expect(draft.day).toBe("1");
    expect(describeSentence(draft)).toBe("Le workflow démarre chaque lundi à 09h30.");
  });

  it("reads the interval forms", () => {
    expect(describeCron("*/15 * * * *")).toMatchObject({ mode: "minutes", every: "15" });
    expect(describeCron("0 */2 * * *")).toMatchObject({ mode: "hours", every: "2" });
    expect(buildCron(describeCron("*/15 * * * *"))).toBe("*/15 * * * *");
  });

  it("keeps an expression it does not recognise as raw", () => {
    const draft = describeCron("0 7 * * 7");

    expect(draft.mode).toBe("custom");
    expect(buildCron(draft)).toBe("0 7 * * 7");
  });

  it("says what the workflow will do, in a sentence", () => {
    render(<Harness />);

    expect(screen.getByText("Le workflow démarre chaque jour à 07h00.")).toBeInTheDocument();
    expect(screen.getByText("0 7 * * *")).toBeInTheDocument();
  });

  it("builds the expression from the pickers", () => {
    render(<Harness />);

    fireEvent.change(screen.getByLabelText("Fréquence"), { target: { value: "weekly" } });
    expect(screen.getByText("Le workflow démarre chaque lundi à 07h00.")).toBeInTheDocument();
    expect(screen.getByText("0 7 * * 1")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Heure"), { target: { value: "09:30" } });
    expect(screen.getByText("Le workflow démarre chaque lundi à 09h30.")).toBeInTheDocument();
    expect(screen.getByText("30 9 * * 1")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Jour de la semaine"), { target: { value: "3" } });
    expect(screen.getByText("Le workflow démarre chaque mercredi à 09h30.")).toBeInTheDocument();
    expect(screen.getByText("30 9 * * 3")).toBeInTheDocument();
  });

  it("switches to a raw expression without losing it", () => {
    render(<Harness initial="0 7 * * 7" />);

    expect(screen.getByLabelText("Expression cron")).toHaveValue("0 7 * * 7");
  });
});
