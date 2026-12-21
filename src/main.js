import "./review.css";
import { scenario, scenarios, locations, timeOf } from "./scenarios.js";
import { feed, mapFrame, examples } from "./review.js";
import "./style.css";
import { openDB } from "idb";
import {
  createIcons,
  PanelsTopLeft,
  Layers,
  Folder,
  Plus,
  Bookmark,
  Download,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Scan,
  Maximize,
  Radio,
  ScanEye,
  MessagesSquare,
  ArrowUpRight,
  ScanLine,
  SlidersHorizontal,
  BatteryWarning,
  Focus,
} from "lucide";
import {
  Analyst,
  clock,
  parseTelemetry,
  summary,
  answer,
  kinds,
  peak,
} from "./agent.js";
const icons = {
  PanelsTopLeft,
  Layers,
  Folder,
  Plus,
  Bookmark,
  Download,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Scan,
  Maximize,
  Radio,
  ScanEye,
  MessagesSquare,
  ArrowUpRight,
  ScanLine,
  SlidersHorizontal,
  BatteryWarning,
  Focus,
};
const paintIcons = () => createIcons({ icons });
const $ = (id) => document.getElementById(id);
const video = $("video"),
  canvas = $("overlay"),
  ctx = canvas.getContext("2d");
let run,
  a,
  worker,
  model,
  url,
  mode = "alerts",
  showBoxes = true,
  drawing = false,
  start,
  preview,
  current,
  page = 0,
  rows = [],
  toastTimer,
  lastPanel = -1;
const db = () =>
  openDB("aerowatch", 1, {
    upgrade(db) {
      db.createObjectStore("runs", { keyPath: "key" });
    },
  });
const notify = (t) => {
  clearTimeout(toastTimer);
  $("toast").textContent = t;
  $("toast").hidden = false;
  toastTimer = setTimeout(() => ($("toast").hidden = true), 4200);
};
const btn = (id, text) =>
  '<button data-frame="' + id + '">' + text + "</button>";
function view(key) {
  if (key !== "review") pauseSim();
  if (!a && key !== "library") return;
  for (const id of ["review", "evidence", "library"]) $(id).hidden = key !== id;
  document
    .querySelectorAll("[data-view]")
    .forEach((b) => b.classList.toggle("on", b.dataset.view === key));
  if (key !== "review") video.pause();
  if (key === "library")
    library().catch(() => notify("Browser storage unavailable."));
  if (key === "evidence" && a) {
    page = 0;
    filter();
  }
  if (key === "review") draw();
  window.scrollTo(0, 0);
}
let lastSubject;
function setRun(data) {
  pauseSim();
  simId = 1;
  for (const id of ["boxes", "edit", "settings", "speed", "video", "overlay"])
    $(id).hidden = !!data.sim;
  $("map").hidden = !data.sim;
  $("sample").value = data.clip || "";
  $("caption").textContent = "";
  $("indexHint").textContent = data.sim
    ? "Time filters use seconds after midnight. Search a local time, place or activity below."
    : "Time filters use seconds from the start of the video.";
  $("timelineFilter").value = "";
  $("time").textContent = "";

  $("review").inert = false;
  lastSubject = undefined;
  $("askForm").querySelector("button").disabled = false;
  if (url) URL.revokeObjectURL(url);
  if (model) {
    model.terminate();
    model = null;
  }
  run = data;
  a = new Analyst(data);
  if (run.sim) a.ingest(run.raw[0]);
  else run.raw.forEach((f) => a.ingest(f));
  video.pause();
  url = run.blob ? URL.createObjectURL(run.blob) : null;
  if (run.sim) video.removeAttribute("src");
  else video.src = url || "./" + run.clip + ".mp4";
  video.load();
  $("name").textContent = run.name;
  $("indexName").textContent = run.name;
  $("source").textContent = run.demo
    ? "PRE-INDEXED  /  " +
      (run.ground ? "GROUND CAMERA · YOLO11n" : "DRONE · YOLOv8n")
    : "ON DEVICE  /  " +
      (run.ground ? "GROUND CAMERA · YOLO11n" : "DRONE · YOLOv8n");
  $("rerun").hidden = $("downloadClip").hidden = !run.clip;
  if (run.clip) $("downloadClip").href = "./" + run.clip + ".mp4";
  $("notice").innerHTML = run.demo
    ? 'Real drone footage by <a href="https://www.pexels.com/video/aerial-footage-of-a-parking-lot-5957716/" target="_blank" rel="noopener">Sergey Rudakov via Pexels ↗</a>. Illustrative flight readings and watch zone. The camera rotates, so zone events require review.'
    : "No upload to a server. Save locally to reopen on this device. Check results against the source video.";
  if (run.sim) {
    $("source").textContent = "SIMULATED PROPERTY  /  LOCAL TIME";
    $("notice").textContent =
      "Text observations and flight readings are simulated. The diagram shows named locations. Playback compresses the gaps between samples.";
  } else if (run.clip) $("notice").innerHTML = examples[run.clip].credit;
  $("telemetryType").textContent =
    run.demo && run.telemetry.length
      ? "Simulated"
      : run.telemetry.length
        ? "CSV readings"
        : "No CSV";
  $("reply").replaceChildren();
  $("reason").replaceChildren();
  $("question").value = "";
  $("filters").reset();
  $("find").placeholder = run.sim ? "Location or action" : "e.g. entered";
  $("llm").checked = false;
  mode = "alerts";
  drawing = false;
  preview = null;
  canvas.classList.remove("drawing");
  $("edit").textContent = "Draw zone";
  view("review");
  render();
}
let simId = 1,
  simTimer,
  request = 0;
const when = (t) => timeOf(a, t) || clock(t);
async function demo(key = "delivery") {
  pauseSim();
  const token = ++request;
  const ex = examples[key];
  const frames = await fetch("./" + key + ".json").then((r) => r.json());
  const telemetry =
    key === "lot"
      ? parseTelemetry(await fetch("./telemetry.csv").then((r) => r.text()))
      : [];
  if (worker || token !== request) return;
  setRun({
    key,
    clip: key,
    name: ex.name,
    ground: !!ex.ground,
    raw: frames,
    demo: true,
    zone: ex.zone,
    dwell: ex.dwell,
    threshold: ex.threshold,
    telemetry,
    overview: ex.ground ? undefined : ex.overview,
  });
  if (!a.alerts.length || key === "gate") {
    mode = "logs";
    panel();
  }
}
function pauseSim() {
  clearInterval(simTimer);
  simTimer = null;
  if (run?.sim) playback();
}
function playSim() {
  if (simTimer) return pauseSim();
  if (simId === run.raw.length) {
    a = new Analyst(run);
    a.ingest(run.raw[0]);
    simId = 1;
    render();
  }
  simTimer = setInterval(() => {
    if (simId < run.raw.length) simId++;
    if (simId > a.frames.length) {
      const n = a.alerts.length;
      a.ingest(run.raw[simId - 1]);
      if (n < a.alerts.length)
        notify(a.alerts.at(-1).title + " · " + a.alerts.at(-1).time);
    }
    if (simId === run.raw.length) pauseSim();
    render();
  }, 1300);
  playback();
}
for (const name of Object.keys(scenarios))
  $("scenario").add(new Option(name, name));
$("simulate").onclick = () => {
  ++request;
  const sample = scenario($("scenario").value);
  setRun(sample);
  playSim();
};
$("scenario").onchange = () => $("simulate").click();
$("sample").onchange = (e) =>
  demo(e.target.value).catch(() =>
    notify("Could not load the selected flight."),
  );
$("timelineFilter").onchange = () => feed(a);
function jump(id) {
  const f = a.frames[id - 1];
  if (!f) return;
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  video.pause();
  if (run.sim) {
    pauseSim();
    simId = f.id;
  } else video.currentTime = f.t + 0.0001;
  view("review");
  draw();
}
function stat(label, value) {
  return "<div><small>" + label + "</small><b>" + value + "</b></div>";
}
function draw() {
  if (run?.sim) {
    current = a.frames[simId - 1];
    if (!current) return;
    mapFrame(current, a, stat, run.raw.length);
    if (mode === "objects" && lastPanel !== simId) {
      lastPanel = simId;
      panel();
    }
    return;
  }
  if (!a || !video.videoWidth || $("review").hidden) return;
  const t = video.currentTime,
    duration = video.duration || 0;
  const f = a.frames.findLast((f) => f.t <= t + 0.0005);
  current = f;
  $("seek").max = duration;
  $("seek").value = t;
  $("time").textContent = clock(t) + " / " + clock(duration).slice(0, 5);
  const shown = f && (!(worker || run.partial) || t <= f.t + 0.08);
  $("frameNo").textContent = shown
    ? "F " + String(f.id).padStart(4, "0")
    : "Not indexed";
  $("live").textContent = shown ? f.boxes.length + " in view" : "";
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const width = canvas.clientWidth,
    height = canvas.clientHeight;
  if (
    canvas.width !== Math.round(width * ratio) ||
    canvas.height !== Math.round(height * ratio)
  ) {
    canvas.width = width * ratio;
    canvas.height = height * ratio;
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const [x, y, w, h] = viewport();
  const zone = preview || a.zone;
  if (zone) {
    const [l, u, r, b] = zone;
    ctx.fillStyle = "#ffb73718";
    ctx.strokeStyle = "#ffbe51";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.fillRect(x + w * l, y + h * u, w * (r - l), h * (b - u));
    ctx.strokeRect(x + w * l, y + h * u, w * (r - l), h * (b - u));
    ctx.setLineDash([]);
  }
  if (showBoxes && shown)
    for (const b of f.boxes) {
      const [u, v, m, n] = b.rect,
        X = x + u * w,
        Y = y + v * h;
      const label =
        width > 560
          ? b.kind + " " + b.track + " · " + Math.round(b.score * 100) + "%"
          : "#" + b.track;
      ctx.fillStyle = ctx.strokeStyle = "#77ffda";
      ctx.lineWidth = 1.8;
      ctx.strokeRect(X, Y, m * w, n * h);
      ctx.font = "600 " + (width > 560 ? 11 : 10) + "px Inter Variable, Arial";
      const size = ctx.measureText(label).width + 9,
        left = Math.min(X, width - size),
        top = Y < 17 ? Y : Y - 17;
      ctx.fillRect(left, top, size, 17);
      ctx.fillStyle = "#0d3030";
      ctx.fillText(label, left + 4, top + 12);
    }
  $("caption").textContent = shown
    ? f.description
    : "Waiting for indexed evidence…";
  const r = shown && f.telemetry;
  $("readings").innerHTML =
    stat("Altitude", r ? r.alt + " m" : "—") +
    stat("Battery", r ? r.bat + "%" : "—") +
    stat("Latitude", r ? r.lat.toFixed(5) : "—") +
    stat("Longitude", r ? r.lon.toFixed(5) : "—");
  if (mode === "objects" && lastPanel !== (shown ? f.id : 0)) {
    lastPanel = shown ? f.id : 0;
    panel();
  }
}
function viewport() {
  const W = canvas.clientWidth,
    H = canvas.clientHeight,
    s = Math.min(W / video.videoWidth, H / video.videoHeight);
  const w = s * video.videoWidth,
    h = s * video.videoHeight;
  return [(W - w) / 2, (H - h) / 2, w, h];
}
function panel() {
  document
    .querySelectorAll("[data-panel]")
    .forEach((b) => b.classList.toggle("on", b.dataset.panel === mode));
  const event = (id, title, detail, time, icon = "focus") =>
    '<button class="event" data-frame="' +
    id +
    '"><em class="' +
    (icon === "battery-warning" ? "flightIcon" : "") +
    '"><i data-lucide="' +
    icon +
    '"></i></em><span><b>' +
    title +
    "</b><small>" +
    detail +
    "</small></span><time>" +
    time +
    "</time></button>";
  let content;
  if (mode === "alerts")
    content = a.alerts.map((r) =>
      event(
        r.id,
        r.severity + " · " + r.title,
        r.detail + " " + r.recommendation,
        when(r.t).slice(0, 8),
        r.type === "flight" ? "battery-warning" : "scan-line",
      ),
    );
  if (mode === "objects")
    content = (lastPanel ? current?.boxes || [] : []).map((b) =>
      event(
        current.id,
        b.kind + " #" + b.track,
        b.color ? "Estimated " + b.color : "Detector confidence",
        run.sim ? b.action : Math.round(b.score * 100) + "%",
      ),
    );
  if (mode === "logs")
    content = a.tracks.map((t) =>
      event(
        t.first,
        t.kind + " #" + t.track,
        when(t.start) + " – " + when(t.end) + " · " + t.hits + " frames",
        run.sim ? "Text" : Math.round(t.peak * 100) + "%",
      ),
    );
  $("items").innerHTML =
    content.join("") ||
    '<p class="empty">' +
      (mode === "alerts"
        ? "No alerts at the current settings."
        : "No matching detections.") +
      "</p>";
  paintIcons();
}
function render() {
  feed(a);
  for (const id of ["sample", "scenario", "simulate", "rerun"])
    $(id).disabled = !!worker;
  $("incidentReport").disabled = !!worker;
  $("progress").hidden = !worker;
  document.querySelector("[data-view=library]").disabled = !!worker;
  $("status").textContent = worker
    ? "Analyzing"
    : run.partial
      ? "Partial index"
      : "Indexed";
  for (const id of ["export", "upload", "ask", "save"])
    $(id).disabled = !!worker || !a.frames.length;
  $("save").hidden = !!run.demo;
  if (run.sim)
    $("status").textContent =
      a.frames.length + "/" + run.raw.length + " samples";
  $("badge").textContent = a.alerts.length;
  $("summary").textContent = summary(a);
  $("counts").innerHTML =
    stat("Frames", a.frames.length) +
    stat("Peak objects", peak(a.frames).best) +
    stat(
      run.sim ? "Entries" : "Crossings",
      a.zone || run.sim ? a.entries.length : "—",
    );
  $("zoneText").textContent =
    (a.zone
      ? "Amber rectangle · " + a.dwell + " s dwell alert"
      : "No zone selected") +
    " · " +
    Math.round(a.threshold * 100) +
    "% confidence · Screen coordinates";
  if (run.sim)
    $("zoneText").textContent =
      "Gate dwell ≥ 60 s between 22:00 and 06:00 · Restricted storage · Battery ≤ 20% · Link gap > 5 s";
  $("pins").innerHTML = a.alerts
    .map(
      (r) =>
        '<button title="' +
        r.title +
        '" data-frame="' +
        r.id +
        '" style="left:' +
        (run.sim
          ? (100 * (r.id - 1)) / Math.max(1, run.raw.length - 1)
          : (100 * r.t) / (video.duration || a.frames.at(-1)?.t || 1)) +
        '%"></button>',
    )
    .join("");
  lastPanel = -1;
  draw();
  panel();
  if (!$("evidence").hidden) filter();
}
function apply() {
  a = new Analyst(run);
  run.raw.forEach((f) => a.ingest(f));
  render();
  $("reply").replaceChildren();
  $("reason").replaceChildren();
}
function point(e) {
  const [x, y, w, h] = viewport();
  const clamp = (n) => Math.max(0, Math.min(1, n));
  return [clamp((e.offsetX - x) / w), clamp((e.offsetY - y) / h)];
}
$("edit").onclick = () => {
  video.pause();
  drawing = !drawing;
  start = null;
  preview = null;
  canvas.classList.toggle("drawing", drawing);
  $("edit").textContent = drawing ? "Cancel drawing" : "Draw zone";
  if (drawing) {
    canvas.scrollIntoView({ block: "center" });
    notify("Drag across the video to mark a review area.");
  }
  draw();
};
canvas.onpointerdown = (e) => {
  if (drawing) {
    canvas.setPointerCapture(e.pointerId);
    start = point(e);
  }
};
canvas.onpointermove = (e) => {
  if (!drawing || !start) return;
  const [x, y] = point(e),
    [u, v] = start;
  preview = [Math.min(x, u), Math.min(y, v), Math.max(x, u), Math.max(y, v)];
  draw();
};
canvas.onpointerup = () => {
  if (!drawing) {
    $("play").click();
    return;
  }
  if (
    preview &&
    preview[2] - preview[0] > 0.025 &&
    preview[3] - preview[1] > 0.025
  ) {
    run.zone = preview;
    $("edit").click();
    apply();
    notify("Watch zone updated. Indexed frames rechecked.");
  } else {
    start = null;
    preview = null;
    draw();
  }
};
$("settings").onclick = () => {
  video.pause();
  $("radius").value = run.radius || "";
  $("restricted").checked = !!run.restricted;
  $("threshold").value = Math.round(run.threshold * 100);
  $("dwell").value = run.dwell;
  $("rules").showModal();
};
$("clearZone").onclick = () => {
  run.zone = null;
  $("rules").close();
  apply();
};
$("ruleForm").onsubmit = (e) => {
  e.preventDefault();
  run.radius = +$("radius").value;
  run.restricted = $("restricted").checked;
  run.threshold = +$("threshold").value / 100;
  run.dwell = +$("dwell").value;
  $("rules").close();
  apply();
};
$("play").onclick = () => {
  if (run.sim) return playSim();
  if (video.paused)
    video.play().catch(() => notify("Cannot play this video. Try H.264 MP4."));
  else video.pause();
};
function playback() {
  $("play").innerHTML =
    '<i data-lucide="' +
    ((run?.sim ? !simTimer : video.paused) ? "play" : "pause") +
    '"></i>';
  paintIcons();
  if (!video.paused) requestAnimationFrame(tick);
}
function tick() {
  draw();
  if (!video.paused) requestAnimationFrame(tick);
}
video.onplay = video.onpause = playback;
video.onloadedmetadata = () => {
  video.playbackRate = parseFloat($("speed").value);
  render();
};
video.onseeked = video.ontimeupdate = draw;
new ResizeObserver(draw).observe(canvas);
$("seek").oninput = (e) => {
  if (run.sim) {
    pauseSim();
    simId = Math.round(+e.target.value) + 1;
    while (a.frames.length < simId) a.ingest(run.raw[a.frames.length]);
    render();
    return;
  }
  video.currentTime = +e.target.value;
  draw();
};
$("speed").onchange = (e) => (video.playbackRate = parseFloat(e.target.value));
$("back").onclick = () => jump(Math.max(1, (current?.id || 1) - 1));
$("forward").onclick = () =>
  jump(Math.min(a.frames.length, (current?.id || 0) + 1));
$("boxes").onclick = () => {
  $("boxes").classList.toggle("active", (showBoxes = !showBoxes));
  draw();
};
$("full").onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.querySelector(".player").requestFullscreen?.();
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.frame) jump(+b.dataset.frame);
  if (b.dataset.view) view(b.dataset.view);
  if (b.dataset.panel) {
    mode = b.dataset.panel;
    lastPanel = -1;
    draw();
    panel();
  }
  if (b.hasAttribute("data-close")) b.closest("dialog").close();
});
$("upload").onclick = () => {
  pauseSim();
  video.pause();
  $("importer").showModal();
};
let timeout, previousRun;
function watchWorker() {
  clearTimeout(timeout);
  timeout = setTimeout(
    () => finish("No frame progress for 90 seconds. Try a shorter H.264 clip."),
    90000,
  );
}
function finish(error) {
  clearTimeout(timeout);
  const fallback = previousRun;
  previousRun = null;
  worker?.terminate();
  worker = null;
  if (error) {
    notify(error);
    if (!a.frames.length) {
      if (fallback) setRun(fallback);
      else demo();
      return;
    }
    run.partial = true;
    run.name += " (partial)";
    $("name").textContent = run.name;
  } else notify("Analysis complete · " + a.frames.length + " frames indexed");
  render();
}
$("cancel").onclick = () =>
  finish("Analysis stopped. Completed frames retained if available.");
$("importForm").onsubmit = async (e) => {
  e.preventDefault();
  analyze(
    $("file").files[0],
    $("sensor").files[0],
    $("camera").value === "ground",
  );
};
$("rerun").onclick = async () => {
  const original = run;
  $("rerun").disabled = true;
  try {
    const response = await fetch("./" + original.clip + ".mp4");
    if (!response.ok) throw Error("Video download failed.");
    const file = new File([await response.blob()], original.clip + ".mp4", {
      type: "video/mp4",
    });
    if (original === run && !worker)
      await analyze(file, null, original.ground, original);
  } catch (e) {
    notify(e.message);
  } finally {
    $("rerun").disabled = !!worker;
  }
};
async function analyze(blob, csv, ground, preset = {}) {
  try {
    if (csv?.size > 1024 * 1024)
      throw Error("Choose a telemetry file under 1 MB.");
    const telemetry = parseTelemetry(csv ? await csv.text() : "");
    $("importer").close();
    previousRun = run;
    worker = new Worker("./vision.js");
    watchWorker();
    setRun({
      key: crypto.randomUUID(),
      blob,
      raw: [],
      name: blob.name,
      telemetry,
      ground,
      zone: preset.zone ?? null,
      restricted: !!preset.restricted,
      threshold: preset.threshold ?? 0.6,
      dwell: preset.dwell ?? 10,
    });
    $("state").textContent =
      "Opening video and loading " + (ground ? "YOLO11n" : "YOLOv8n") + "…";
    const progress = document.querySelector("progress");
    progress.removeAttribute("value");
    worker.onmessage = ({ data }) => {
      watchWorker();
      if (data.error) return finish(data.error);
      if (data.total) progress.max = data.total;
      if (data.done) return finish();
      if (data.frame) {
        const n = a.alerts.length;
        run.raw.push(data.frame);
        let f;
        try {
          f = a.ingest(data.frame);
        } catch (e) {
          run.raw.pop();
          return finish(e.message);
        }
        progress.value = f.id;
        $("state").textContent =
          f.id + " / " + progress.max + " frames · " + clock(f.t);
        if (n < a.alerts.length)
          notify(a.alerts.at(-1).title + " · " + clock(f.t));
        if (f.id === 1 || f.id % 10 === 0 || n < a.alerts.length) render();
      }
    };
    worker.onerror = (e) =>
      finish(e.message || "Video analysis failed. Try Chrome or Edge.");
    worker.postMessage({ blob, ground });
  } catch (e) {
    $("importer").close();
    if (worker) finish(e.message);
    else notify(e.message);
  }
}
$("save").onclick = async () => {
  try {
    await (await db()).put("runs", run);
    notify("Video and index saved in this browser.");
  } catch {
    notify("Could not save locally. Check browser storage space.");
  }
};
async function library() {
  $("prior").replaceChildren();
  const store = await db();
  const keys = await store.getAllKeys("runs");
  const list = $("saved");
  list.replaceChildren();
  function row(name, open, del) {
    const div = document.createElement("div");
    div.className = "saved";
    const b = document.createElement("button");
    b.textContent = name;
    b.onclick = open;
    div.append(b);
    if (del) {
      const d = document.createElement("button");
      d.textContent = "Delete";
      d.onclick = del;
      div.append(d);
    }
    list.append(div);
  }
  for (const [key, ex] of Object.entries(examples))
    row(ex.name + " · Video", () => demo(key));
  for (const k of keys) {
    const item = await store.get("runs", k);
    row(
      item.name + " · " + item.raw.length + " frames",
      async () => setRun(await store.get("runs", k)),
      async () => {
        if (confirm("Delete the local copy of this video and index?")) {
          await store.delete("runs", k);
          library();
        }
      },
    );
  }
}
for (const k of kinds) $("kind").add(new Option(k, k));
function filter() {
  rows = a.search({
    kind: $("kind").value,
    color: $("color").value,
    track: +$("track").value,
    from: +$("from").value,
    to: $("to").value === "" ? Infinity : +$("to").value,
  });
  const term = $("find").value.trim().toLowerCase();
  if (term)
    rows = rows.filter((f) => f.description.toLowerCase().includes(term));
  $("total").textContent = rows.length + " frames · Page " + (page + 1);
  $("results").innerHTML =
    rows
      .slice(page * 20, page * 20 + 20)
      .map(
        (f) =>
          '<button class="result" data-frame="' +
          f.id +
          '"><b>#' +
          f.id +
          "</b><time>" +
          when(f.t) +
          "</time><span>" +
          (run.sim
            ? f.description
            : f.boxes
                .map((b) => (b.color || "") + " " + b.kind + " #" + b.track)
                .join(", ") || "No detection") +
          "</span><small>" +
          (f.telemetry
            ? f.telemetry.alt + " m · " + f.telemetry.bat + "%"
            : "No telemetry") +
          "</small></button>",
      )
      .join("") || '<p class="empty">No matching frames.</p>';
  $("prev").disabled = !page;
  $("next").disabled = (page + 1) * 20 >= rows.length;
}
$("filters").oninput = () => {
  page = 0;
  filter();
};
$("filters").onreset = () =>
  queueMicrotask(() => {
    page = 0;
    filter();
  });
$("filters").onsubmit = (e) => e.preventDefault();
$("prev").onclick = () => {
  page--;
  filter();
};
$("next").onclick = () => {
  page++;
  filter();
};
function download(file, text, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$("export").onclick = () =>
  download(
    "flight.json",
    JSON.stringify(
      {
        source: run.name,
        model: run.sim ? "Caption parser" : "YOLOv8n VisDrone",
        simulatedTelemetry: !!run.demo && !!run.telemetry.length,
        partial: !!run.partial,
        summary: summary(a),
        ...a,
      },
      null,
      2,
    ),
    "application/json",
  );
$("csv").onclick = () =>
  download(
    "frames.csv",
    [
      "frame,seconds,altitude_m,battery_pct,track,kind,color,score,description",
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
            f.description.replaceAll(",", " /"),
          ].join(","),
        ),
      ),
    ].join("\n"),
    "text/csv",
  );
$("ask").onclick = () => {
  pauseSim();
  video.pause();
  $("chat").showModal();
  $("question").focus();
};
for (const q of [
  "What objects were in the video?",
  "When were the most cars visible?",
  "What triggered alerts?",
  "What was the lowest battery?",
  "What should I review first?",
  "How many entries were there?",
]) {
  const b = document.createElement("button");
  b.textContent = q;
  b.onclick = () => {
    $("question").value = q;
    $("askForm").requestSubmit();
  };
  $("prompts").append(b);
}
$("askForm").onsubmit = (e) => {
  e.preventDefault();
  if ($("askForm").querySelector("button").disabled) return;
  const question = $("question").value,
    result = answer(a, question, lastSubject);
  lastSubject = result.subject;
  function present(result) {
    $("reply").innerHTML =
      "<b>" +
      result.tool +
      "</b>" +
      result.text +
      "<div>" +
      result.refs
        .map((id) => btn(id, "#" + id + " · " + when(a.frames[id - 1].t)))
        .join("") +
      "</div>";
  }
  present(result);
  $("reason").textContent = "";
  if (!$("llm").checked) return;
  $("reason").textContent = "Loading Qwen2.5…";
  model ??= new Worker(new URL("./language.js", import.meta.url), {
    type: "module",
  });
  const ask = $("askForm").querySelector("button");
  ask.disabled = true;
  const fail = () => {
    $("reason").textContent =
      "Qwen unavailable. Indexed evidence is shown above.";
    ask.disabled = false;
    model?.terminate();
    model = null;
  };
  model.onerror = fail;
  model.onmessage = ({ data }) => {
    if (data.error) return fail();
    if (data.text) {
      const routes = {
        SUMMARY: "summary",
        ALERTS: "alerts",
        FLIGHT: "battery altitude",
        OBJECTS: "what objects were visible",
        CROSSINGS: "zone crossings",
        PEOPLE: "people",
      };
      const code = data.text
        .trim()
        .toUpperCase()
        .match(/^[A-Z]+/)?.[0];
      const suggested = Object.hasOwn(routes, code)
        ? answer(a, routes[code])
        : null;

      $("reason").textContent =
        "Qwen2.5 · " +
        (suggested
          ? "Suggested lookup: " + suggested.tool
          : "No supported lookup selected");
      if (suggested && suggested.tool !== result.tool) {
        const b = document.createElement("button");
        b.textContent = "See " + suggested.tool.toLowerCase();
        b.onclick = () => present(suggested);
        $("reason").append(b);
      }
      ask.disabled = false;
    } else $("reason").textContent = "Loading Qwen2.5 · " + data.progress + "%";
  };
  model.postMessage({
    question,
    base: new URL("./", location.href).href,
  });
};
paintIcons();
$("llm").onchange = () => {
  if (!$("llm").checked) {
    model?.terminate();
    model = null;
    $("reason").replaceChildren();
    $("askForm").querySelector("button").disabled = false;
  }
};
$("review").inert = true;
const initial = new URLSearchParams(location.search).get("clip");
demo(Object.hasOwn(examples, initial) ? initial : "delivery").catch((e) => {
  console.error(e);
  $("review").inert = false;
  notify("Could not load the sample flight. Refresh or choose a video.");
});

$("historyKind").innerHTML = $("kind").innerHTML;
$("historyColor").innerHTML = $("color").innerHTML;
$("historyForm").onsubmit = async (e) => {
  e.preventDefault();
  const prior = $("prior");
  prior.replaceChildren();
  try {
    const store = await db();
    for (const key of await store.getAllKeys("runs")) {
      const item = await store.get("runs", key);
      if (!item) continue;
      const kind = $("historyKind").value,
        color = $("historyColor").value;
      const frames = item.raw.filter((f) =>
        f.boxes.some(
          (b) =>
            b.score >= item.threshold &&
            (!kind || kind === b.kind) &&
            (!color || color === b.color),
        ),
      );
      if (!frames.length) continue;
      const b = document.createElement("button");
      b.textContent =
        item.name +
        " · " +
        frames.length +
        " frames · first at " +
        clock(frames[0].t);
      b.onclick = async () => {
        const saved = await store.get("runs", key);
        if (saved) {
          setRun(saved);
          jump(frames[0].id);
        }
      };
      prior.append(b);
    }
    if (!prior.children.length)
      prior.textContent =
        "No matching saved footage. Save a local recording first.";
  } catch {
    notify("Browser storage unavailable.");
  }
};
$("incidentReport").onclick = () =>
  download(
    "incident-brief.txt",
    [
      run.name,
      run.sim ? "SIMULATION · property time" : "VIDEO REVIEW · elapsed time",
      summary(a),
      a.zone ? "Image zone: " + a.zone.join(", ") : "",
      ...a.alerts.map((r) =>
        [
          r.severity + " · " + r.title,
          when(r.t) + " · Frame " + r.id,
          a.frames[r.id - 1].description,
          r.detail,
          r.recommendation,
        ].join("\n"),
      ),
    ].join("\n\n"),
    "text/plain",
  );
