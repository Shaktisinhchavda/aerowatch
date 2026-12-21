import { chromium } from "playwright";
import { readFile, writeFile } from "node:fs/promises";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  page.on("console", (m) => console.log(m.text().slice(0, 100)));
  await page.goto(process.env.URL || "http://localhost:4174/", {
    waitUntil: "domcontentloaded",
  });
  for (const file of process.argv.slice(2)) {
    const start = Date.now();
    await page.setInputFiles("#file", file);
    const frames = await page.evaluate(
      (ground) =>
        new Promise((resolve, reject) => {
          const w = new Worker("./vision.js"),
            rows = [];
          const timeout = setTimeout(
            () => reject(Error("stalled at " + rows.length)),
            180000,
          );
          w.onmessage = ({ data }) => {
            if (data.error) reject(Error(data.error));
            if (data.frame) {
              rows.push(data.frame);
              if (rows.length % 40 === 0) console.log(rows.length);
            }
            if (data.done) {
              clearTimeout(timeout);
              w.terminate();
              resolve(rows);
            }
          };
          w.onerror = (e) => reject(Error(e.message));
          w.postMessage({
            blob: document.querySelector("#file").files[0],
            ground,
          });
        }),
      process.env.CAMERA === "ground",
    );
    console.log(file, frames.length, (Date.now() - start) / 1000);
    await writeFile(
      "tmp/" + file.split("/").pop() + ".json",
      JSON.stringify(frames),
    );
  }
} finally {
  await browser.close();
}
