import { runTool, stepLabel } from "./tools.js";
// Plan, act, observe, repeat. The model decides every step. This loop runs its tools,
// keeps the evidence and refuses citations of frames it was never shown.
export async function investigate({
  question,
  history = [],
  context,
  call,
  onStep = () => {},
  signal,
  limit = 7,
}) {
  const { a, run, current } = context;
  const recent = history
    .slice(-3)
    .map((t) => "Q: " + t.q + "\nA: " + t.answer.slice(0, 400))
    .join("\n");
  const messages = [
    {
      role: "user",
      text:
        (recent ? "Earlier in this conversation:\n" + recent + "\n\n" : "") +
        "Recording: " +
        run.name +
        ", frames 1 to " +
        a.frames.length +
        ", " +
        a.frames.at(-1).t.toFixed(1) +
        " s long. " +
        (current ? "The user is looking at frame " + current + ". " : "") +
        "\n\nQuestion: " +
        question,
    },
  ];
  const seen = new Set(history.flatMap((t) => t.refs || []));
  const steps = [],
    done = new Map(),
    extras = { hits: [], change: null };
  let revised = false,
    stuck = false;
  for (let turn = 1; turn <= limit; turn++) {
    signal?.throwIfAborted();
    const reply = await call(
      { mode: "chat", messages, final: stuck || turn === limit },
      signal,
    );
    if (!reply.calls.length) {
      // One chance to fix a draft that rambles, still has to check, or cites frames that
      // no tool returned.
      const invented = framesIn(reply.text).filter((id) => !seen.has(id));
      if (
        !revised &&
        turn < limit - 1 &&
        (invented.length || unfinished(reply.text))
      ) {
        revised = true;
        messages.push(
          { role: "model", text: reply.text, native: reply.native },
          {
            role: "user",
            text: invented.length
              ? "You have not seen frame " +
                invented.join(" or ") +
                ". Use search_footage or look_at_frame to find real evidence before you answer."
              : "That draft is not ready. If something is still unclear, use a tool now, for example look_at_frame with zoom_to. Otherwise give only the final answer in at most three sentences.",
          },
        );
        continue;
      }
      const { text, refs, dropped } = cite(reply.text, seen);
      return {
        answer: text,
        refs,
        dropped,
        steps,
        model: reply.model,
        ...extras,
      };
    }
    messages.push({
      role: "model",
      text: reply.text,
      calls: reply.calls,
      native: reply.native,
    });
    for (const c of reply.calls.slice(0, 4)) {
      signal?.throwIfAborted();
      const key = c.name + JSON.stringify(c.args);
      const step = { name: c.name, label: stepLabel(c.name, c.args) };
      let text, images;
      if (done.has(key)) {
        // Repeating itself means it has nothing new to try, so the next turn must answer.
        stuck = true;
        text = "You already have this result. Use it.";
      } else {
        onStep(step, "start");
        try {
          const out = await runTool(c.name, c.args, context);
          out.frames.forEach((id) => seen.add(id));
          text = JSON.stringify(out.data);
          images = out.images;
          step.preview = out.preview;
          if (out.hits) extras.hits.push(...out.hits);
          if (out.change) extras.change = out.change;
        } catch (e) {
          // The model sees the problem and can correct itself.
          text = JSON.stringify({ error: e.message });
          step.failed = true;
        }
        done.set(key, true);
        steps.push(step);
        onStep(step, "done");
      }
      messages.push({
        role: "tool",
        name: c.name === "invalid" ? "recording_info" : c.name,
        id: c.id,
        text: text.slice(0, 6000),
        ...(images ? { images } : {}),
      });
    }
    // Gemini needs one response for every call it made.
    for (const c of reply.calls.slice(4))
      messages.push({ role: "tool", name: c.name, id: c.id, text: "Skipped." });
  }
}
const framesIn = (text) =>
  [...text.matchAll(/\bframes?\s*#?(\d+)/gi)].map((m) => Number(m[1]));
export const unfinished = (text) =>
  text.split(/\s+/).length > 90 ||
  /\b(?:I|we) (?:should|need to|will|must|can) (?:\w+ )?(?:check|look|verify|use|open|zoom)|\b(?:let me|let's)\b|the user (?:is|has|wants)/i.test(
    text,
  );
const bracket =
  /\s*[[(]\s*((?:frames?\s*)?#?\d+(?:\s*(?:,|and|to|-|–|&)\s*(?:frames?\s*)?#?\d+)*)\s*[\])]/gi;
// Normalises citations to [frame N] and removes any the evidence does not back.
export function cite(raw, seen) {
  const refs = [];
  let dropped = 0;
  const text = raw
    .replace(/\*\*|__|`/g, "")
    .replace(bracket, (whole, body) => {
      const ids = [...body.matchAll(/\d+/g)].map((m) => Number(m[0]));
      // A bare [81] counts only if 81 is a frame it was shown.
      if (
        !/frame/i.test(body) &&
        !(/^\s*\[/.test(whole) && ids.every((id) => seen.has(id)))
      )
        return whole;
      const good = [...new Set(ids)].filter((id) => seen.has(id));
      dropped += ids.length - good.length;
      refs.push(...good);
      return good.map((id) => " [frame " + id + "]").join("");
    })
    .replace(/\bframes?\s+#?(\d+)\s*(\[frame \1\])/gi, "$2")
    // The same evidence for consecutive claims is cited once, after the last of them.
    .replace(/ (\[frame \d+\])(?=[^[]*\1)/g, "")
    .replace(/(?<!\[)\bframe\s+#?(\d+)\b/gi, (whole, id) => {
      if (!seen.has(Number(id))) return "that moment";
      refs.push(Number(id));
      return whole;
    })
    .trim();
  return { text, refs: [...new Set(refs)], dropped };
}
