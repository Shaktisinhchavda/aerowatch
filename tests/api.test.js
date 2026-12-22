import test from "node:test";
import assert from "node:assert/strict";
import { infer, provider, makeApi } from "../analyst-api.js";
import { createServer } from "node:http";
const record = {
  question: "Why did the gate alert trigger?",
  evidence: [
    { id: 42, t: 5.125, observation: "Person in zone for 4 seconds." },
  ],
};
const answer = { answer: "The watch zone threshold was reached.", refs: [42] };
const gemini = { GEMINI_API_KEY: "test-placeholder" };
test("Ollama receives a grounded prompt and returns a matching reference", async () => {
  const result = await infer(record, {}, async (url, init) => {
    assert.match(url, /^http:\/\/127\.0\.0\.1:11434/);
    const payload = JSON.parse(init.body);
    assert.equal(payload.model, provider({}).model);
    assert.match(payload.prompt, /4 seconds/);
    return Response.json({ response: JSON.stringify(answer) });
  });
  assert.deepEqual(result.refs, [42]);
});
test("Gemini stays off until consent, then receives only the supplied records", async () => {
  await assert.rejects(
    infer(record, gemini, () => assert.fail("no request")),
    (e) => e.status === 403,
  );
  const output = await infer(
    { ...record, cloudConsent: true },
    gemini,
    async (url, opts) => {
      assert.ok(!url.includes(gemini.GEMINI_API_KEY));
      assert.equal(opts.headers["x-goog-api-key"], gemini.GEMINI_API_KEY);
      assert.ok(!opts.body.includes(gemini.GEMINI_API_KEY));
      assert.equal(JSON.parse(opts.body).contents[0].parts.length, 1);
      return Response.json({
        candidates: [
          { content: { parts: [{ text: JSON.stringify(answer) }] } },
        ],
      });
    },
  );
  assert.equal(output.model, provider(gemini).model);
});
test("A model cannot cite unknown frames or substitute missing evidence", async () => {
  for (const bad of [
    { ...answer, refs: [999] },
    { ...answer, refs: [] },
    { ...answer, answer: "Review frame 99." },
  ]) {
    await assert.rejects(
      infer(record, {}, async () =>
        Response.json({ response: JSON.stringify(bad) }),
      ),
      (e) => e.status === 422,
    );
  }
  await assert.rejects(
    infer({ ...record, evidence: [] }, {}),
    (e) => e.status === 400,
  );
});
test("Gemini quota errors are recoverable and never echo provider payloads", async () => {
  await assert.rejects(
    infer(
      { ...record, cloudConsent: true },
      gemini,
      async () => new Response("secret", { status: 429 }),
    ),
    (e) => e.status === 429 && !e.message.includes("secret"),
  );
});
test("Only a single JPEG frame is sent for direct image questions", async () => {
  const result = await infer(
    { ...record, image: "/9j/AAAA" },
    {},
    async (url, opt) => {
      assert.deepEqual(JSON.parse(opt.body).images, ["/9j/AAAA"]);
      return Response.json({
        response: JSON.stringify({ ...answer, refs: [] }),
      });
    },
  );
  assert.deepEqual(result.refs, [42]);
});
test("Config and request errors never return the API key", async () => {
  const api = makeApi(gemini, async () => {
    throw Error(gemini.GEMINI_API_KEY);
  });
  const server = createServer((req, res) => api(req, res, () => res.end()));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const base = "http://127.0.0.1:" + server.address().port + "/api/";
    assert.deepEqual(
      await (await fetch(base + "config")).json(),
      provider(gemini),
    );
    for (const origin of ["https://outside.example", base]) {
      const r = await fetch(base + "analyze", {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify({ ...record, cloudConsent: true }),
      });
      assert.equal(r.status, origin === base ? 503 : 403);
      assert.ok(!(await r.text()).includes(gemini.GEMINI_API_KEY));
    }
  } finally {
    server.close();
  }
});

import { planQA } from "../src/language.js";
test("resolve time once and keep measured alert answers authoritative", () => {
  const ctx = {
    recent: ["earlier"],
    evidence: [{ id: 35, observation: "gate" }, { id: 27 }],
  };
  const result = { tool: "Temporal comparison", refs: [35] };
  const plan = planQA("One second before that?", result, ctx);
  assert.deepEqual(plan.input.evidence, [ctx.evidence[0]]);
  assert.deepEqual(plan.input.recent, []);
  assert.doesNotMatch(plan.imageQuestion, /before/);
  const alert = planQA(
    "Why did the alert trigger?",
    { tool: "Rules", refs: [35], text: "4 seconds in zone" },
    ctx,
  );
  assert.equal(alert.input.question, "Why did the alert trigger?");
  assert.match(alert.input.lookup.record, /4 seconds/);
  assert.deepEqual(alert.input.recent, ctx.recent);
});

import { citedFrames } from "../src/language.js";
test("Track identifiers are distinct from source frames", () => {
  assert.deepEqual(
    citedFrames("Person #2 and track #4 appear in frame 42 and #51."),
    [42, 51],
  );
});
