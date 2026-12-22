import http from "node:http";
import sirv from "sirv";
import { makeApi, provider } from "./analyst-api.js";
import { existsSync } from "node:fs";
if (!existsSync("dist/index.html")) throw Error("Run npm run build first.");
const api = makeApi();
const files = sirv("dist", { etag: true });
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 4175);
http
  .createServer((req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    api(req, res, () => files(req, res)).catch(() => {
      res.writeHead(400);
      res.end();
    });
  })
  .listen(port, host, () =>
    console.log(
      "AeroWatch",
      provider(process.env).model,
      "http://" + host + ":" + port,
    ),
  );
