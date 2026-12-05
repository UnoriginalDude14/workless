import { test, expect, request as playwrightRequest } from "@playwright/test";
import type { Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// No trailing /api: Playwright resolves a leading-slash path against the
// origin, so "/api/..." must be written in full.
const API = "http://127.0.0.1:8001";

type Focused = {
  label: string;
  role: string;
  /** The labelled region the control sits in, if any. */
  section: string;
};

/**
 * Issue #20: the builder was mouse-only.
 *
 * These tests use the keyboard and nothing else — Tab to reach a control, Enter
 * to use it — and they walk the page instead of jumping to a locator. That is
 * the difference between "the control is reachable" and "a keyboard user finds
 * it", and the second is what the issue reported.
 */
async function tabUntil(
  page: Page,
  matches: (element: Focused) => boolean,
  options: { max?: number; backwards?: boolean } = {}
) {
  const { max = 80, backwards = false } = options;

  for (let index = 0; index < max; index++) {
    await page.keyboard.press(backwards ? "Shift+Tab" : "Tab");

    const focused = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement | null;

      if (!element) return { label: "", role: "", section: "" };

      return {
        label: element.getAttribute("aria-label") ?? (element.textContent ?? "").trim(),
        role: element.getAttribute("role") ?? element.tagName.toLowerCase(),
        section: element.closest("aside")?.getAttribute("aria-label") ?? "",
      };
    });

    if (matches(focused)) return focused;
  }

  throw new Error(`nothing matching was reachable after ${max} presses of ${backwards ? "Shift+Tab" : "Tab"}`);
}

/**
 * The outline a keyboard user actually has, as computed from the element.
 *
 * The colour is resolved through a probe against `--color-paper` rather than
 * hardcoded: the review asked for paper because 1px of the low-contrast signal
 * vanished on the canvas, and a test holding an rgb triple would drift from the
 * token the moment the palette moves.
 */
async function focusRing(page: Page) {
  return page.evaluate(() => {
    const style = getComputedStyle(document.activeElement as Element);

    const probe = document.createElement("span");
    probe.style.color = "var(--color-paper)";
    document.body.appendChild(probe);
    const paper = getComputedStyle(probe).color;
    probe.remove();

    return {
      width: style.outlineWidth,
      style: style.outlineStyle,
      color: style.outlineColor,
      paper,
    };
  });
}

test("the palette is reachable by Tab, adds a step, and the step announces itself", async ({ page }) => {
  const api = await playwrightRequest.newContext({ baseURL: API });

  const email = `e2e-kbd-${Date.now()}@workless.test`;
  const register = await api.post("/api/auth/register", {
    data: {
      name: "E2E keyboard",
      email,
      password: "Password123!",
      password_confirmation: "Password123!",
      workspace_name: "E2E keyboard",
    },
  });
  expect(register.status()).toBe(201);
  const token: string = (await register.json()).data.token;

  const created = await api.post("/api/templates/ai-triage", {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(created.status()).toBe(201);
  const workflowId: number = (await created.json()).data.id;
  const stepCount = 3;

  await page.addInitScript(([value]) => {
    window.localStorage.setItem("workless.token", value);
  }, [token]);

  await page.goto(`/dashboard/workflows/${workflowId}`);
  await expect(page.locator(".react-flow__node")).toHaveCount(stepCount);

  // 1. Tab until a palette entry has focus. The palette is a labelled landmark
  //    whose rows are buttons, so this is a Tab walk, not a locator: the order
  //    of the document is part of what is being tested.
  const paletteEntry = await tabUntil(
    page,
    (element) => element.section === "Palette des étapes" && element.role === "button"
  );
  expect(paletteEntry.label.length).toBeGreaterThan(0);

  // 2. The focus ring is drawn: two pixels, not "trust me".
  const entryRing = await focusRing(page);
  expect(entryRing.style).not.toBe("none");
  expect(parseFloat(entryRing.width)).toBeGreaterThanOrEqual(2);
  expect(entryRing.color, "the ring must be the paper token, not the low-contrast signal").toBe(entryRing.paper);

  // 3. Enter adds the step the button names.
  await page.keyboard.press("Enter");
  await expect(page.locator(".react-flow__node")).toHaveCount(stepCount + 1);

  // 4. The new node announces its label and type, and Tab reaches it. React
  //    Flow focuses its own wrapper, so the name is carried by the node.
  const node = await tabUntil(page, (element) => /^Étape .+, type .+$/.test(element.label));
  expect(node.label).toMatch(/^Étape /);

  const nodeRing = await focusRing(page);
  expect(nodeRing.style).not.toBe("none");
  expect(parseFloat(nodeRing.width)).toBeGreaterThanOrEqual(2);
  expect(nodeRing.color, "the ring must be the paper token, not the low-contrast signal").toBe(nodeRing.paper);

  // 5. Nothing critical on the page for a screen reader.
  const results = await new AxeBuilder({ page }).analyze();
  const critical = results.violations
    .filter((violation) => violation.impact === "critical")
    .map((violation) => `${violation.id}: ${violation.nodes.length} node(s)`);

  expect(critical, `critical issues on the builder — ${critical.join("; ")}`).toEqual([]);

  await api.dispose();
});

test("the save button keeps a visible focus ring", async ({ page }) => {
  const api = await playwrightRequest.newContext({ baseURL: API });

  const email = `e2e-kbd-save-${Date.now()}@workless.test`;
  const register = await api.post("/api/auth/register", {
    data: {
      name: "E2E keyboard",
      email,
      password: "Password123!",
      password_confirmation: "Password123!",
      workspace_name: "E2E keyboard",
    },
  });
  const token: string = (await register.json()).data.token;

  const created = await api.post("/api/templates/ai-triage", {
    headers: { Authorization: `Bearer ${token}` },
  });
  const workflowId: number = (await created.json()).data.id;

  await page.addInitScript(([value]) => {
    window.localStorage.setItem("workless.token", value);
  }, [token]);

  await page.goto(`/dashboard/workflows/${workflowId}`);

  // The page fetches the workflow before the palette exists, and `artisan serve`
  // answers one request at a time — tabbing while "Chargement du workflow…" is on
  // screen walks a page that has no palette at all. Waiting for the page to load
  // is not using the mouse; it is what a person does too.
  await expect(page.getByText("Déclencheurs")).toBeVisible();

  // The button component used to opt out of the ring
  // (`focus-visible:outline-none`), so a keyboard user lost the only sign of
  // where they were on the one control that saves the graph. Reached with Tab,
  // not `focus()`: `:focus-visible` only matches when the browser believes the
  // keyboard is what moved, and a programmatic focus would prove the wrong
  // thing.
  // The palette comes after the header in the tab order, and Enter is what
  // makes the graph dirty — and the save button focusable at all, since it is
  // disabled until there is something to save.
  await tabUntil(
    page,
    (element) => element.section === "Palette des étapes" && element.role === "button"
  );
  await page.keyboard.press("Enter");

  await tabUntil(page, (element) => element.label === "Sauvegarder", { backwards: true, max: 40 });

  const ring = await focusRing(page);
  expect(ring.style).not.toBe("none");
  expect(parseFloat(ring.width)).toBeGreaterThanOrEqual(2);
  expect(ring.color).toBe(ring.paper);

  await api.dispose();
});
