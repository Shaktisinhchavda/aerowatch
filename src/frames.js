// One hidden decoder per source supplies thumbnails and the images the analyst looks at.
// Requests run one at a time, because a video element can only seek to one place.
let source, clip, queue;
function wait(type, start) {
  return new Promise((resolve, reject) => {
    const done = (error) => {
      clearTimeout(timer);
      clip.removeEventListener(type, ok);
      clip.removeEventListener("error", bad);
      error ? reject(error) : resolve();
    };
    const ok = () => done(),
      bad = () => done(Error("This frame could not be opened."));
    const timer = setTimeout(bad, 15000);
    clip.addEventListener(type, ok);
    clip.addEventListener("error", bad);
    start();
  });
}
export function useSource(url) {
  if (source === url) return;
  source = url;
  clip?.removeAttribute("src");
  clip?.load();
  clip = document.createElement("video");
  clip.muted = true;
  clip.preload = "auto";
  queue = wait("loadeddata", () => (clip.src = url));
  queue.catch(() => {});
}
function draw(t, size, rect, canvas) {
  const mine = source;
  const job = queue.then(async () => {
    if (mine !== source) throw Error("The recording changed.");
    await wait("seeked", () => (clip.currentTime = t + 0.0001));
    const W = clip.videoWidth,
      H = clip.videoHeight;
    let [x, y, w, h] = [0, 0, 1, 1];
    if (rect) {
      // Keep the surroundings: at least a quarter of the frame, centred on the object.
      const side = Math.min(
        1,
        Math.max(0.25, 2.4 * Math.max(rect[2], rect[3])),
      );
      w = h = side;
      x = Math.min(1 - side, Math.max(0, rect[0] + rect[2] / 2 - side / 2));
      y = Math.min(1 - side, Math.max(0, rect[1] + rect[3] / 2 - side / 2));
    }
    const scale = rect
      ? size / Math.max(w * W, h * H)
      : Math.min(1, size / Math.max(W, H));
    canvas.width = Math.round(w * W * scale);
    canvas.height = Math.round(h * H * scale);
    canvas
      .getContext("2d")
      .drawImage(
        clip,
        x * W,
        y * H,
        w * W,
        h * H,
        0,
        0,
        canvas.width,
        canvas.height,
      );
    return canvas;
  });
  queue = job.catch(() => {});
  return job;
}
export async function grab(f, rect, size = 640) {
  const canvas = await draw(f.t, size, rect, document.createElement("canvas"));
  return canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
}
export function thumb(canvas, t, rect) {
  draw(t, 320, rect, canvas).catch(() => canvas.classList.add("missing"));
}
