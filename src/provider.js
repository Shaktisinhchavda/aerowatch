// The model lives behind this site's own API: Ollama in development, Gemini in production.
export const engine = { ready: false, type: "", model: "" };
export async function connect() {
  try {
    const r = await fetch("./api/config", {
      signal: AbortSignal.timeout(6000),
    });
    const config = r.ok ? await r.json() : {};
    Object.assign(engine, { ready: false }, config);
  } catch {
    engine.ready = false;
  }
  return engine.ready;
}
export async function call(body, signal) {
  const r = await fetch("./api/agent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const data = await r.json().catch(() => ({}));
  signal?.throwIfAborted();
  if (!r.ok)
    throw Object.assign(Error(data.error || "The analyst is offline."), {
      status: r.status,
      retry: data.retry,
    });
  return data;
}
// Waits out a per-minute limit instead of failing. onWait gets the seconds, then 0.
export async function patient(body, signal, onWait = () => {}) {
  for (let i = 0; ; i++)
    try {
      return await call(body, signal);
    } catch (e) {
      if (!e.retry || i === 3 || signal?.aborted) throw e;
      onWait(e.retry);
      await new Promise((done, stop) => {
        const timer = setTimeout(done, e.retry * 1000);
        signal?.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            stop(signal.reason);
          },
          { once: true },
        );
      });
      onWait(0);
    }
}
