import { describe, expect, it } from "vitest";
import { CLICK_SLOP_PX, isPaletteActivation } from "./palette-activation";

const origin = { x: 100, y: 100 };

describe("isPaletteActivation", () => {
  it("always adds for a keyboard activation, which has no pointer origin", () => {
    expect(isPaletteActivation({ detail: 0, clientX: 0, clientY: 0 }, null)).toBe(true);
    // Entrée sur un bouton déjà pressé au clavier ne doit pas être filtré par un
    // origine laissé par un clic précédent.
    expect(isPaletteActivation({ detail: 0, clientX: 500, clientY: 500 }, origin)).toBe(true);
  });

  it("adds for a real click, even a slightly shaky one", () => {
    expect(isPaletteActivation({ detail: 1, clientX: 100, clientY: 100 }, origin)).toBe(true);
    expect(
      isPaletteActivation({ detail: 1, clientX: 100 + CLICK_SLOP_PX, clientY: 100 }, origin)
    ).toBe(true);
  });

  it("does nothing when the press travelled: that is a drag the browser missed", () => {
    expect(
      isPaletteActivation({ detail: 1, clientX: 100 + CLICK_SLOP_PX + 1, clientY: 100 }, origin)
    ).toBe(false);
    expect(isPaletteActivation({ detail: 1, clientX: 100, clientY: 140 }, origin)).toBe(false);
  });

  it("adds when nothing recorded a press (programmatic click)", () => {
    expect(isPaletteActivation({ detail: 1, clientX: 10, clientY: 10 }, null)).toBe(true);
  });
});
