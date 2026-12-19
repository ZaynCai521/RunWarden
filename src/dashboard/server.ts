import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { basename } from "node:path";
import { auditDirectory, workspaceIdFor } from "../audit/log.js";
import { auditReader } from "./reader.js";

export async function startDashboard(root = auditDirectory()) {
  const read = auditReader(root);
  const token = randomBytes(24).toString("hex");
  const current = { id: workspaceIdFor(process.cwd()), name: basename(process.cwd()) };
  const assets = new Map([
    ["/", ["index.html", "text/html"]],
    ["/app.js", ["app.js", "text/javascript"]],
    ["/style.css", ["style.css", "text/css"]],
  ]);
  let origin = "";
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
    res.setHeader("Referrer-Policy", "no-referrer");
    if (
      req.method !== "GET" ||
      "http://" + req.headers.host !== origin ||
      (req.headers.origin && req.headers.origin !== origin)
    ) {
      res.writeHead(403).end();
      return;
    }
    try {
      if (req.url === "/api/audit") {
        if (req.headers.authorization !== "Bearer " + token) {
          res.writeHead(403).end();
          return;
        }
        const data = await read();
        const etag = `"${data.revision}"`;
        res.setHeader("ETag", etag);
        if (req.headers["if-none-match"] === etag) {
          res.writeHead(304).end();
          return;
        }
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ ...data, current }));
        return;
      }
      const asset = assets.get(req.url ?? "");
      if (!asset) {
        res.writeHead(404).end();
        return;
      }
      const body = await readFile(new URL("../../../web/" + asset[0], import.meta.url));
      res.setHeader("Content-Type", asset[1] + "; charset=utf-8");
      res.end(body);
    } catch {
      res.writeHead(500).end("Could not read dashboard data.");
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No local port available");
  origin = "http://127.0.0.1:" + address.port;
  return { server, url: origin + "/#" + token };
}
