import { chromium } from "playwright";
import { writeFile } from "node:fs/promises";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  page.on("console", (m) => console.log(m.text().slice(0, 180)));
  await page.goto("http://localhost:5173/lot.mp4");
  const data = await page.evaluate(async () => {
    const clip = await (await fetch("./lot.mp4")).blob();
    const w = new Worker("./vision.js");
    const frames = [];
    return new Promise((res, rej) => {
      w.onmessage = ({ data }) => {
        if (data.error) rej(Error(data.error));
        if (data.frame) {
          frames.push(data.frame);
          if (frames.length % 100 === 1)
            console.log(JSON.stringify(data.frame));
        }
        if (data.done) res(frames);
      };
      w.onerror = (e) => rej(Error(e.message));
      w.postMessage(clip);
    });
  });
  console.log(data.length, data[0], data.at(-1));
  await writeFile("public/lot.json", JSON.stringify(data));
} finally {
  await browser.close();
}
