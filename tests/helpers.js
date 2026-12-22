import { chromium } from "playwright";
export const url = process.env.URL || "http://localhost:4174/";
// Opens the real page with a scripted model behind the API, so results never depend on one.
export async function start({
  replies = [],
  ready = true,
  delay = 0,
  size,
} = {}) {
  const browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({
    viewport: size || { width: 1440, height: 900 },
  });
  const errors = [],
    requests = [];
  const model = { replies, ready, delay, status: 200 };
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/config", (r) =>
    r.fulfill({
      json: { type: "ollama", model: "test-model", ready: model.ready },
    }),
  );
  await page.route("**/api/agent", async (r) => {
    const body = r.request().postDataJSON();
    requests.push(body);
    if (model.delay) await new Promise((d) => setTimeout(d, model.delay));
    if (model.status !== 200)
      return r
        .fulfill({ status: model.status, json: { error: "Model down." } })
        .catch(() => {});
    const reply =
      body.mode === "chat"
        ? model.replies.shift() || { text: "Nothing else." }
        : {
            text:
              body.mode === "note"
                ? "One person walks by a gate."
                : "A person walks by a gate.",
          };
    await r
      .fulfill({ json: { text: "", calls: [], model: "test-model", ...reply } })
      .catch(() => {});
  });
  return { browser, page, errors, requests, model };
}
export const use = (name, args = {}) => ({ calls: [{ name, args }] });
