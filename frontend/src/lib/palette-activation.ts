export type Press = { x: number; y: number };

/**
 * How far a pointer may travel between press and release and still be a click.
 *
 * A browser starts a native drag at ~5px; below that, a press that moved is
 * released as a *click* — and on a palette entry the click path drops the step
 * in the middle of the canvas. That is the "it landed far from my cursor" of
 * #110: a drag that never started, read as a deliberate click.
 */
export const CLICK_SLOP_PX = 3;

/**
 * Whether this activation should add a step.
 *
 * - Keyboard activation (Enter/Space on the entry) is a click with
 *   `detail === 0` and no pointer origin: always adds.
 * - A press that travelled further than `CLICK_SLOP_PX` is a drag the browser
 *   did not register: does nothing rather than add a node somewhere else.
 */
export function isPaletteActivation(
  event: { detail: number; clientX: number; clientY: number },
  origin: Press | null
): boolean {
  if (event.detail === 0) return true;
  if (!origin) return true;

  return Math.hypot(event.clientX - origin.x, event.clientY - origin.y) <= CLICK_SLOP_PX;
}
