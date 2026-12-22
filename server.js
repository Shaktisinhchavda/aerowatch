import http from "node:http";
import { existsSync } from "node:fs";
import sirv from "sirv";
import { makeApi, provider } from "./analyst-api.js";
if (!existsSync("dist/index.html")) throw Error("Run npm run build first.");
const api = makeApi();
const files = sirv("dist", {
  etag: true,
  gzip: true,
  setHeaders(res, path) {
    if (path.startsWith("/assets/"))
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  },
});
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 4175);
http
  .createServer((req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    const missing = () => {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("Not found");
    };
    api(req, res, () => files(req, res, missing)).catch(() => {
      if (!res.headersSent) res.writeHead(400);
      res.end();
    });
  })
  .listen(port, host, () =>
    console.log("AeroWatch", provider(process.env).model, "http://" + host + ":" + port),
  );
