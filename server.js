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
  // ---- trade fees (5%) ----
  // NOTE: this demo ledger is unauthenticated. Before public launch, lock
  // /api/owner/* behind the owner account (Roblox OAuth) - anyone could
  // otherwise mark fees paid or spam trades.
  data.pendingFees = data.pendingFees || 0;
  data.trades = data.trades || [];
  if (url.pathname === "/api/trades/record" && req.method === "POST") {
    readBody(req, (err, body) => {
      if (err || !body.seller || !body.item || !(Number(body.amount) > 0)) {
        return send(res, 400, { error: "need seller, item, amount>0" });
      }
      const amount = Number(body.amount);
      const fee = Math.round(amount * 0.05);
      const trade = {
        seller: String(body.seller), buyer: String(body.buyer || "unknown"),
        item: String(body.item), amount, fee, sellerNet: amount - fee,
        status: "fee-owed", at: new Date().toISOString(),
      };
      data.trades.push(trade);
      data.pendingFees += fee;
      save(data);
      send(res, 200, { ok: true, fee, sellerNet: amount - fee, pendingFees: data.pendingFees });
    });
    return;
  }
  if (url.pathname === "/api/owner/earnings" && req.method === "GET") {
    return send(res, 200, { pendingFees: data.pendingFees, trades: data.trades.slice(-20) });
  }
  if (url.pathname === "/api/owner/payout" && req.method === "POST") {
    // Call ONLY after the fee cash was actually dropped to the owner/mod in LT2.
    readBody(req, (err, body) => {
      if (err) return send(res, 400, { error: "bad json" });
      const paid = data.pendingFees;
      for (const t of data.trades) if (t.status === "fee-owed") t.status = "fee-paid";
      data.pendingFees = 0;
      save(data);
      send(res, 200, { ok: true, markedPaid: paid });
    });
    return;
  }
  // ---- listings + per-listing chat (real, no fake sellers) ----
  data.listings = data.listings || [];
  data.chats = data.chats || {};
  if (url.pathname === "/api/listings" && req.method === "GET") {
    return send(res, 200, { listings: data.listings });
  }
  if (url.pathname === "/api/listings" && req.method === "POST") {
    readBody(req, (err, body) => {
      const item = String(body.item || "").trim();
      const seller = String(body.seller || "").trim();
      const price = Number(body.price) || 0;
      if (err || !item || !seller || price <= 0) return send(res, 400, { error: "need item, seller, price>0" });
      const listing = { id: crypto.randomBytes(6).toString("hex"), item, seller, price, at: new Date().toISOString() };
      data.listings.push(listing);
      save(data);
      send(res, 200, { ok: true, listing });
    });
    return;
  }
  if (url.pathname === "/api/listings/delete" && req.method === "POST") {
    readBody(req, (err, body) => {
      if (err || !body.id) return send(res, 400, { error: "need listing id" });
      const idx = data.listings.findIndex(l => l.id === body.id);
      if (idx === -1) return send(res, 404, { error: "listing not found" });
      const listing = data.listings[idx];
      // Ownership check: if seller has a linked account, token must match it.
      const sellerAcc = Object.values(data.accounts || {}).find(a => (a.username||"").toLowerCase() === String(listing.seller).toLowerCase());
      if (sellerAcc && body.token && body.token !== sellerAcc.token) return send(res, 403, { error: "not your listing" });
      if (sellerAcc && !body.token) return send(res, 403, { error: "link your account to cancel this listing" });
      if (!sellerAcc && body.seller && String(body.seller).toLowerCase() !== String(listing.seller).toLowerCase()) return send(res, 403, { error: "not your listing" });
      data.listings.splice(idx, 1);
      delete data.chats[listing.id];
      save(data);
      send(res, 200, { ok: true, deleted: listing.id });
    });
    return;
  }
  if (url.pathname === "/api/chat" && req.method === "GET") {
    const key = url.searchParams.get("key") || "";
    return send(res, 200, { messages: data.chats[key] || [] });
  }
  if (url.pathname === "/api/chat" && req.method === "POST") {
    readBody(req, (err, body) => {
      const key = String(body.key || "");
      const user = String(body.user || "anonymous").trim().slice(0, 40);
      const text = String(body.text || "").trim().slice(0, 500);
      if (err || !key || !text) return send(res, 400, { error: "need key + text" });
      data.chats[key] = data.chats[key] || [];
      data.chats[key].push({ user, text, at: new Date().toISOString() });
      if (data.chats[key].length > 200) data.chats[key] = data.chats[key].slice(-200);
      save(data);
      send(res, 200, { ok: true, messages: data.chats[key] });
    });
    return;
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
