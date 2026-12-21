const groundLabels = [
  "person",
  "bicycle",
  "car",
  "motorcycle",
  null,
  "bus",
  null,
  "truck",
];
const aerialLabels = [
  "person",
  "person",
  "bicycle",
  "car",
  "van",
  "truck",
  "tricycle",
  "tricycle",
  "bus",
  "motorcycle",
];
export function iou([x, y, w, h], [u, v, a, b]) {
  const intersection =
    Math.max(0, Math.min(x + w, u + a) - Math.max(x, u)) *
    Math.max(0, Math.min(y + h, v + b) - Math.max(y, v));
  return intersection / (w * h + a * b - intersection || 1);
}
function shade(pixels, x, y, w, h) {
  const votes = {};
  for (let j = Math.floor(y - h * 0.24); j <= y + h * 0.24; j += 2) {
    for (let i = Math.floor(x - w * 0.24); i <= x + w * 0.24; i += 2) {
      const k = (j * 640 + i) * 4,
        r = pixels[k],
        g = pixels[k + 1],
        b = pixels[k + 2];
      const color =
        r > g * 1.45 && r > b * 1.25 && r > 95
          ? "red"
          : b > r * 1.4 && b > g * 1.18 && b > 80
            ? "blue"
            : Math.min(r, g, b) > 165
              ? "white"
              : Math.max(r, g, b) < 82
                ? "dark"
                : "gray";
      votes[color] = (votes[color] || 0) + 1;
    }
  }
  const [best, n] = Object.entries(votes).sort((a, b) => b[1] - a[1])[0] || [];
  return n > Object.values(votes).reduce((a, b) => a + b, 0) * 0.4
    ? best
    : null;
}
export async function detect(model, ort, ctx, frame, ground = false) {
  const labels = ground ? groundLabels : aerialLabels;
  const scale = Math.min(640 / frame.displayWidth, 384 / frame.displayHeight);
  const w = frame.displayWidth * scale,
    h = frame.displayHeight * scale,
    x = (640 - w) / 2,
    y = (384 - h) / 2;
  ctx.fillStyle = "#727272";
  ctx.fillRect(0, 0, 640, 384);
  ctx.drawImage(frame, x, y, w, h);
  const pixels = ctx.getImageData(0, 0, 640, 384).data,
    n = 640 * 384;
  const rgb = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    rgb[i] = pixels[4 * i] / 255;
    rgb[i + n] = pixels[4 * i + 1] / 255;
    rgb[i + n * 2] = pixels[4 * i + 2] / 255;
  }
  const { boxes, output0 } = await model.run({
    images: new ort.Tensor("float32", rgb, [1, 3, 384, 640]),
  });
  const predictions = ground ? output0 : boxes;
  const count = predictions.dims[2],
    data = predictions.data,
    candidates = [];
  for (let i = 0; i < count; i++) {
    let score = 0.4,
      kind;
    for (let j = 0; j < labels.length; j++) {
      const p = data[(4 + j) * count + i];
      if (p > score) {
        kind = labels[j];
        score = p;
      }
    }
    if (!kind) continue;
    const cx = data[i],
      cy = data[i + count],
      bw = data[i + count * 2],
      bh = data[i + count * 3];
    const left = Math.max(cx - bw / 2, x),
      top = Math.max(cy - bh / 2, y),
      right = Math.min(cx + bw / 2, x + w),
      bottom = Math.min(cy + bh / 2, y + h);
    if (right - left < 2 || bottom - top < 2) continue;
    candidates.push({
      kind,
      score: +score.toFixed(3),
      rect: [
        (left - x) / w,
        (top - y) / h,
        (right - left) / w,
        (bottom - top) / h,
      ].map((n) => +n.toFixed(4)),
    });
  }
  const kept = [];
  for (const b of candidates.sort((a, b) => b.score - a.score)) {
    if (kept.some((a) => iou(a.rect, b.rect) > 0.5)) continue;
    const [u, v, a, d] = b.rect;
    if (["car", "truck", "van", "bus"].includes(b.kind))
      b.color = shade(
        pixels,
        x + (u + a / 2) * w,
        y + (v + d / 2) * h,
        a * w,
        d * h,
      );
    kept.push(b);
    if (kept.length === 60) break;
  }
  return kept;
}
