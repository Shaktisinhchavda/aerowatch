import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage();
  await p.addInitScript(() => {
    const NativeWorker = window.Worker;
    window.requests = [];
    window.Worker = class {
      constructor(url, ...options) {
        if (!url.toString().includes("reader"))
          return new NativeWorker(url, ...options);
      }
      postMessage({ input }) {
        window.requests.push(input);
        queueMicrotask(() =>
          this.onmessage({
            data: {
              text:
                window.requests.length === 1
                  ? "The person stayed four seconds."
                  : "A yellow object.",
            },
          }),
        );
      }
      terminate() {}
    };
  });
  await p.goto(process.env.URL || "http://localhost:4174/");
  await p.click("#items .event");
  await p.click("#ask");
  const ask = async (q) => {
    await p.fill("#question", q);
    await p.click("#askForm button");
  };
  await ask("Why did the alert trigger at frame 42?");
  await p.click("#reason button");
  await p.waitForSelector("#reply button");
  assert.match(await p.innerText("#reply"), /SmolVLM.*answer/);
  await ask("What were they holding?");
  await p.waitForFunction(() =>
    document.querySelector("#reply").textContent.includes("A yellow object."),
  );
  const [first, second] = await p.evaluate(() => window.requests);
  assert.equal(first.evidence[0].id, 42);
  assert.match(first.lookup.record, /4 s/);
  assert.equal(second.recent[0].answer, "The person stayed four seconds.");
  assert.equal(second.question, "What were they holding?");
  console.log(
    "PASS browser chat activation, alert retrieval and generated follow-up context (mock worker)",
  );
} finally {
  await b.close();
}
