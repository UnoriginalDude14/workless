import { test, expect, request as playwrightRequest } from "@playwright/test";

// No trailing /api: Playwright resolves a leading-slash path against the
// origin, so "/api/..." must be written in full.
const API = "http://127.0.0.1:8001";

/**
 * Two claims of the interface, checked against a real failed run: the strip
 * names where the run broke before you read a label, and the audit pack exists
 * as a document a person can open — not only as JSON.
 */
test("a failed run shows its break in the strip and exports a document", async ({ page }) => {
  const api = await playwrightRequest.newContext({ baseURL: API });

  const email = `e2e-ribbon-${Date.now()}@workless.test`;
  const register = await api.post("/api/auth/register", {
    data: {
      name: "E2E",
      email,
      password: "Password123!",
      password_confirmation: "Password123!",
      workspace_name: "Ribbon workspace",
    },
  });
  expect(register.status()).toBe(201);
  const token: string = (await register.json()).data.token;
  const auth = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  const workflowId: number = (
    await (await api.post("/api/workflows", { headers: auth, data: { name: "Ribbon probe" } })).json()
  ).data.id;

  // Step 1 succeeds, step 2 cannot connect: the run fails at a known place.
  await api.post(`/api/workflows/${workflowId}/steps`, {
    headers: auth,
    data: { label: "Prepare", step_type: "delay", config: { delay_seconds: 0 } },
  });

  await api.post(`/api/workflows/${workflowId}/steps`, {
    headers: auth,
    data: { label: "Call the void", step_type: "http_request", config: { url: "http://127.0.0.1:8123/nowhere" } },
  });

  const execution: number = (
    await (await api.post(`/api/workflows/${workflowId}/execute`, { headers: auth })).json()
  ).data.id;

  await expect
    .poll(async () => (await (await api.get(`/api/executions/${execution}`, { headers: auth })).json()).data.status, {
      timeout: 30_000,
    })
    .toBe("failed");

  // The document exists, is HTML, and carries the run.
  const document = await api.get(`/api/executions/${execution}/audit.html`, { headers: auth });
  expect(document.status()).toBe(200);
  expect(document.headers()["content-type"]).toContain("text/html");
  const html = await document.text();
  expect(html).toContain("Ribbon probe");
  expect(html).toContain("Call the void");
  expect(html).not.toContain("<script");

  // The strip: two blocks, and the page says which one broke.
  await page.goto("/login");
  await page.evaluate((value) => {
    window.localStorage.setItem("workless.token", value);
  }, token);

  await page.goto(`/dashboard/executions/${execution}`);

  const ribbon = page.getByRole("region", { name: "Déroulé de l'exécution" });
  await expect(ribbon).toBeVisible();
  await expect(ribbon.locator("ol > li")).toHaveCount(2);
  await expect(page.getByText(/rupture à l'étape 2/)).toBeVisible();

  // Each block jumps to its step: the strip is a table of contents, not an image.
  await ribbon.locator("a").nth(1).click();
  await expect(page).toHaveURL(new RegExp(`#step-\\d+$`));

  await api.dispose();
});
