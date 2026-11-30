import { chromium } from "@playwright/test";
const OUT = "C:/Users/jules/AppData/Local/hermes/cache/scratch/wl-shots";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));

await page.goto("http://localhost:3000/login", { waitUntil: "networkidle" });
await page.fill('input[type="email"]', "fresh@workless.test");
await page.fill('input[type="password"]', "Password123!");
await page.click('button[type="submit"]');
await page.waitForURL(/\/dashboard/, { timeout: 20000 });

/* ---------- 1. connect Slack through the UI ---------- */
await page.goto("http://localhost:3000/dashboard/integrations", { waitUntil: "networkidle" });
await page.waitForTimeout(1200);

const connectBtns = page.getByRole("button", { name: "Connecter", exact: true });
const total = await connectBtns.count();
let opened = false;
for (let i = 0; i < total; i++) {
  await connectBtns.nth(i).click();
  await page.waitForTimeout(500);
  const text = (await page.textContent("body")) || "";
  if (/Connecter Slack|Slack/i.test(text.slice(text.indexOf("Connecter "), text.indexOf("Connecter ") + 80))) {
    opened = true;
    console.log("slack modal at index", i, "::", text.match(/Connecter [A-Za-z]+/)?.[0]);
    break;
  }
  const cancel = page.getByRole("button", { name: "Annuler" });
  if (await cancel.count()) await cancel.first().click();
  await page.waitForTimeout(300);
}
if (!opened) { console.log("slack card not found"); await browser.close(); process.exit(1); }

const urlInput = page.locator("input").last();
await urlInput.fill("https://hooks.slack.com/services/T000/B000/DEMO");
await page.screenshot({ path: `${OUT}/07-modal-slack.png` });

const submit = page.getByRole("button", { name: /^Connecter$/ }).last();
await submit.click();
await page.waitForTimeout(2500);
console.log("toasts:", JSON.stringify(await page.locator("[data-sonner-toast]").allInnerTexts()));
await page.screenshot({ path: `${OUT}/08-integrations-connected.png` });

/* ---------- 2. builder shows the resolved integration ---------- */
await page.goto("http://localhost:3000/dashboard/workflows/3", { waitUntil: "networkidle" });
await page.waitForTimeout(2000);
const nodes = page.locator(".react-flow__node");
console.log("nodes:", await nodes.count());
if (await nodes.count()) {
  await nodes.first().click();
  await page.waitForTimeout(1200);
  const panel = (await page.textContent("body")).replace(/\s+/g, " ");
  console.log("banner:", panel.includes("connectée") ? "PRESENT" : "absent", "|", panel.match(/Intégration [a-z]+ connectée[^.]{0,60}/)?.[0] || "");
  await page.screenshot({ path: `${OUT}/09-builder-banner.png` });
}
console.log("errors:", errors.slice(0, 3));
await browser.close();
