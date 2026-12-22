// Static deployments have no API. Uploaded media stays on-device unless an
// operator explicitly enables Gemini in a server-backed session.
export const provider = { type: "browser", model: "SmolVLM 2.2B" };
const $ = (id) => document.getElementById(id);
export function enabled() {
  return (
    provider.type === "ollama" ||
    (provider.type === "gemini" && $("useCloud").checked)
  );
}
export function modelLabel() {
  return enabled() ? provider.model : "SmolVLM 2.2B";
}
function update() {
  const remote = provider.type === "gemini",
    online = enabled();
  $("cloudOptions").hidden = !remote;
  $("engineName").textContent = online
    ? provider.model
    : "Browser · AI available";
  $("engineMode").textContent = online
    ? remote
      ? "Gemini · cloud"
      : "Ollama · local"
    : "Browser · local";
  $("engineDescription").textContent = online
    ? remote
      ? "Gemini receives your questions and retrieved evidence. Inspecting an image sends one selected frame. Bulk analysis stays in the browser."
      : "Ollama reads images and answers questions on this computer. The index supplies timestamps and alert rules."
    : "Choose Answer with AI to generate responses from the frame index with SmolVLM 2.2B. The first download is about 1.45 GB.";
  $("readHelp").textContent =
    provider.type === "ollama"
      ? "Captions use " + provider.model + " on this computer."
      : "Bulk captions run locally with SmolVLM 2.2B. The first download is about 1.45 GB.";
  $("uploadHint").textContent = $("readHelp").textContent;
  $("lookHint").textContent =
    remote && online
      ? "This sends only the selected image and question to Gemini."
      : online
        ? "Inspect the original frame with Ollama."
        : "First use downloads about 1.45 GB.";
  $("uploadInfo").textContent =
    provider.type === "ollama"
      ? "The video stays here. Selected frames are processed by local Ollama."
      : "Video decoding and object detection run in your browser.";
}
export async function configure() {
  $("useCloud").onchange = update;
  update();
  if (location.hostname.endsWith(".github.io")) return;
  try {
    const r = await fetch("./api/config", {
      signal: AbortSignal.timeout(3000),
    });
    if (!r.ok) return;
    const cfg = await r.json();
    if (["gemini", "ollama"].includes(cfg.type)) {
      Object.assign(provider, cfg);
      update();
    }
  } catch {
    /* Preview server without an API. */
  }
}
export async function queryModel(input, signal) {
  const r = await fetch("./api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...input,
      cloudConsent: provider.type === "gemini" && enabled(),
    }),
    signal,
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "Model unavailable");
  return data;
}
export async function imageQuery(blob, frame, question, signal) {
  const data = await new Promise((resolve, reject) => {
    const file = new FileReader();
    file.onload = () => resolve(file.result.split(",")[1]);
    file.onerror = reject;
    file.readAsDataURL(blob);
  });
  const result = await queryModel(
    {
      image: data,
      question:
        question ||
        "Describe visible activity and objects in one short sentence. Use only the image.",
      evidence: [{ id: frame.id, t: frame.t, observation: "Attached frame" }],
    },
    signal,
  );
  return result.answer;
}
