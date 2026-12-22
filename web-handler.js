// Lets the same API run on hosts that use web Request and Response, such as Vercel.
import { Readable } from "node:stream";
import { makeApi } from "./analyst-api.js";

export function webHandler(env = process.env, send = fetch) {
  // The host sets x-forwarded-for itself, so visitors cannot forge it.
  const api = makeApi({ ...env, TRUST_PROXY: "1" }, send);
  return (request) =>
    new Promise((resolve, reject) => {
      const { pathname } = new URL(request.url);
      const headers = Object.fromEntries(request.headers);
      headers.host ??= new URL(request.url).host;
      const req = Object.assign(
        request.body ? Readable.fromWeb(request.body) : Readable.from([]),
        { url: pathname, method: request.method, headers },
      );
      let head;
      const res = {
        writeHead: (status, headers) => (head = { status, headers }),
        end: (body) => resolve(new Response(body, head)),
        on: (event, stop) =>
          event === "close" && request.signal.addEventListener("abort", stop),
      };
      api(req, res, () =>
        resolve(new Response("Not found", { status: 404 })),
      ).catch(reject);
    });
}
// One instance, so both endpoints share it when the host runs them together.
export const handle = webHandler();
