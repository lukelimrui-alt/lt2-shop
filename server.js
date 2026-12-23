// LT2 Shop backend - zero dependencies (node http only)
// Serves the site + a tiny account-linking API:
//   POST /api/register   { username }            -> { token }
//   POST /api/balance    { token, balance }      -> { ok }
//   GET  /api/balance?user=NAME                  -> { balance, updated }
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 8080;
const DATA_FILE = path.join(__dirname, "data.json");
const MIME = {
  ".html": "text/html", ".css": "text/css", ".js": "application/javascript",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml",
};

function load() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, "utf8")); } catch { return { accounts: {} }; }
}
function save(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function send(res, code, body, type = "application/json") {
  res.writeHead(code, { "Content-Type": type, "Access-Control-Allow-Origin": "*" });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}

function readBody(req, cb) {
  let buf = "";
  req.on("data", (c) => (buf += c));
  req.on("end", () => {
    try { cb(null, JSON.parse(buf || "{}")); } catch (e) { cb(e); }
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  const data = load();

  // ---- API ----
  if (url.pathname === "/api/register" && req.method === "POST") {
    readBody(req, async (err, body) => {
      if (err || !(body.username || body.userId)) return send(res, 400, { error: "need username or userId" });
      const name = String(body.username || "").trim();
      let userId = body.userId ? Number(body.userId) || null : null;
      if (!userId && name) {
        try {
          const apiRes = await fetch("https://users.roblox.com/v1/usernames/users", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ usernames: [name], excludeBannedUsers: true }),
          });
          if (apiRes.ok) {
            const u = await apiRes.json();
            if (u.data && u.data[0]) userId = u.data[0].id || null;
          }
        } catch (e) {}
      }
      const displayName = name || ("id_" + userId);
      const key = String(userId || displayName.toLowerCase());
      const existing = data.accounts[key];
      const token = crypto.randomBytes(8).toString("hex");
      data.accounts[key] = {
        username: displayName,
        userId,
        token,
        balance: existing ? existing.balance : 0,
        updated: existing ? existing.updated : null,
      };
      data.byName = data.byName || {};
      data.byName[displayName.toLowerCase()] = key;
      save(data);
      send(res, 200, { token, username: displayName, userId });
    });
    return;
  }
  if (url.pathname === "/api/balance" && req.method === "POST") {
    readBody(req, (err, body) => {
      if (err || !body.token) return send(res, 400, { error: "need token" });
      for (const key of Object.keys(data.accounts)) {
        const acc = data.accounts[key];
        if (acc.token === body.token) {
          acc.balance = Number(body.balance) || 0;
          acc.updated = new Date().toISOString();
          save(data);
          return send(res, 200, { ok: true, balance: acc.balance });
        }
      }
      send(res, 403, { error: "bad token" });
    });
    return;
  }
  if (url.pathname === "/api/balance" && req.method === "GET") {
    const user = (url.searchParams.get("user") || "").toLowerCase();
    const key = (data.byName && data.byName[user]) || user;
    const acc = data.accounts[key];
    if (!acc) return send(res, 404, { error: "not linked" });
    return send(res, 200, { username: acc.username, userId: acc.userId, balance: acc.balance, updated: acc.updated });
  }
  if (url.pathname.startsWith("/api/")) return send(res, 404, { error: "unknown endpoint" });

  // ---- static files ----
  let filePath = url.pathname === "/" ? "/index.html" : url.pathname;
  const full = path.join(__dirname, filePath);
  if (!full.startsWith(__dirname) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
    return send(res, 404, "404 not found", "text/plain");
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(full).toLowerCase()] || "application/octet-stream" });
  fs.createReadStream(full).pipe(res);
});

server.listen(PORT, () => console.log(`LT2 Shop running on http://localhost:${PORT}`));
