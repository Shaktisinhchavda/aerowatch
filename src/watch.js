import { citedFrames } from "./language.js";
import { enabled, provider, imageQuery } from "./provider.js";
import { chapters, assess } from "./memory.js";
import { clock } from "./agent.js";
const $ = (id) => document.getElementById(id);
export function paintMemory(a, run, busy) {
  $("memory").hidden = !!run.sim;
  if (run.sim) return;
  const n = run.raw.filter((f) => f.note).length;
  $("coverage").textContent =
    n + " visual notes · " + a.frames.length + " indexed frames";
  $("readFrames").disabled = busy || !a.frames.length;
  if (busy) return;
  const plan = assess(a);
  const decision = $("decision");
  decision.textContent = plan.text;
  for (const [label, id] of [
    ["Open evidence", plan.focus],
    ["Check disagreement", plan.conflict],
  ]) {
    if (!id) continue;
    const b = document.createElement("button");
    b.textContent = label + " #" + id;
    b.dataset.frame = id;
    decision.append(b);
  }
  const list = $("chapters");
  list.replaceChildren();
  for (const c of chapters(a)) {
    const card = document.createElement("button");
    card.dataset.frame = c.id;
    const top = document.createElement("b"),
      body = document.createElement("span"),
      info = document.createElement("small");
    top.textContent = clock(a.frames[c.id - 1].t) + " · #" + c.id;
    body.textContent = c.text;
    info.textContent =
      "Peak people " + c.peak + (c.alerts ? " · " + c.alerts + " alerts" : "");
    card.classList.toggle("flagged", c.alerts > 0);
    card.append(top, body, info);
    list.append(card);
  }
}
function waitEvent(node, type, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => end(Error("Video seek timed out.")), 20000);
    const success = () => end(),
      fail = () => end(Error("Frame unavailable."));
    function end(error) {
      clearTimeout(timer);
      node.removeEventListener(type, success);
      node.removeEventListener("error", fail);
      signal.removeEventListener("abort", fail);
      error ? reject(error) : resolve();
    }
    node.addEventListener(type, success);
    node.addEventListener("error", fail);
    signal.addEventListener("abort", fail);
  });
}
let idleWorker, releaseTimer;
export async function inspect(source, frames, mode, signal, update, question) {
  const useAPI = enabled() && (provider.type === "ollama" || !!question);
  const worker = useAPI ? null : takeWorker();
  let completed = false;
  const clip = document.createElement("video");
  clip.muted = true;
  clip.preload = "auto";
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  let last = -Infinity;
  const targets = frames.filter((f, i) => {
    if (
      mode === "current" ||
      mode === "all" ||
      f.t - last >= 1 ||
      i === frames.length - 1
    ) {
      last = f.t;
      return true;
    }
    return false;
  });
  try {
    const ready = waitEvent(clip, "loadedmetadata", signal);
    clip.src = source;
    await ready;
    const scale = Math.min(
      1,
      512 / Math.max(clip.videoWidth, clip.videoHeight),
    );
    canvas.width = clip.videoWidth * scale;
    canvas.height = clip.videoHeight * scale;
    for (const [index, f] of targets.entries()) {
      signal.throwIfAborted();
      const sought = waitEvent(clip, "seeked", signal);
      clip.currentTime = f.t + 0.0001;
      await sought;
      ctx.drawImage(clip, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((r) =>
        canvas.toBlob(r, "image/jpeg", 0.92),
      );
      signal.throwIfAborted();
      const status =
        "Reading " + (index + 1) + " / " + targets.length + " · frame " + f.id;
      update(status);
      const note = useAPI
        ? await imageQuery(blob, f, question, signal)
        : await runWorker(worker, { blob, question }, signal, update);
      if (!signal.aborted) update(status, f.id, note);
    }
    completed = true;
  } finally {
    releaseWorker(worker, completed, signal);
    clip.removeAttribute("src");
    clip.load();
  }
}

function takeWorker() {
  const worker =
    idleWorker ??
    new Worker(new URL("./reader.js", import.meta.url), {
      type: "module",
    });
  if (worker) {
    clearTimeout(releaseTimer);
    idleWorker = null;
  }
  return worker;
}
function releaseWorker(worker, completed, signal) {
  if (worker && completed && !signal.aborted && !idleWorker) {
    worker.onmessage = worker.onerror = null;
    idleWorker = worker;
    releaseTimer = setTimeout(() => {
      worker.terminate();
      idleWorker = null;
    }, 180000);
  } else worker?.terminate();
}
function runWorker(worker, payload, signal, update) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => cleanup(Error("Model timed out. Check the download and retry.")),
      600000,
    );
    const cancel = () => cleanup(Error("Stopped"));
    function cleanup(error, text) {
      clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
      error ? reject(error) : resolve(text);
    }
    signal.addEventListener("abort", cancel);
    worker.onerror = (e) => cleanup(Error(e.message || "Worker failed"));
    worker.onmessage = ({ data }) => {
      if (data.status) return update(data.status);
      if (data.progress)
        return update("Loading SmolVLM · " + data.progress.split("/").pop());
      if (!data.text) return cleanup(Error(data.error || "Empty response"));
      cleanup(null, data.text);
    };
    worker.postMessage({
      base: new URL("./", location.href).href,
      ...payload,
    });
  });
}
export async function browserAnswer(input, signal, update) {
  const worker = takeWorker();
  let completed = false;
  try {
    const answer = await runWorker(worker, { input }, signal, update);
    completed = true;
    const refs = input.evidence.map((f) => f.id);
    const cited = citedFrames(answer);
    if (cited.some((id) => !refs.includes(id)))
      throw Error("Unverified frame reference.");
    return { model: "SmolVLM 2.2B", answer, refs };
  } finally {
    releaseWorker(worker, completed, signal);
  }
}
