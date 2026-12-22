import { browserAnswer } from "./watch.js";
import { incident } from "./incidents.js";
import { clock } from "./agent.js";
import { enabled, queryModel, provider } from "./provider.js";
import reports from "./reviews.json?raw";
const reviews = JSON.parse(reports);
const $ = (id) => document.getElementById(id);
let shown, controller;
function match(entry, input) {
  return entry && JSON.stringify(entry.input) === JSON.stringify(input)
    ? entry.answer
    : null;
}
export function material(a, r, run) {
  const data = incident(a, r);
  const stored = run.assessments?.[data.key];
  const cached = reviews[run.clip + "-" + r.id + "-" + r.title];
  const generated = match(stored, data.input);
  const answer = generated || match(cached, data.input);
  return {
    ...data,
    answer,
    generated: !!generated,
    decision: run.decisions?.[data.key] || "Open",
  };
}
export function closeCase() {
  controller?.abort();
  controller = null;
  shown = null;
  $("case").hidden = true;
}
export function displayCase(a, run, r, video, onUpdate) {
  if (!r || a.sim) {
    closeCase();
    return;
  }
  const c = material(a, r, run);
  const signature = JSON.stringify([
    c.key,
    c.input,
    c.decision,
    c.answer,
    enabled(),
  ]);
  if (shown?.a === a && signature === shown.signature) return;
  closeCase();
  const identity = (shown = { a, signature });
  $("case").hidden = false;
  $("caseTitle").textContent = r.title;
  $("caseFacts").textContent =
    c.facts.join("  ·  ") +
    (a.frames[r.id - 1].siteTime
      ? "  ·  " + a.frames[r.id - 1].siteTime + " local"
      : "");
  $("caseContext").textContent = c.context;
  $("caseAction").textContent = c.action;
  $("caseAnswer").textContent = c.answer?.answer || "";
  $("caseModel").textContent = c.answer
    ? c.answer.model + (c.generated ? " · generated here" : " · precomputed")
    : "";
  $("caseState").value = c.decision;
  $("caseState").onchange = () => {
    (run.decisions ??= {})[c.key] = $("caseState").value;
    onUpdate("Review updated. Save to keep it in the library.");
  };
  $("caseSteps").replaceChildren();
  const previews = [];
  for (const [index, f] of c.frames.entries()) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.frame = f.id;
    const thumb = document.createElement("canvas");
    thumb.width = 240;
    thumb.height = 135;
    const label = document.createElement("span");
    label.textContent =
      (f.id === r.id ? "Trigger" : index === 0 ? "Start" : "During") +
      " · #" +
      f.id;
    const stamp = document.createElement("small");
    stamp.textContent = clock(f.t);
    button.title = f.note || f.description;
    button.append(thumb, label, stamp);
    $("caseSteps").append(button);
    previews.push({ thumb, t: f.t });
  }
  const ctrl = (controller = new AbortController());
  // One extra decoder for all three previews, released immediately on selection change.
  if (video.src) {
    const clip = document.createElement("video");
    clip.muted = true;
    clip.preload = "metadata";
    const release = () => {
      clip.onseeked = clip.onloadedmetadata = clip.onerror = null;
      clip.removeAttribute("src");
      clip.load();
    };
    ctrl.signal.addEventListener("abort", release, { once: true });
    let i = 0;
    const next = () => {
      if (i >= previews.length) return release();
      clip.currentTime = previews[i].t + 0.0001;
    };
    clip.onloadedmetadata = next;
    clip.onerror = () => {
      for (const item of previews) item.thumb.hidden = true;
      release();
    };
    clip.onseeked = () => {
      const ctx = previews[i++].thumb.getContext("2d");
      const ratio = Math.min(240 / clip.videoWidth, 135 / clip.videoHeight);
      const w = ratio * clip.videoWidth,
        h = ratio * clip.videoHeight;
      ctx.drawImage(clip, (240 - w) / 2, (135 - h) / 2, w, h);
      next();
    };
    clip.src = video.src;
  }
  const analyze = $("caseAnalyze");
  analyze.hidden = r.type === "flight" || (!enabled() && !!c.answer);
  analyze.disabled = false;
  analyze.textContent = c.answer
    ? "Reassess"
    : enabled()
      ? "Analyze sequence"
      : "Analyze with SmolVLM · 1.45 GB";
  analyze.onclick = async () => {
    analyze.textContent = "Stop analysis";
    analyze.onclick = () => {
      closeCase();
      onUpdate("Analysis stopped.");
    };
    $("caseModel").textContent = "Reviewing with " + provider.model + "…";
    try {
      const answer = enabled()
        ? await queryModel(c.input, ctrl.signal)
        : await browserAnswer(c.input, ctrl.signal, (status) => {
            if (shown === identity) $("caseModel").textContent = status;
          });
      if (shown !== identity) return;
      (run.assessments ??= {})[c.key] = { input: c.input, answer };
      // A live rerun can produce identical text. Clear the pending controls even then.
      closeCase();
      onUpdate("Analysis linked to the incident.");
    } catch (e) {
      if (shown === identity) {
        $("caseModel").textContent = e.message;
        analyze.textContent = "Retry analysis";
        analyze.onclick = () => {
          closeCase();
          onUpdate("Review the sequence again.");
          $("caseAnalyze").click();
        };
      }
    }
  };
}
