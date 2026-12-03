import { test, expect, request as playwrightRequest } from "@playwright/test";

const API = "http://127.0.0.1:8001";

/**
 * A step type that is not built in — registered through `WORKLESS_STEPS` in the
 * Playwright config — must be indistinguishable from a shipped one where it
 * matters: the API accepts it, the run executes it, and the builder shows it
 * instead of rendering nothing.
 *
 * The last point is the one that used to break: React Flow needs an entry in
 * `nodeTypes` for every node type on the canvas, so a type the builder does not
 * know about would draw an empty box.
 */
test("a configured step type renders in the builder and runs", async ({ page }) => {
  const api = await playwrightRequest.newContext({ baseURL: API });

  const email = `custom-${Date.now()}@workless.test`;
  const register = await api.post("/api/auth/register", {
    data: {
      name: "Custom",
      email,
      password: "Password123!",
      password_confirmation: "Password123!",
      workspace_name: "Custom workspace",
    },
  });
  expect(register.status()).toBe(201);
  const token: string = (await register.json()).data.token;
  const auth = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  // The API advertises it as not built in.
  const types = await api.get("/api/steps/types", { headers: auth });
  const echo = (await types.json()).data.find((t: { type: string }) => t.type === "echo_test");
  expect(echo).toBeTruthy();
  expect(echo.built_in).toBe(false);

  const workflowId: number = (
    await (await api.post("/api/workflows", { headers: auth, data: { name: "Custom probe" } })).json()
  ).data.id;

  const step = await api.post(`/api/workflows/${workflowId}/steps`, {
    headers: auth,
    data: {
      label: "Echo",
      step_type: "echo_test",
      config: { prefix: "hello " },
    },
  });
  expect(step.status()).toBe(201);

  // The run executes it, through the same service as any built-in step.
  const execRes = await api.post(`/api/workflows/${workflowId}/execute`, { headers: auth });
  expect(execRes.status()).toBe(201);
  const execution: number = (await execRes.json()).data.id;
  const detail = await (await api.get(`/api/executions/${execution}`, { headers: auth })).json();
  expect(detail.data.status).toBe("completed");

  // The builder draws it as a generic card, labelled with its type.
  await page.goto("/login");
  await page.evaluate((value) => {
    window.localStorage.setItem("workless.token", value);
  }, token);
  await page.goto(`/dashboard/workflows/${workflowId}`);

  await expect(page.getByText("echo_test", { exact: true })).toBeVisible();

  // And its config is edited as JSON, because the builder has no form for it.
  await page.getByText("echo_test", { exact: true }).click();
  await expect(page.getByText("Config (JSON)")).toBeVisible();
  await expect(page.locator("textarea").filter({ hasText: "prefix" })).toContainText("hello ");
});
