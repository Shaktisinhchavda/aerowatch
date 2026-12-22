import assert from "node:assert/strict";
import { start, url } from "./helpers.js";
const { browser, page, errors, requests } = await start();
const text = (s) => page.innerText(s);
try {
  await page.goto(url + "?clip=door");
  await page.waitForSelector(".alert");
  assert.equal(await page.locator(".alert").count(), 1);
  assert.doesNotMatch(await text("body"), /simulator|write your own/i);
  await page.click("[data-panel=frame]");
  await page.click("#pins button:first-child");
  await page.waitForFunction(() => items.innerText.includes("58 of 96"));
  await page.click("#forward");
  await page.waitForFunction(() => items.innerText.includes("59 of 96"));
  assert.equal(await page.locator("#sources [data-clip]").count(), 3);

  await page.click("[data-view=search]");
  await page.selectOption("#kind", "person");
  await page.fill("#from", "6");
  await page.fill("#to", "7");
  assert.match(await text("#total"), /^8 matching frames/);
  const saved = page.waitForEvent("download");
  await page.click("#csv");
  assert.equal((await saved).suggestedFilename(), "frames.csv");
  await page.click("#results .card");
  await page.waitForSelector("#review:not([hidden])");

  await page.click("#edit");
  const box = await page.locator("#overlay").boundingBox();
  await page.mouse.move(box.x + 60, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 60, box.y + box.height - 40, {
    steps: 5,
  });
  await page.mouse.up();
  await page.click("#settings");
  await page.fill("#dwell", "1");
  await page.click("#ruleForm .primary");
  assert.ok((await page.locator(".alert").count()) >= 1);

  await page.setViewportSize({ width: 390, height: 840 });
  for (const view of ["search", "library", "review"]) {
    await page.click(`[data-view=${view}]`);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      view + " fits a phone",
    );
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  console.log(
    "PASS alerts, frame stepping, search, CSV, watch zone, rules, phone layout",
  );

  // A broken file leaves the open recording in place.
  await page.click("#upload");
  await page.setInputFiles("#file", {
    name: "broken.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from("broken"),
  });
  await page.click("#importForm .primary");
  await page.waitForFunction(
    () =>
      toast.innerText.includes("MP4") &&
      document.querySelector("#name").innerText.includes("Front"),
  );

  // Real decoding and detection, then key frame notes and a summary.
  await page.click("#upload");
  await page.setInputFiles("#file", "tests/approach.mp4");
  await page.setInputFiles("#sensor", {
    name: "flight.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "seconds,latitude,longitude,altitude_m,battery_pct\n0,20,-100,28,18",
    ),
  });
  await page.click("#importForm .primary");
  await page.waitForFunction(
    () => briefText.innerText === "A person walks by a gate.",
    null,
    { timeout: 60000 },
  );
  assert.match(await text("#meta"), /16 frames/);
  assert.match(await text("#items"), /Low battery/);
  const notes = requests.filter((r) => r.mode === "note").length;
  assert.ok(notes >= 1 && notes < 16, "only key frames are described");
  await page.click("#save");
  await page.waitForFunction(() => toast.innerText.includes("Saved"));
  await page.reload();
  await page.waitForSelector(".alert");
  await page.click("[data-view=library]");
  await page.waitForSelector("#saved .card");
  await page.fill("#historyWords", "person gate");
  await page.click("#historyForm button");
  await page.waitForSelector("#prior .event");
  await page.click("#saved .card > button:first-child");
  await page.waitForFunction(
    () => document.querySelector("#name").innerText === "approach",
  );
  assert.equal(await text("#briefText"), "A person walks by a gate.");
  await page.click("[data-view=library]");
  page.once("dialog", (d) => d.accept());
  await page.click("#saved .delete");
  await page.waitForFunction(() => !document.querySelector("#saved .card"));
  assert.deepEqual(errors, []);
  console.log(
    "PASS upload, decoding, detection, key frame notes, save, reopen, library search, delete",
  );
} finally {
  await browser.close();
}
