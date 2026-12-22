import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1360, height: 940 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const click = (s) => p.click(s);
  const ask = async (q) => {
    await p.fill("#question", q);
    await click("#askForm button");
    await p.waitForSelector("#reply:not(:empty)");
    return p.innerText("#reply");
  };
  await p.goto(process.env.URL || "http://localhost:4174/");
  await p.waitForSelector("#items .event");
  assert.match(await p.innerText("#coverage"), /96 visual notes/);
  assert.match(await p.innerText("#summary"), /yellow item/);
  await click("#items .event:first-child");
  await p.waitForFunction(() =>
    document.querySelector("#frameModel").textContent.includes("Qwen3-VL"),
  );
  await p.waitForTimeout(250);
  assert.equal(await p.innerText("#frameTitle"), "Frame 42");
  assert.match(await p.innerText("#verdict"), /alert triggered/i);
  await p.keyboard.press("ArrowLeft");
  assert.equal(await p.innerText("#frameTitle"), "Frame 41");
  assert.match(await p.innerText("#assessment"), /3.875 s/);
  await p.keyboard.press("ArrowRight");
  await p.waitForFunction(
    () => document.getElementById("frameTitle").textContent === "Frame 42",
  );
  await p.waitForTimeout(200);
  await p.screenshot({ path: "tmp/review.png" });
  await click("#memoryDetails summary");
  await p.locator("#memory").screenshot({ path: "tmp/story.png" });
  await click("#memoryDetails summary");
  await click("#ask");
  assert.match(await ask("Explain this frame"), /observed for 4 s/);
  assert.match(await ask("What were they holding?"), /yellow item/);
  const id = async () =>
    Number(await p.locator("#reply button").first().getAttribute("data-frame"));
  const before = await id();
  assert.match(await ask("What happened before that?"), /Temporal comparison/);
  assert.equal(await id(), before - 8);
  assert.match(await ask("What triggered the first alert?"), /00:05.125/);
  assert.equal(await id(), 42);
  assert.match(
    await ask("Where did the models disagree?"),
    /Detector comparison/,
  );
  await click("#reply button");
  await click("#save");
  await p.waitForSelector("#toast:not([hidden])");
  await p.reload();
  await p.waitForSelector("#items .event");
  await click("#ask");
  await p.check("#across");
  assert.match(await ask("yellow"), /Residential gate/);
  await click("#reply .savedHit");
  await click("#ask");
  assert.match(await p.innerText("#conversation"), /holding/);
  await click("#chat [data-close]");
  await click("[data-view=evidence]");
  await p.fill("#find", "yellow");
  assert.match(await p.innerText("#results"), /yellow/i);
  await click("[data-view=library]");
  p.once("dialog", (d) => d.accept());
  await click("#saved [data-source=local] button:last-child");
  await p.waitForFunction(
    () => document.querySelectorAll(".saved").length === 6,
  );
  assert.equal(
    await p.evaluate(
      async () =>
        new Promise((r) => {
          const req = indexedDB.open("aerowatch");
          req.onsuccess = () => {
            const c = req.result
              .transaction("frames")
              .objectStore("frames")
              .count();
            c.onsuccess = () => r(c.result);
          };
        }),
    ),
    0,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS visual recall, follow-up, alerts, conflict inspection, saved search, transcript, index and deletion",
  );
} finally {
  await browser.close();
}
