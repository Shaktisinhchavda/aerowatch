import "@fontsource-variable/inter";
import "./app.css";
import {
  createIcons,
  Plus,
  SquarePlay,
  Search,
  Folder,
  SlidersHorizontal,
  Bookmark,
  Ellipsis,
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  SquareDashedMousePointer,
  Scan,
  Maximize,
  ArrowUp,
  X,
  Upload,
  Loader,
  Check,
  CircleAlert,
  Square,
  Sparkles,
  Trash2,
} from "lucide";
import { $, h, notify, download } from "./dom.js";
import { Analyst, clock, parseTelemetry, summary, kinds } from "./agent.js";
import { examples } from "./recordings.js";
import summaries from "./summaries.json";
import { describeFrame } from "./frame.js";
import { logbook, headline } from "./logbook.js";
import { keyframes, noteFor } from "./keyframes.js";
import { retrieve } from "./memory.js";
import { stretches } from "./tools.js";
import { db, persist, forget, recallSaved } from "./storage.js";
import { engine, connect, patient } from "./provider.js";
import { useSource, grab, thumb } from "./frames.js";
import { alertCard, review } from "./caseview.js";
import { setupChat, paintChat, stop as stopChat } from "./chat.js";

const set = {
  Plus,
  SquarePlay,
  Search,
  Folder,
  SlidersHorizontal,
  Bookmark,
  Ellipsis,
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  SquareDashedMousePointer,
  Scan,
  Maximize,
  ArrowUp,
  X,
  Upload,
  Loader,
  Check,
  CircleAlert,
  Square,
  Sparkles,
  Trash2,
};
const icons = () => createIcons({ icons: set });
const video = $("video"),
  canvas = $("overlay"),
  ctx = canvas.getContext("2d");
let run,
  a,
  worker,
  url,
  current,
  request = 0;
let tab = "alerts",
  chosen = 0,
  showBoxes = true;
let drawing = false,
  start,
  preview;
let reading,
  page = 0,
  rows = [];

// ---------- Opening a recording ----------
const context = () => ({
  a,
  run,
  current: current?.id,
  grab,
  review: (r) => review(a, r, run),
  library: recallSaved,
});
setupChat({
  run: () => run,
  a: () => a,
  busy: () => !!worker || !a?.frames.length,
  context,
  icons,
  applyRules(change) {
    Object.assign(run, change);
    apply();
    notify("Rules updated. The whole recording was checked again.");
  },
  showAnalyst() {
    view("review");
    if (innerWidth < 1100)
      $("analyst").scrollIntoView({ block: "start", behavior: "smooth" });
  },
  openSaved: async (key, id) => {
    const saved = await (await db()).get("runs", key);
    if (!saved || retired(saved))
      return notify("That recording is no longer available.");
    setRun(saved);
    jump(id);
  },
});
// A saved copy of a sample needs that sample's video, which may since have been removed.
const retired = (saved) =>
  !saved.blob && !!saved.clip && !Object.hasOwn(examples, saved.clip);
function setRun(data) {
  stopChat();
  stopReading();
  reading = null;
  if (url) URL.revokeObjectURL(url);
  run = data;
  a = new Analyst(run);
  run.raw.forEach((f) => a.ingest(f));
  current = null;
  chosen = 0;
  tab = a.alerts.length || worker ? "alerts" : "log";
  drawing = false;
  preview = null;
  canvas.classList.remove("drawing");
  video.pause();
  url = run.blob ? URL.createObjectURL(run.blob) : null;
  video.src = url || "./" + run.clip + ".mp4";
  useSource(video.src);
  $("name").textContent = run.name;
  $("filters").reset();
  const credit = run.clip && examples[run.clip]?.credit;
  $("credit").replaceChildren(
    ...(credit
      ? [
          "Sample footage from ",
          h(
            "a",
            { href: credit[0], target: "_blank", rel: "noopener" },
            "Pexels",
          ),
          run.telemetry.length ? ". Flight readings are simulated." : ".",
        ]
      : []),
  );
  $("downloadClip").href = video.src;
  $("downloadClip").download = run.clip ? run.clip + ".mp4" : run.name;
  $("review").inert = false;
  document
    .querySelectorAll("#sources [data-clip]")
    .forEach((b) => b.classList.toggle("on", b.dataset.clip === run.clip));
  view("review");
  render();
}
async function openSample(key) {
  const mine = ++request;
  const ex = examples[key];
  const load = (path) => fetch(path).then((r) => (r.ok ? r.json() : {}));
  const [frames, notes] = await Promise.all([
    load("./" + key + ".json"),
    load("./" + key + ".notes.json"),
  ]);
  for (const f of frames)
    if (notes[f.id])
      Object.assign(f, { note: notes[f.id], reader: ex.reader || "Qwen3-VL" });
  const telemetry = ex.flight
    ? parseTelemetry(await fetch(ex.flight).then((r) => r.text()))
    : [];
  if (worker || mine !== request) return;
  setRun({
    key: "saved-" + key,
    clip: key,
    demo: true,
    name: ex.name,
    ground: !!ex.ground,
    raw: frames,
    zone: ex.zone,
    dwell: ex.dwell,
    threshold: ex.threshold,
    telemetry,
    overview: ex.overview,
    brief: summaries[key]?.answer.answer,
  });
  if (a.alerts.length) video.currentTime = a.alerts[0].t + 0.0001;
}
const openSafely = (key) =>
  openSample(key).catch(() => notify("This recording could not be opened."));
function source(key) {
  const ex = examples[key];
  return h(
    "button",
    { data: { clip: key }, onclick: () => !worker && openSafely(key) },
    h("img", { src: "./posters/" + key + ".jpg", alt: "" }),
    h(
      "span",
      {},
      h("b", {}, ex.name),
      h("small", {}, ex.ground ? "Fixed camera" : "Drone"),
    ),
  );
}
$("sources").append(...Object.keys(examples).map(source));

// ---------- Views ----------
function view(name) {
  for (const id of ["review", "search", "library"]) $(id).hidden = id !== name;
  document
    .querySelectorAll("[data-view]")
    .forEach((b) => b.classList.toggle("on", b.dataset.view === name));
  if (name !== "review") video.pause();
  if (name === "search") {
    page = 0;
    filter();
  }
  if (name === "library")
    library().catch(() => notify("Browser storage is unavailable."));
  if (name === "review") draw();
}
function jump(id) {
  const f = a.frames[id - 1];
  if (!f) return;
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  view("review");
  video.pause();
  video.currentTime = f.t + 0.0001;
  draw();
}
document.addEventListener("click", (e) => {
  for (const menu of document.querySelectorAll(".menu[open]"))
    if (!menu.contains(e.target) || e.target.closest(".menu button, .menu a"))
      menu.open = false;
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.alert !== undefined) {
    chosen = Number(b.dataset.alert);
    panel();
  }
  if (b.dataset.frame) jump(Number(b.dataset.frame));
  if (b.dataset.view) view(b.dataset.view);
  if (b.dataset.panel) {
    tab = b.dataset.panel;
    panel();
  }
  if (b.hasAttribute("data-close")) b.closest("dialog").close();
});

// ---------- Painting ----------
function viewport() {
  const W = canvas.clientWidth,
    H = canvas.clientHeight,
    s = Math.min(W / video.videoWidth, H / video.videoHeight);
  const w = s * video.videoWidth,
    height = s * video.videoHeight;
  return [(W - w) / 2, (H - height) / 2, w, height];
}
function draw() {
  if (!a || !video.videoWidth || $("review").hidden) return;
  const t = video.currentTime;
  const before = current;
  const f = a.frames.findLast((f) => f.t <= t + 0.0005);
  const shown = f && (!(worker || run.partial) || t <= f.t + 0.08);
  current = shown ? f : null;
  $("seek").max = video.duration || 0;
  $("seek").value = t;
  $("seek").style.setProperty(
    "--done",
    (100 * t) / (video.duration || 1) + "%",
  );
  $("time").textContent =
    clock(t).slice(0, 7) + " / " + clock(video.duration || 0).slice(0, 5);
  const ratio = Math.min(2, devicePixelRatio || 1);
  const width = canvas.clientWidth,
    height = canvas.clientHeight;
  if (
    canvas.width !== Math.round(width * ratio) ||
    canvas.height !== Math.round(height * ratio)
  ) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const [x, y, w, H] = viewport();
  const zone = preview || a.zone;
  if (zone) {
    const [l, u, r, b] = zone;
    const box = [x + w * l, y + H * u, w * (r - l), H * (b - u)];
    ctx.fillStyle = "#ffb73716";
    ctx.strokeStyle = "#ffc35c";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.fillRect(...box);
    ctx.strokeRect(...box);
    ctx.setLineDash([]);
  }
  if (showBoxes && shown) boxes(f, x, y, w, H, width);
  if (before !== current && tab === "frame") panel();
}
function boxes(f, x, y, w, H, width) {
  ctx.font = "600 11px 'Inter Variable', sans-serif";
  // A busy frame names only people and anything in the zone, so labels stay readable.
  const busy = f.boxes.length > 6;
  const taken = [];
  for (const b of [...f.boxes].sort((p, q) => q.inZone - p.inZone)) {
    const [u, v, m, n] = b.rect;
    const X = x + u * w,
      Y = y + v * H;
    const color = b.inZone ? "#ffc35c" : "#8ce9cc";
    ctx.strokeStyle = color;
    ctx.lineWidth = b.inZone ? 2 : 1.5;
    ctx.strokeRect(X, Y, m * w, n * H);
    if (busy && !b.inZone && b.kind !== "person") continue;
    const label = (width > 520 ? b.kind + " " : "") + "#" + b.track;
    const size = ctx.measureText(label).width + 8;
    const left = Math.max(0, Math.min(X - 0.75, width - size));
    const top = Y < 17 ? Y : Y - 17;
    if (
      taken.some(
        ([p, q, r]) =>
          left < p + r && left + size > p && Math.abs(top - q) < 17,
      )
    )
      continue;
    taken.push([left, top, size]);
    ctx.fillStyle = color;
    ctx.fillRect(left, top, size, 17);
    ctx.fillStyle = "#0b2027";
    ctx.fillText(label, left + 4, top + 12);
  }
}
function panel() {
  document.querySelectorAll("[data-panel]").forEach((b) => {
    b.classList.toggle("on", b.dataset.panel === tab);
    b.setAttribute("aria-selected", b.dataset.panel === tab);
  });
  const empty = (text) => h("p", { class: "empty" }, text);
  let content;
  if (tab === "alerts")
    content = a.alerts.length
      ? a.alerts.map((r, i) => alertCard(a, run, r, i === chosen, panel))
      : [
          empty(
            worker
              ? "Checking for alerts as frames arrive."
              : a.zone
                ? "Nothing broke the alert rules in this recording."
                : "No alerts. Draw a watch zone on the video to be alerted when someone stays in it.",
          ),
        ];
  else if (tab === "log") {
    const events = logbook(a);
    content = events.length
      ? events.map((r) =>
          h(
            "button",
            {
              class: "event " + r.action,
              type: "button",
              data: { frame: r.id },
            },
            h("time", {}, clock(r.t).slice(0, 7)),
            h("span", {}, r.text.replace("ALERT · ", "")),
            r.action === "alert" && h("em", {}, "Alert"),
          ),
        )
      : [empty("Nothing was detected.")];
  } else content = [frameDetails()];
  $("items").replaceChildren(...content);
  icons();
}
function frameDetails() {
  const f = current;
  if (!f)
    return h("p", { class: "empty" }, "This frame has not been analyzed yet.");
  const note = f.note ? f : noteFor(a, f);
  const fact = (name, value) =>
    value && [h("dt", {}, name), h("dd", {}, value)];
  const r = f.telemetry;
  return h(
    "div",
    { class: "frameDetails" },
    h("p", { class: "note" }, note?.note || f.description),
    h(
      "dl",
      {},
      ...[
        fact(
          "Frame",
          f.id +
            " of " +
            a.frames.length +
            (f.siteTime ? " · " + f.siteTime + " local time" : ""),
        ),
        fact("Change", f.analysis.change),
        fact("Earlier", f.memory),
        fact("Rules", f.analysis.reason),
        fact(
          "Detected",
          f.boxes
            .map(
              (b) =>
                b.kind + " #" + b.track + " " + Math.round(b.score * 100) + "%",
            )
            .join(", ") || "Nothing",
        ),
        fact(
          run.simulatedTelemetry || run.demo ? "Flight (simulated)" : "Flight",
          r &&
            r.alt +
              " m, battery " +
              r.bat +
              "%, " +
              r.lat.toFixed(5) +
              ", " +
              r.lon.toFixed(5),
        ),
      ]
        .filter(Boolean)
        .flat(),
    ),
  );
}
function render() {
  const busy = !!worker;
  document
    .querySelectorAll(
      "#sources button, #rerun, #describe, #export, #incidentReport, #settings, #upload, [data-view=search], [data-view=library], #save, #edit",
    )
    .forEach((b) => (b.disabled = busy));
  $("describe").disabled = busy || !!reading || !engine.ready;
  $("progress").hidden = !busy && !reading;
  $("badge").textContent = a.alerts.length || "";
  const length = a.frames.at(-1)?.t || 0;
  $("meta").textContent = [
    run.ground ? "Fixed camera" : "Drone",
    clock(Math.round(video.duration || length)).slice(0, 5),
    a.frames.length + " frames" + (run.partial ? " (incomplete)" : ""),
    run.demo && "Sample",
  ]
    .filter(Boolean)
    .join(" · ");
  $("briefText").textContent = busy
    ? "Watching the recording…"
    : run.brief || (a.frames.length ? summary(a) : "");
  $("pins").replaceChildren(
    ...a.alerts.map((r, i) =>
      h("button", {
        type: "button",
        title: headline(a, r),
        "aria-label": headline(a, r),
        data: { frame: r.id, alert: i },
        style: "left:" + (100 * r.t) / (video.duration || length || 1) + "%",
      }),
    ),
  );
  draw();
  panel();
  paintChat();
}
function apply() {
  chosen = 0;
  a = new Analyst(run);
  run.raw.forEach((f) => a.ingest(f));
  current = null;
  tab = "alerts";
  render();
}

// ---------- Player ----------
$("play").onclick = () =>
  video.paused
    ? video.play().catch(() => notify("This video cannot be played here."))
    : video.pause();
video.onplay = video.onpause = () => {
  $("play").replaceChildren(
    h("i", { "data-lucide": video.paused ? "play" : "pause" }),
  );
  icons();
  if (!video.paused) requestAnimationFrame(tick);
};
function tick() {
  draw();
  if (!video.paused) requestAnimationFrame(tick);
}
video.onloadedmetadata = () => {
  video.playbackRate = parseFloat($("speed").value);
  $("stage").style.aspectRatio = Math.max(
    video.videoWidth / video.videoHeight,
    1.5,
  );
  render();
};
video.onseeked = video.ontimeupdate = draw;
new ResizeObserver(draw).observe(canvas);
$("seek").oninput = (e) => (video.currentTime = Number(e.target.value));
$("speed").onchange = (e) => (video.playbackRate = parseFloat(e.target.value));
const step = (n) =>
  jump(Math.min(a.frames.length, Math.max(1, (current?.id || 1) + n)));
$("back").onclick = () => step(-1);
$("forward").onclick = () => step(1);
$("boxes").onclick = () => {
  $("boxes").classList.toggle("active", (showBoxes = !showBoxes));
  draw();
};
$("full").onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.querySelector(".player").requestFullscreen();
document.addEventListener("keydown", (e) => {
  if (!a || $("review").hidden || document.querySelector("dialog[open]"))
    return;
  if (e.target.closest("input,select,textarea,button")) return;
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    step(e.key === "ArrowRight" ? 1 : -1);
  }
  if (e.key === " ") {
    e.preventDefault();
    $("play").click();
  }
});

// ---------- Watch zone and rules ----------
function point(e) {
  const [x, y, w, H] = viewport();
  const clamp = (n) => Math.max(0, Math.min(1, n));
  return [clamp((e.offsetX - x) / w), clamp((e.offsetY - y) / H)];
}
$("edit").onclick = () => {
  video.pause();
  drawing = !drawing;
  start = preview = null;
  canvas.classList.toggle("drawing", drawing);
  $("edit").classList.toggle("active", drawing);
  if (drawing) notify("Drag across the area you want to watch.");
  draw();
};
canvas.onpointerdown = (e) => {
  if (!drawing) return;
  canvas.setPointerCapture(e.pointerId);
  start = point(e);
};
canvas.onpointermove = (e) => {
  if (!drawing || !start) return;
  const [x, y] = point(e),
    [u, v] = start;
  preview = [Math.min(x, u), Math.min(y, v), Math.max(x, u), Math.max(y, v)];
  draw();
};
canvas.onpointerup = () => {
  if (!drawing) return $("play").click();
  const zone = preview;
  if (zone && zone[2] - zone[0] > 0.025 && zone[3] - zone[1] > 0.025) {
    run.zone = zone;
    $("edit").click();
    apply();
    notify(
      "Watch zone set. " +
        (a.alerts.length || "No") +
        (a.alerts.length === 1 ? " alert." : " alerts."),
    );
  } else {
    start = preview = null;
    draw();
  }
};
$("settings").onclick = () => {
  video.pause();
  $("dwell").value = run.dwell;
  $("restricted").checked = !!run.restricted;
  $("repeats").checked = !!run.repeats;
  $("startTime").value = run.startTime || "";
  $("radius").value = run.radius || "";
  $("threshold").value = Math.round(run.threshold * 100);
  $("clearZone").hidden = !run.zone;
  $("rules").showModal();
};
$("clearZone").onclick = () => {
  run.zone = null;
  $("rules").close();
  apply();
};
$("ruleForm").onsubmit = (e) => {
  e.preventDefault();
  Object.assign(run, {
    dwell: Number($("dwell").value),
    restricted: $("restricted").checked,
    repeats: $("repeats").checked,
    startTime: $("startTime").value,
    radius: Number($("radius").value),
    threshold: Number($("threshold").value) / 100,
  });
  $("rules").close();
  apply();
};

// ---------- Analyzing a new recording ----------
$("upload").onclick = () => {
  video.pause();
  $("uploadInfo").textContent = !engine.ready
    ? "Detection runs in your browser. The analyst is offline, so frames will not be described."
    : engine.type === "gemini"
      ? "Detection runs in your browser. Key frames are sent to Google Gemini to be described."
      : "Detection runs in your browser and key frames are described on this computer.";
  $("importer").showModal();
};
$("file").onchange = () => {
  $("fileName").textContent =
    $("file").files[0]?.name || "Choose a video or drop it here";
};
for (const type of ["dragover", "dragleave", "drop"])
  $("drop").addEventListener(type, (e) => {
    e.preventDefault();
    $("drop").classList.toggle("over", type === "dragover");
    if (type !== "drop" || !e.dataTransfer.files.length) return;
    $("file").files = e.dataTransfer.files;
    $("file").onchange();
  });
$("importForm").onsubmit = (e) => {
  e.preventDefault();
  analyze(
    $("file").files[0],
    $("sensor").files[0],
    $("importForm").elements.camera.value === "ground",
  );
};
$("rerun").onclick = async () => {
  const original = run;
  try {
    const blob =
      original.blob || (await fetch(video.src).then((r) => r.blob()));
    if (original !== run || worker) return;
    await analyze(
      new File([blob], original.name, { type: "video/mp4" }),
      null,
      original.ground,
      original,
    );
  } catch {
    notify("The video could not be loaded.");
  }
};
let timeout, previous;
function heartbeat() {
  clearTimeout(timeout);
  timeout = setTimeout(
    () => finish("Analysis stopped responding. Try a shorter H.264 video."),
    90000,
  );
}
function finish(error) {
  clearTimeout(timeout);
  const fallback = previous;
  previous = null;
  worker?.terminate();
  worker = null;
  if (error) {
    notify(error);
    if (!a.frames.length)
      return fallback ? setRun(fallback) : openSafely("door");
    run.partial = true;
  }
  render();
  if (!error) describe();
}
$("cancel").onclick = () => {
  if (worker) return finish("Stopped. The frames analyzed so far are kept.");
  stopReading();
  render();
};
async function analyze(blob, csv, ground, preset = {}) {
  try {
    if (csv?.size > 1048576) throw Error("Choose a flight log under 1 MB.");
    const telemetry = csv
      ? parseTelemetry(await csv.text())
      : preset.telemetry || [];
    $("importer").close();
    $("importForm").reset();
    $("file").onchange();
    previous = run;
    worker = new Worker("./vision.js");
    heartbeat();
    setRun({
      key: crypto.randomUUID(),
      blob,
      raw: [],
      name: blob.name.replace(/\.mp4$/i, ""),
      ground,
      telemetry,
      simulatedTelemetry:
        !csv &&
        !!(preset.demo || preset.simulatedTelemetry) &&
        !!telemetry.length,
      zone: preset.zone ?? null,
      startTime: preset.startTime,
      repeats: !!preset.repeats,
      radius: preset.radius,
      restricted: !!preset.restricted,
      threshold: preset.threshold ?? 0.5,
      dwell: preset.dwell ?? 10,
    });
    const bar = document.querySelector("progress");
    bar.removeAttribute("value");
    $("state").textContent = "Opening video";
    worker.onmessage = ({ data }) => {
      heartbeat();
      if (data.error) return finish(data.error);
      if (data.total) bar.max = data.total;
      if (data.done) return finish();
      if (!data.frame) return;
      const n = a.alerts.length;
      let f;
      run.raw.push(data.frame);
      try {
        f = a.ingest(data.frame);
      } catch (e) {
        run.raw.pop();
        return finish(e.message);
      }
      bar.value = f.id;
      $("state").textContent =
        "Detecting people and vehicles · " +
        Math.round((100 * f.id) / bar.max) +
        "%";
      if (n < a.alerts.length) notify(headline(a, a.alerts.at(-1)));
      if (f.id === 1 || f.id % 10 === 0 || n < a.alerts.length) render();
    };
    worker.onerror = (e) =>
      finish(e.message || "Analysis failed. Try Chrome or Edge.");
    worker.postMessage({ blob, ground });
  } catch (e) {
    $("importer").close();
    if (worker) finish(e.message);
    else notify(e.message);
  }
}
const describing = (body, signal) =>
  patient(body, signal, (seconds) => {
    if (seconds)
      $("state").textContent =
        "Request limit reached. Continuing in " + seconds + " s";
  });
function stopReading() {
  reading?.abort();
  reading = null;
}
// People seen from high up vanish at 640 pixels. The small local model cannot use more.
async function noteImage(f) {
  if (engine.type !== "gemini") return grab(f);
  const large = await grab(f, null, 1280);
  return large.length < 590000 ? large : grab(f);
}
// The agent picks which frames are worth a model call, reads them, then writes the summary.
async function describe() {
  if (!engine.ready || reading || !a.frames.length) return;
  const mine = (reading = new AbortController());
  const target = run;
  const all = keyframes(a);
  const picks = all.filter(
    (k, i) => k.reason === "Alert" || i % Math.ceil(all.length / 40) === 0,
  );
  const bar = document.querySelector("progress");
  bar.max = picks.length + 1;
  bar.value = 0;
  const say = (n) =>
    ($("state").textContent =
      "Describing key frames · " + n + " of " + picks.length);
  say(0);
  render();
  try {
    for (const [i, k] of picks.entries()) {
      const f = a.frames[k.id - 1];
      if (!f.note) {
        const reply = await describing(
          {
            mode: "note",
            messages: [
              {
                role: "user",
                text: "Describe this frame.",
                images: [await noteImage(f)],
              },
            ],
          },
          mine.signal,
        );
        if (mine !== reading) return;
        const data = { note: reply.text, reader: reply.model };
        Object.assign(run.raw[k.id - 1], data);
        const raised = a.updateNote(k.id, data);
        if (raised.length) {
          notify(raised[0].title);
          render();
        }
      }
      bar.value = i + 1;
      say(i + 1);
    }
    $("state").textContent = "Writing the summary";
    const n = a.frames.length;
    const images = [];
    for (const x of [0.14, 0.38, 0.62, 0.88])
      images.push(
        await grab(a.frames[Math.min(n - 1, Math.floor(n * x))], null, 512),
      );
    const reply = await describing(
      {
        mode: "brief",
        messages: [{ role: "user", text: "Summarize this recording.", images }],
      },
      mine.signal,
    );
    if (mine !== reading) return;
    target.brief = reply.text;
  } catch (e) {
    if (mine === reading && !mine.signal.aborted)
      notify("Frames could not all be described. " + e.message);
  } finally {
    if (mine === reading) {
      reading = null;
      render();
    }
  }
}
$("describe").onclick = describe;

// ---------- Search ----------
for (const k of kinds)
  $("kind").add(new Option(k[0].toUpperCase() + k.slice(1), k));
const PAGE = 24;
function filter() {
  $("indexName").textContent = run.name + " · " + a.frames.length + " frames";
  rows = a.search({
    kind: $("kind").value,
    color: $("color").value,
    from: Number($("from").value),
    to: $("to").value === "" ? Infinity : Number($("to").value),
  });
  const words = $("find").value.trim();
  if (words) rows = retrieve(rows, words);
  let second = -1;
  const listed = $("every").checked
    ? rows
    : rows.filter(
        (f) => Math.floor(f.t) !== second && ((second = Math.floor(f.t)), true),
      );
  page = Math.min(page, Math.max(0, Math.ceil(listed.length / PAGE) - 1));
  const moments = stretches(rows).length;
  $("total").textContent = rows.length
    ? rows.length +
      " matching frames in " +
      moments +
      (moments === 1 ? " stretch" : " stretches") +
      ($("every").checked ? "" : ", one shown per second")
    : "No matching frames";
  $("results").replaceChildren(
    ...listed.slice(page * PAGE, page * PAGE + PAGE).map((f) => {
      const image = h("canvas", { width: 320, height: 180 });
      thumb(image, f.t);
      return h(
        "button",
        { class: "card", type: "button", data: { frame: f.id } },
        image,
        h("b", {}, clock(f.t).slice(0, 7), h("small", {}, "Frame " + f.id)),
        h("span", {}, f.note || f.description),
      );
    }),
  );
  $("prev").disabled = !page;
  $("next").disabled = (page + 1) * PAGE >= listed.length;
}
$("filters").oninput = () => {
  page = 0;
  filter();
};
$("filters").onreset = () =>
  queueMicrotask(() => a && !$("search").hidden && filter());
$("filters").onsubmit = (e) => e.preventDefault();
$("prev").onclick = () => (page--, filter());
$("next").onclick = () => (page++, filter());

// ---------- Library ----------
async function library() {
  $("prior").replaceChildren();
  $("samples").replaceChildren(
    ...Object.entries(examples).map(([key, ex]) =>
      h(
        "button",
        {
          class: "card",
          type: "button",
          data: { sample: key },
          onclick: () => openSafely(key),
        },
        h("img", { src: "./posters/" + key + ".jpg", alt: "" }),
        h("b", {}, ex.name),
        h("span", {}, summaries[key]?.answer.answer || ex.overview + "."),
      ),
    ),
  );
  const store = await db();
  const items = await store.getAll("runs");
  $("saved").replaceChildren(
    ...items
      .filter((item) => !retired(item))
      .sort((x, y) => (y.savedAt || 0) - (x.savedAt || 0))
      .map((item) => {
        const image = item.poster
          ? h("img", { src: item.poster, alt: "" })
          : h("div", { class: "blank" });
        return h(
          "article",
          { class: "card" },
          h(
            "button",
            {
              type: "button",
              data: { saved: item.key },
              onclick: () => setRun(item),
            },
            image,
            h("b", {}, item.name),
            h("span", {}, item.brief || item.raw.length + " frames"),
          ),
          h(
            "button",
            {
              type: "button",
              class: "delete",
              title: "Delete " + item.name,
              "aria-label": "Delete " + item.name,
              onclick: async () => {
                if (!confirm("Delete “" + item.name + "” from this browser?"))
                  return;
                await forget(item.key);
                library();
              },
            },
            h("i", { "data-lucide": "trash-2" }),
          ),
        );
      }),
  );
  $("savedTitle").hidden = !items.length;
  $("historyForm").hidden = !items.length;
  icons();
}
$("historyForm").onsubmit = async (e) => {
  e.preventDefault();
  const words = $("historyWords").value.trim();
  if (!words) return;
  try {
    const hits = await recallSaved(words);
    $("prior").replaceChildren(
      ...(hits.length
        ? hits.map((hit) =>
            h(
              "button",
              {
                class: "event",
                type: "button",
                onclick: async () => {
                  const saved = await (await db()).get("runs", hit.key);
                  if (!saved || retired(saved))
                    return notify("That recording is no longer available.");
                  setRun(saved);
                  jump(hit.id);
                },
              },
              h("time", {}, clock(hit.t).slice(0, 7)),
              h(
                "span",
                {},
                hit.name +
                  " · " +
                  hit.count +
                  (hit.count === 1 ? " frame" : " frames"),
              ),
            ),
          )
        : [h("p", { class: "empty" }, "No saved recording matches.")]),
    );
  } catch {
    notify("Browser storage is unavailable.");
  }
};
$("save").onclick = async () => {
  try {
    const poster = await grab(
      a.alerts.length
        ? a.frames[a.alerts[0].id - 1]
        : a.frames[Math.floor(a.frames.length / 3)],
      null,
      480,
    );
    run.poster = "data:image/jpeg;base64," + poster;
    await persist(run, a);
    notify("Saved to your recordings.");
  } catch {
    notify("Could not save. Check this browser's storage space.");
  }
};

// ---------- Export ----------
$("export").onclick = () =>
  download(
    "aerowatch.json",
    JSON.stringify(
      {
        recording: run.name,
        detector: run.ground ? "YOLO11n COCO" : "YOLOv8n VisDrone",
        simulatedTelemetry:
          !!(run.demo || run.simulatedTelemetry) && !!run.telemetry.length,
        incomplete: !!run.partial,
        summary: run.brief || summary(a),
        conversation: run.turns,
        decisions: run.decisions,
        assessments: run.assessments,
        ...a,
      },
      null,
      2,
    ),
    "application/json",
  );
$("csv").onclick = () => {
  const cell = (v) =>
    /[",\n]/.test(v ?? "")
      ? '"' + String(v).replaceAll('"', '""') + '"'
      : (v ?? "");
  download(
    "frames.csv",
    [
      "frame,seconds,altitude_m,battery_pct,track,object,estimated_color,confidence,description",
      ...rows.flatMap((f) =>
        (f.boxes.length ? f.boxes : [{}]).map((b) =>
          [
            f.id,
            f.t,
            f.telemetry?.alt,
            f.telemetry?.bat,
            b.track,
            b.kind,
            b.color,
            b.score,
            describeFrame(f),
          ]
            .map(cell)
            .join(","),
        ),
      ),
    ].join("\n"),
    "text/csv",
  );
};
$("incidentReport").onclick = () =>
  download(
    "incident-report.txt",
    [
      "Incident report: " + run.name,
      run.brief || summary(a),
      ...a.alerts.map((r) => {
        const c = review(a, r, run);
        return [
          r.severity +
            ": " +
            headline(a, r) +
            " at " +
            clock(r.t) +
            " (frame " +
            r.id +
            ")",
          r.detail,
          "Status: " + c.decision,
          c.assessment && "Analyst: " + c.assessment.text,
          "Recommended: " + c.action,
        ]
          .filter(Boolean)
          .join("\n");
      }),
      a.alerts.length ? "" : "No alerts.",
    ].join("\n\n"),
    "text/plain",
  );

// ---------- Start ----------
icons();
const wanted = new URLSearchParams(location.search).get("clip");
await Promise.all([
  connect(),
  openSample(Object.hasOwn(examples, wanted) ? wanted : "door").catch((e) => {
    console.error(e);
    $("review").inert = false;
    notify("The recording could not be opened. Refresh to try again.");
  }),
]);
if (a) render();
