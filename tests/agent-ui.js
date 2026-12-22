import assert from "node:assert/strict";
import { start, url, use } from "./helpers.js";
const { browser, page, errors, requests, model } = await start();
const ask = async (q) => {
  await page.fill("#question", q);
  await page.press("#question", "Enter");
};
const text = (s) => page.innerText(s);
try {
  await page.goto(url + "?clip=door");
  await page.waitForSelector("#starters button");
  assert.match(await text("#engineState"), /Online/);

  // A full investigation: tools, a real image, a clickable citation.
  model.replies = [
    use("list_alerts"),
    use("look_at_frame", { frame: 58 }),
    {
      text: "A person with a red bag stood at the door [frame 58], then left [frame 3000].",
    },
    {
      text: "A person with a red bag stood at the door [frame 58], then left [frame 3000].",
    },
  ];
  await page.click("#starters button");
  await page.waitForSelector(".answer");
  assert.equal(requests.length, 4, "an unsupported citation is sent back once");
  const image = requests[2].messages.at(-1).images[0];
  assert.ok(
    image.startsWith("/9j/") && image.length > 5000,
    "the model receives a real frame",
  );
  assert.equal(await page.locator(".answer .cite").count(), 1);
  assert.doesNotMatch(await text(".answer"), /3000/);
  assert.match(await text(".steps summary"), /2 steps/);
  assert.doesNotMatch(await text(".turn"), /^0$/m);
  await page.click("#back");
  await page.click(".answer .cite");
  await page.click("[data-panel=frame]");
  assert.match(await text("#items"), /58 of 96/);

  // Rule changes wait for approval.
  model.replies = [
    use("propose_rules", { presence_seconds: 2 }),
    { text: "I prepared it for you." },
  ];
  await ask("Alert me after 2 seconds");
  await page.waitForSelector(".change .primary");
  await page.click("#settings");
  assert.equal(await page.inputValue("#dwell"), "4");
  await page.click("#rules [data-close]");
  await page.click(".change .primary");
  await page.waitForSelector(".change:has-text('applied')");
  await page.click("#settings");
  assert.equal(await page.inputValue("#dwell"), "2");
  await page.click("#rules [data-close]");

  // An investigation from an alert is kept with that alert.
  model.replies = [
    { text: "They waited at the door. A delivery is plausible." },
  ];
  await page.click(".investigate");
  await page.waitForSelector(".assessment");
  assert.match(await text(".assessment"), /plausible/);
  await page.selectOption(".alertActions select", "Reviewed");
  assert.match(await text(".alertHead"), /Reviewed/);

  // Failure, retry and stop.
  model.status = 502;
  await ask("Anything else?");
  await page.waitForSelector(".failure");
  assert.match(await text(".failure"), /Model down/);
  model.status = 200;
  model.replies = [{ text: "All quiet." }];
  await page.click(".failure button");
  await page.waitForSelector(".answer:has-text('All quiet')");
  model.delay = 3000;
  await ask("Slow one");
  await page.waitForSelector("#send[title=Stop]");
  await page.dblclick("#send");
  await page.waitForSelector("#send[title=Send]");
  assert.equal(await page.locator(".asked:has-text('Slow one')").count(), 0);
  assert.equal(await page.inputValue("#question"), "Slow one");

  // Stop survives a repaint of the page.
  await page.waitForTimeout(500);
  await ask("Slow again");
  await page.click("#settings");
  await page.click("#ruleForm .primary");
  await page.waitForSelector("#rules", { state: "hidden" });
  assert.equal(await page.getAttribute("#send", "title"), "Stop");
  assert.equal(await page.locator("#thread .live").count(), 1);
  await page.click("#send");
  assert.equal(await page.getAttribute("#send", "title"), "Send");
  model.delay = 0;

  // Stop works at once while a video frame is still loading.
  await page.evaluate(() => {
    const real = Object.getOwnPropertyDescriptor(
      HTMLMediaElement.prototype,
      "currentTime",
    );
    window.unfreeze = () =>
      Object.defineProperty(HTMLMediaElement.prototype, "currentTime", real);
    Object.defineProperty(HTMLMediaElement.prototype, "currentTime", {
      ...real,
      set() {},
    });
  });
  model.replies = [use("look_at_frame", { frame: 20 })];
  await page.waitForTimeout(500);
  await ask("Stuck frame");
  await page.waitForSelector("#thread .steps li:has-text('frame 20')");
  await page.click("#send");
  assert.equal(await page.getAttribute("#send", "title"), "Send");
  await page.evaluate(() => window.unfreeze());
  await page.fill("#question", "");

  // Text from the model is never treated as markup.
  model.replies = [{ text: "<img src=x onerror=alert(1)> done" }];
  await page.waitForTimeout(500);
  await ask("Markup?");
  await page.waitForSelector(".answer:has-text('done')");
  assert.equal(await page.locator(".answer img").count(), 0);

  // Offline: the product still works and says what is missing.
  model.ready = false;
  await page.goto(url + "?clip=van");
  await page.waitForSelector("#offline:not([hidden])");
  assert.ok(await page.isDisabled("#question"));
  assert.ok(await page.locator(".event").count());
  model.ready = true;
  await page.click("#reconnect");
  await page.waitForSelector("#starters button");
  assert.deepEqual(errors, []);
  console.log(
    "PASS agent loop, citations, rule approval, alert assessment, failure, stop, offline",
  );
} finally {
  await browser.close();
}
