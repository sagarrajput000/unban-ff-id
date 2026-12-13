/**
 * FF ID Recovery - tiny static server + ban-check proxy.
 * No dependencies. Node 18+.
 *
 * Env (optional):
 *   PORT          - port to listen on (default 3000)
 *   FF_API_URL    - full ban-check URL template, use {uid}. Sends x-api-key.
 *   FF_API_KEY    - API key for FF_API_URL.
 *
 * If FF_API_URL is not set, the server uses the public ban-check
 * endpoint that the reference site uses.
 */

const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const FF_API_URL = process.env.FF_API_URL || "";
const FF_API_KEY = process.env.FF_API_KEY || "";
const FALLBACK_URL = "https://www.ffidunban.com/api/id/{uid}";
const UPSTREAM_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8"
};

const cache = new Map();
const CACHE_MS = 3 * 60 * 1000;

function sendJson(res, code, body) {
  const data = JSON.stringify(body);
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(data),
    "Cache-Control": "no-store"
  });
  res.end(data);
}

/** Map any upstream shape to the fields the page uses. */
function normalize(raw, uid) {
  const banned =
    raw.status === "BANNED" ||
    raw.is_banned === 1 ||
    raw.is_banned === true ||
    raw.banned === true;

  const banReason =
    raw.banReason || raw.ban_reason || raw.reason || raw.message || null;

  const banDuration =
    raw.banDuration || raw.ban_duration || raw.period_text ||
    (raw.period ? `${raw.period} days` : null) || null;

  const fee = Number(raw.fee) || 299;
  const feeBefore = Number(raw.feeBefore) || 1000;

  return {
    uid,
    status: banned ? "BANNED" : "UNBANNED",
    banned,
    banReason: banned ? banReason || "Suspicious activity detected" : null,
    banDuration: banned ? banDuration : null,
    requestEnabled: banned && raw.requestEnabled !== false,
    note: raw.note || "VERIFIED BY GARENA SERVER",
    fee,
    feeBefore,
    feeNote:
      raw.feeNote ||
      "After making this fee payment, your ID will be guaranteed to get unbanned by Free Fire Official.",
    ctaLabel: raw.ctaLabel || "UNBAN ID"
  };
}

async function checkUid(uid) {
  const hit = cache.get(uid);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;

  const template = FF_API_URL || FALLBACK_URL;
  const url = template.replace("{uid}", encodeURIComponent(uid));
  const isOwn = Boolean(FF_API_URL);

  const headers = { "User-Agent": UPSTREAM_UA, Accept: "application/json" };
  if (isOwn && FF_API_KEY) {
    headers["x-api-key"] = FF_API_KEY;
    headers.Authorization = `Bearer ${FF_API_KEY}`;
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);

  try {
    const upstream = await fetch(url, { headers, signal: ctrl.signal });
    const text = await upstream.text();

    let raw;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new Error("Bad response from the ban-check service.");
    }

    if (!upstream.ok || raw.error) {
      throw new Error(raw.error || raw.message || "Ban check failed.");
    }

    const data = normalize(raw, uid);
    cache.set(uid, { at: Date.now(), data });
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function serveStatic(req, res) {
  let rel = decodeURIComponent(req.url.split("?")[0]);
  if (rel === "/") rel = "/index.html";

  const file = path.join(ROOT, path.normalize(rel));
  if (!file.startsWith(ROOT)) {
    res.writeHead(403).end("Forbidden");
    return;
  }

  fs.readFile(file, (err, buf) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache"
    });
    res.end(buf);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (url.pathname === "/api/check") {
    const uid = (url.searchParams.get("uid") || "").trim();
    if (!/^\d{6,15}$/.test(uid)) {
      sendJson(res, 400, { error: "Please enter a valid Free Fire ID." });
      return;
    }
    try {
      sendJson(res, 200, await checkUid(uid));
    } catch (err) {
      sendJson(res, 502, { error: err.message || "Ban check failed. Try again." });
    }
    return;
  }

  serveStatic(req, res);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`FF ID Recovery running on http://localhost:${PORT}`);
});
