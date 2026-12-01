import { test, expect, request as playwrightRequest } from "@playwright/test";

const API = "http://127.0.0.1:8001";

/**
 * The project's distinctive promise is that a failed run resumes at the step
 * that failed instead of replaying the workflow. PHPUnit covers the semantics
 * (ExecutionRetryTest); this proves the button in the browser reaches it.
 */
test("retrying a failed run resumes at the failed step", async ({ page }) => {
  const api = await playwrightRequest.newContext({ baseURL: API });

  const email = `retry-${Date.now()}@workless.test`;
  const register = await api.post("/api/auth/register", {
    data: {
      name: "Retry",
      email,
      password: "Password123!",
      password_confirmation: "Password123!",
      workspace_name: "Retry workspace",
    },
  });
  expect(register.status()).toBe(201);
  const token: string = (await register.json()).data.token;
  const auth = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  const workflowId: number = (
    await (await api.post("/api/workflows", { headers: auth, data: { name: "Retry probe" } })).json()
  ).data.id;

  const first: number = (
    await (
      await api.post(`/api/workflows/${workflowId}/steps`, {
        headers: auth,
        data: { label: "Prepare", step_type: "delay", config: { delay_seconds: 0 } },
      })
    ).json()
  ).data.id;

  // A closed port on loopback: the connection is refused in milliseconds, so the
  // step always fails. Pointing it at the API itself deadlocks — `php artisan
  // serve` is single-threaded and the run is being served by that same process.
  const second: number = (
    await (
      await api.post(`/api/workflows/${workflowId}/steps`, {
        headers: auth,
        data: {
          label: "Probe",
          step_type: "http_request",
          config: { method: "GET", url: "http://127.0.0.1:8123/closed" },
        },
      })
    ).json()
  ).data.id;

  await api.post(`/api/workflows/${workflowId}/step-connections`, {
    headers: auth,
    data: { source_step_id: first, target_step_id: second, source_port: "success", target_port: "input", type: "success" },
  });

  const executionId: number = (
    await (await api.post(`/api/workflows/${workflowId}/execute`, { headers: auth })).json()
  ).data.id;

  // The queue is synchronous in this suite, but the dispatcher still needs a beat.
  let status = "pending";
  for (let i = 0; i < 20 && status !== "failed" && status !== "completed"; i++) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    status = (await (await api.get(`/api/executions/${executionId}`, { headers: auth })).json()).data.status;
  }
  expect(status).toBe("failed");

  await page.addInitScript(([value]) => {
    window.localStorage.setItem("workless.token", value);
  }, [token]);

  await page.goto(`/dashboard/executions/${executionId}`);
  // "Probe" appears six times on this page (title, banner, timeline, logs):
  // wait on the section heading instead.
  await expect(page.getByRole("heading", { name: /Étapes/ })).toBeVisible();

  await page.getByRole("button", { name: /Rejouer/ }).click();
  await expect(page.getByText(/Rejeu lancé depuis l'étape/)).toBeVisible();

  // A new execution exists, and the upstream step was not executed again.
  const listed = await (await api.get("/api/workflows/" + workflowId + "/executions", { headers: auth })).json();
  const retry = listed.data.find((row: { id: number }) => row.id !== executionId);
  expect(retry, "a second execution should exist").toBeTruthy();
  expect(retry.input_data._retry_of).toBe(executionId);

  // Upstream is skipped in-memory, so it gets no step result at all: that is the
  // difference between "resumed at the failed step" and "ran the whole graph".
  const detail = await (await api.get(`/api/executions/${retry.id}`, { headers: auth })).json();
  const touched = detail.data.step_results.map((row: { step: { id: number } }) => row.step.id);
  expect(touched).not.toContain(first);
  expect(touched).toContain(second);

  await api.dispose();
});
