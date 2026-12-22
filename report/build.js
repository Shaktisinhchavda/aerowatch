// Prints report/report.html to report/AeroWatch-report.pdf. Pass the public app address as an argument. Figures come from tmp/ (run report/figures.js first).
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
const b = await chromium.launch({ channel: "chrome" });
const p = await b.newPage();
await p.goto(pathToFileURL("report/report.html").href, {
  waitUntil: "networkidle",
});
const app = process.argv[2];
if (!app) console.warn("No app address given, so the report has no app link.");
await p.evaluate((app) => {
  const link = document.querySelector(".links a");
  if (!app) return link.remove();
  link.href = app;
  link.textContent = "Live app: " + new URL(app).host;
}, app);
const missing = await p.evaluate(() =>
  [...document.images].filter((i) => !i.naturalWidth).map((i) => i.src),
);
if (missing.length || (await p.innerText("body")).includes("{{"))
  throw Error("Unfinished report: " + missing.join(", "));
await p.pdf({
  path: "report/AeroWatch-report.pdf",
  preferCSSPageSize: true,
  printBackground: true,
  displayHeaderFooter: true,
  headerTemplate: "<span></span>",
  footerTemplate:
    '<div style="font:8px Arial;color:#6b7f8a;width:100%;padding:0 17mm;display:flex;justify-content:space-between"><span>AeroWatch · Drone security analyst agent</span><span class="pageNumber"></span></div>',
});
await b.close();
