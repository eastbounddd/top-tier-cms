import https from "node:https";
// On3 sits behind Cloudflare, which answers 403 to the Chrome User-Agent that Node's fetch sent.
// A plain node:https request with an honest bot User-Agent is accepted. robots.txt allows this path for other agents.
export const ON3_USER_AGENT = "TopTierStateBot/1.0 (+https://www.toptierstate.net)";
const MAX_BYTES = 4_000_000;
export class On3HttpError extends Error {
  constructor(readonly status: number, note = "") {
    super(`On3 HTTP ${status}${note}`);
  }
}
export function fetchOn3Html(source: string, timeoutMs = 6000) {
  return new Promise<string>((resolve, reject) => {
    const url = new URL(source);
    if (url.protocol !== "https:" || url.hostname !== "www.on3.com") {
      reject(new Error("Refusing to fetch a non-On3 URL"));
      return;
    }
    let settled = false;
    const finish = (done: () => void) => { if (!settled) { settled = true; clearTimeout(timer); done(); } };
    const request = https.request({
      host: url.hostname, path: url.pathname + url.search, method: "GET",
      headers: { "User-Agent": ON3_USER_AGENT, Accept: "text/html" },
    }, response => {
      const status = response.statusCode ?? 0;
      if (status !== 200) {
        const ray = response.headers["cf-ray"];
        response.resume();
        finish(() => reject(new On3HttpError(status, ray ? ` cf-ray ${String(ray)}` : "")));
        return;
      }
      const chunks: Buffer[] = [];
      let bytes = 0;
      response.on("data", (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > MAX_BYTES) { request.destroy(new Error("On3 response too large")); return; }
        chunks.push(chunk);
      });
      response.on("end", () => finish(() => resolve(Buffer.concat(chunks).toString("utf8"))));
      response.on("error", error => finish(() => reject(error)));
    });
    const timer = setTimeout(() => request.destroy(new Error("On3 request timed out")), timeoutMs);
    request.on("error", error => finish(() => reject(error)));
    request.end();
  });
}
