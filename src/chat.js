import { $, h, notify } from "./dom.js";
import { engine, connect, patient } from "./provider.js";
import { investigate } from "./analyst.js";
import { clock } from "./agent.js";
import { thumb } from "./frames.js";
// The analyst panel. `app` gives access to the open recording without importing the page.
// job and live belong to the question being answered, until it ends or is stopped.
let app,
  job,
  live,
  stopped = -Infinity;
const icon = (name) => h("i", { "data-lucide": name });
export function setupChat(controls) {
  app = controls;
  $("askForm").onsubmit = (e) => {
    e.preventDefault();
    if (job) {
      const asked = live.querySelector(".asked").textContent;
      stop();
      stopped = performance.now();
      if (!$("question").value) $("question").value = asked;
      return;
    }
    // The second click of a double click must not send the question again.
    if (performance.now() - stopped < 500) return;
    const q = $("question").value.trim();
    if (!q) return;
    $("question").value = "";
    ask(q);
  };
  $("question").onkeydown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!job) $("askForm").requestSubmit();
    }
  };
  $("clearChat").onclick = () => {
    stop();
    app.run().turns = [];
    paintChat();
  };
  $("reconnect").onclick = async () => {
    $("reconnect").disabled = true;
    await connect();
    $("reconnect").disabled = false;
    paintChat();
    if (!engine.ready) notify("Still offline.");
  };
}
// The page is free again at once, even if a frame or a reply is still on its way.
export function stop() {
  if (!job) return;
  job.abort();
  job = live = null;
  paintChat();
}
const chip = (id, a) =>
  a.frames[id - 1] &&
  h(
    "button",
    {
      class: "cite",
      type: "button",
      data: { frame: id },
      title: "Open frame " + id,
    },
    clock(a.frames[id - 1].t).slice(0, 7),
  );
// Citations become buttons in place, so each claim opens its own evidence.
export function answerNodes(text, a, refs) {
  return text.split(/(\[frame \d+\]|\bframe \d+\b)/i).map((part) => {
    const id = Number(part.match(/^\[?frame (\d+)\]?$/i)?.[1]);
    return (id && refs.includes(id) && chip(id, a)) || part;
  });
}
function stepNode(step, live) {
  const row = h(
    "li",
    { class: live ? "live" : step.failed ? "failed" : "" },
    icon(live ? "loader" : step.failed ? "circle-alert" : "check"),
    h("span", {}, step.label),
  );
  if (step.preview) {
    const f = app.a().frames[step.preview.frame - 1];
    if (f) {
      const canvas = h("canvas", { width: 160, height: 90 });
      thumb(canvas, f.t, step.preview.rect);
      row.append(
        h(
          "button",
          {
            type: "button",
            class: "peek",
            data: { frame: f.id },
            title: "Open frame " + f.id,
          },
          canvas,
        ),
      );
    }
  }
  return row;
}
function turnNode(turn) {
  const a = app.a();
  const looked = turn.steps.length;
  return h(
    "article",
    { class: "turn" },
    h("p", { class: "asked" }, turn.q),
    !!looked &&
      h(
        "details",
        { class: "steps" },
        h(
          "summary",
          {},
          "Investigated in " + looked + (looked === 1 ? " step" : " steps"),
        ),
        h(
          "ol",
          {},
          turn.steps.map((s) => stepNode(s)),
        ),
      ),
    h("div", { class: "answer" }, answerNodes(turn.answer, a, turn.refs)),
    turn.change && changeNode(turn),
    !!turn.hits?.length &&
      h(
        "div",
        { class: "hits" },
        turn.hits.map((hit) =>
          h(
            "button",
            { type: "button", onclick: () => app.openSaved(hit.key, hit.id) },
            hit.name + " · " + clock(hit.t).slice(0, 5),
          ),
        ),
      ),
  );
}
const describeChange = (c) =>
  [
    c.dwell && "Alert after " + c.dwell + " s in the watch zone",
    c.restricted === true && "Alert whenever a person enters the zone",
    c.restricted === false && "Stop alerting on every entry",
    c.startTime && "Recording started at " + c.startTime + ", night alerts on",
    c.threshold &&
      "Detection confidence " + Math.round(c.threshold * 100) + "%",
  ]
    .filter(Boolean)
    .join(". ") + ".";
function changeNode(turn) {
  return h(
    "div",
    { class: "change" },
    h("b", {}, turn.applied ? "Rule change applied" : "Suggested rule change"),
    h("p", {}, describeChange(turn.change)),
    !turn.applied &&
      h(
        "button",
        {
          type: "button",
          class: "primary",
          onclick: () => {
            turn.applied = true;
            app.applyRules(turn.change);
            paintChat();
          },
        },
        "Apply",
      ),
  );
}
function suggestions() {
  const a = app.a();
  const has = (k) => a.tracks.some((t) => t.kind === k && t.hits >= 3);
  return [
    "What happened in this recording?",
    a.alerts.length &&
      "Why was the first alert raised, and does it need action?",
    has("person") && "What are the people doing or carrying?",
    has("car") && "How many vehicles were there, and did any leave?",
    !a.alerts.length && "Is there anything I should check?",
  ]
    .filter(Boolean)
    .slice(0, 4);
}
export function paintChat() {
  const run = app.run(),
    a = app.a();
  if (!run) return;
  const online = engine.ready;
  $("engineState").textContent = online ? "Online" : "Offline";
  $("engineState").classList.toggle("online", online);
  $("offline").hidden = online;
  $("privacy").textContent =
    engine.type === "gemini"
      ? "Questions and the frames the analyst opens are processed by Google Gemini. The video stays in your browser."
      : engine.ready
        ? "Runs on " + engine.model + " on this computer."
        : "";
  const turns = (run.turns ??= []);
  // The page can repaint while the agent works. Its steps and Stop have to survive that.
  $("thread").replaceChildren(...turns.map(turnNode), ...(job ? [live] : []));
  $("clearChat").hidden = !turns.length;
  $("starters").hidden = !!job || !!turns.length || !online || !a.frames.length;
  $("starters").replaceChildren(
    ...suggestions().map((q) =>
      h("button", { type: "button", onclick: () => ask(q) }, q),
    ),
  );
  $("question").disabled = !online || app.busy();
  $("send").disabled = !job && (!online || app.busy());
  $("send").replaceChildren(icon(job ? "square" : "arrow-up"));
  $("send").title = job ? "Stop" : "Send";
  app.icons();
  bottom();
}
const bottom = () =>
  requestAnimationFrame(
    () => ($("scroll").scrollTop = $("scroll").scrollHeight),
  );
export async function ask(question, onAnswer) {
  if (job || app.busy()) return;
  app.showAnalyst();
  if (!engine.ready) return notify("The analyst is offline.");
  const run = app.run(),
    a = app.a();
  const mine = (job = new AbortController());
  $("starters").hidden = true;
  const list = h("ol", {});
  const thinking = h(
    "li",
    { class: "live" },
    icon("loader"),
    h("span", {}, "Thinking"),
  );
  list.append(thinking);
  const turn = (live = h(
    "article",
    { class: "turn" },
    h("p", { class: "asked" }, question),
    h("div", { class: "steps open" }, list),
  ));
  $("thread").append(turn);
  $("send").replaceChildren(icon("square"));
  $("send").title = "Stop";
  app.icons();
  bottom();
  let row;
  try {
    const result = await investigate({
      question,
      history: run.turns,
      context: app.context(),
      call: (body, signal) =>
        patient(body, signal, (seconds) => {
          if (mine !== job) return;
          thinking.hidden = false;
          thinking.querySelector("span").textContent = seconds
            ? "Request limit reached. Continuing in " + seconds + " s"
            : "Thinking";
        }),
      signal: mine.signal,
      onStep(step, phase) {
        if (mine !== job) return;
        const next = stepNode(step, phase === "start");
        if (phase === "start") thinking.before((row = next));
        else row.replaceWith(next);
        thinking.hidden = phase === "start";
        app.icons();
        bottom();
      },
    });
    if (mine !== job) return;
    run.turns.push({ q: question, ...result });
    run.turns = run.turns.slice(-20);
    onAnswer?.(result);
  } catch (e) {
    if (mine !== job) return;
    turn.append(
      h(
        "div",
        { class: "failure" },
        h("p", {}, e.message),
        h(
          "button",
          {
            type: "button",
            onclick: () => {
              turn.remove();
              ask(question, onAnswer);
            },
          },
          "Try again",
        ),
      ),
    );
    turn.querySelector(".steps").remove();
    job = live = null;
    $("send").replaceChildren(icon("arrow-up"));
    $("send").title = "Send";
    app.icons();
    return bottom();
  } finally {
    if (mine === job) job = live = null;
  }
  paintChat();
}
