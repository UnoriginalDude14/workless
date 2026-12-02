import { test, expect, request as playwrightRequest } from "@playwright/test";
import type { Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// No trailing /api: Playwright resolves a leading-slash path against the
// origin, so "/api/..." must be written in full.
const API = "http://127.0.0.1:8001";

// Issue #33: the document language, unlabelled form controls, and a field with
// more than one label. Scoped to those three rules so this stays a regression
// guard rather than a full WCAG audit that would fail on unrelated debt.
const RULES = ["html-has-lang", "label", "form-field-multiple-labels"];

async function audit(page: Page, where: string) {
  const results = await new AxeBuilder({ page }).withRules(RULES).analyze();
  const violations = results.violations.map(
    (violation) => `${violation.id}: ${violation.nodes.length} node(s)`
  );

  expect(violations, `${where} — ${violations.join("; ")}`).toEqual([]);
}

/**
 * axe's `label` rule accepts a placeholder as an accessible name, so it stays
 * green even when a <label> points at nothing. Assert the association itself:
 * a label with no control is exactly what #33 reported.
 */
async function assertLabelsAreAssociated(page: Page, where: string) {
  const labels = page.locator("label");
  const count = await labels.count();
  const orphaned: string[] = [];

  for (let index = 0; index < count; index++) {
    const label = labels.nth(index);
    const hasControl = await label.evaluate(
      (element) => (element as HTMLLabelElement).control !== null
    );

    if (!hasControl) {
      orphaned.push(((await label.textContent()) || `label #${index}`).trim());
    }
  }

  expect(orphaned, `${where}: labels with no associated control — ${orphaned.join(", ")}`).toEqual(
    []
  );
}

test("the login page declares French and labels its fields", async ({ page }) => {
  await page.goto("/login");

  // html-has-lang only checks that a lang attribute exists, not its value, so
  // assert the value itself: this is the bug #33 reported.
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");

  await assertLabelsAreAssociated(page, "/login");
  await audit(page, "/login");
});

test("the schedules and integrations pages are labelled, dialogs included", async ({ page }) => {
  const api = await playwrightRequest.newContext({ baseURL: API });

  const email = `e2e-a11y-${Date.now()}@workless.test`;
  const register = await api.post("/api/auth/register", {
    data: {
      name: "E2E",
      email,
      password: "Password123!",
      password_confirmation: "Password123!",
      workspace_name: "E2E a11y",
    },
  });
  expect(register.status()).toBe(201);
  const token: string = (await register.json()).data.token;

  await page.addInitScript(([value]) => {
    window.localStorage.setItem("workless.token", value);
  }, [token]);

  // The labels live in the dialogs, so scan the page and then the dialog it
  // opens — a page-only scan would miss exactly the fields #33 reported.
  await page.goto("/dashboard/schedules");
  await audit(page, "/dashboard/schedules");

  await page.getByRole("button", { name: "Nouveau schedule" }).click();
  await expect(page.getByPlaceholder("Mon schedule")).toBeVisible();
  await assertLabelsAreAssociated(page, "/dashboard/schedules (new schedule dialog)");
  await audit(page, "/dashboard/schedules (new schedule dialog)");

  await page.goto("/dashboard/integrations");
  await audit(page, "/dashboard/integrations");

  // `exact` matters: "Se déconnecter" (the logout button) contains "connecter".
  await page.getByRole("button", { name: "Connecter", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: /^Connecter / })).toBeVisible();
  await assertLabelsAreAssociated(page, "/dashboard/integrations (connect dialog)");
  await audit(page, "/dashboard/integrations (connect dialog)");

  await api.dispose();
});
