import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
await mkdir("tmp", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const url = process.env.URL || "http://localhost:4174/";
const page = await browser.newPage({ viewport: { width: 1420, height: 980 } });
const errors = [];
page.on("pageerror", (e) => {
  console.log(e);
  errors.push(e.message);
});
page.on("console", (m) => {
  if (m.type() === "error") console.log(m.text().slice(0, 200));
});
const click = (s) => page.locator(s).click();
const wait = async (s) => page.waitForSelector(s, { timeout: 50000 });
try {
  await page.goto(url + "?clip=lot", { waitUntil: "domcontentloaded" });
  await wait("#items .event");
  await page.waitForFunction(
    () => document.querySelector("video").readyState >= 2,
  );
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await page.screenshot({ path: "tmp/screen.png", fullPage: true });
  assert.equal(await page.locator(".event").count(), 3);
  await click("#items .event:first-child");
  await page.waitForFunction(() =>
    document.querySelector("#frameNo").textContent.includes("0121"),
  );
  await click("#forward");
  await page.waitForFunction(() =>
    document.querySelector("#frameNo").textContent.includes("0122"),
  );
  await click("#ask");
  await click("#prompts button:nth-child(2)");
  assert.match(await page.innerText("#reply"), /503 frames/);
  await click("#reply button:first-child");
  await click("[data-view=evidence]");
  await page.selectOption("#kind", "car");
  await page.fill("#from", "10");
  await page.fill("#to", "11");
  assert.match(await page.innerText("#total"), /25 frames/);
  const download = page.waitForEvent("download");
  await click("#csv");
  assert.equal((await download).suggestedFilename(), "frames.csv");
  await click("#results button:first-child");
  await click("#edit");
  const box = await page.locator("#overlay").boundingBox();
  await page.mouse.move(box.x + 30, box.y + 70);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 25, box.y + box.height - 20, {
    steps: 5,
  });
  await page.mouse.up();
  await click("#settings");
  await page.fill("#dwell", "2");
  await click("#ruleForm .primary");
  assert.match(await page.innerText("#zoneText"), /2 s dwell/);
  await page.setViewportSize({ width: 390, height: 840 });
  for (const view of ["evidence", "library", "review"]) {
    await click("[data-view=" + view + "]");
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      view,
    );
  }
  await page.waitForTimeout(4500);
  await page.screenshot({ path: "tmp/phone.png", fullPage: true });
  console.log(
    "PASS sample video, alert seek, frame stepping, questions, filtering, CSV export, zone drawing, mobile",
  );
  if (!process.env.SMOKE) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await click("#upload");
    await page.setInputFiles("#file", {
      name: "broken.mp4",
      mimeType: "video/mp4",
      buffer: Buffer.from("broken"),
    });
    await click("#importForm .primary");
    await page.waitForFunction(
      () =>
        document.querySelector("#toast").textContent.includes("MP4") &&
        document.querySelector("#name").textContent.includes("North"),
    );
    await click("#upload");
    await page.selectOption("#camera", "drone");
    await page.selectOption("#autoRead", "");
    await page.setInputFiles("#file", process.env.CLIP || "tests/approach.mp4");
    await page.setInputFiles("#sensor", {
      name: "flight.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "seconds,latitude,longitude,altitude_m,battery_pct\n0,20,-100,28,18",
      ),
    });
    await click("#importForm .primary");
    await page.waitForTimeout(2000);
    console.log(
      await page.innerText("#name"),
      await page.innerText("#state"),
      await page.innerText("#toast"),
    );
    await page.waitForFunction(
      () =>
        document.querySelector("#status").textContent === "Indexed" &&
        !document.querySelector("#name").textContent.includes("North"),
      null,
      { timeout: 60000 },
    );
    console.log(
      await page.innerText("#counts"),
      await page.innerText("#summary"),
    );
    assert.ok(
      (await page.innerText("#counts")).includes(process.env.COUNT || "16"),
    );
    assert.match(await page.innerText("#items"), /Low battery/);
    await click("#save");
    await page.waitForFunction(() =>
      document.querySelector("#toast").textContent.includes("saved"),
    );
    await page.reload();
    await wait("#items .event");
    await click("[data-view=library]");
    await wait("#saved .saved:nth-child(7)");
    await click("#historyForm button");
    await wait("#prior button");
    assert.match(await page.innerText("#prior"), /frames/);
    await click("#saved .saved:nth-child(7) button:first-child");
    await wait("#items .event");
    assert.match(await page.innerText("#items"), /Low battery/);
    await click("[data-view=library]");
    page.once("dialog", (dialog) => dialog.accept());
    await click("#saved .saved:nth-child(7) button:last-child");
    await page.waitForFunction(
      () => document.querySelectorAll(".saved").length === 6,
    );
    console.log(
      "PASS H.264 decode, inference, telemetry, local persistence, delete",
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
