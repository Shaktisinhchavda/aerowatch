import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 940 } });
  p.on("pageerror", console.error);
  await p.goto(process.env.URL || "http://127.0.0.1:4175/");
  await p.waitForFunction(() =>
    document.getElementById("engineMode").textContent.includes("Ollama"),
  );
  await p.click("#items .event");
  await p.click("#ask");
  for (const q of [
    "Why did the alert trigger at frame 42?",
    "What were they holding?",
    "What happened one second before that?",
  ]) {
    await p.fill("#question", q);
    await p.click("#askForm button");
    await p.waitForFunction(
      () => !document.querySelector("#askForm button").disabled,
      null,
      { timeout: 170000 },
    );
    const reason = await p.innerText("#reply");
    if (q.startsWith("Why")) assert.match(reason, /4\s*s|four seconds/i);
    assert.match(reason, /qwen3-vl:4b/);
    if (q.startsWith("What happened")) {
      assert.match(reason, /#35 /);
      assert.match(reason, /yellow|gate|hold|lift/i);
      assert.doesNotMatch(reason, /#27 /);
    }
    console.log(q, await p.innerText("#reason"), await p.innerText("#reply"));
    assert.ok((await p.locator("#reply button").count()) > 0);
  }
  await p.click("#look");
  await p.waitForSelector("#imageAnswer button", { timeout: 160000 });
  console.log(await p.innerText("#imageAnswer"));
  await p.screenshot({ path: "tmp/local-qa.png" });
  for (let n = 0; n < 2; n++) {
    await p.click("#caseAnalyze");
    await p.waitForFunction(
      () =>
        document
          .getElementById("caseModel")
          .textContent.includes("generated here") &&
        document.getElementById("caseAnalyze").textContent === "Reassess",
      null,
      { timeout: 155000 },
    );
    assert.match(await p.innerText("#caseAnswer"), /yellow|gate/i);
  }
  console.log("PASS two consecutive live incident reviews");
} finally {
  await b.close();
}
