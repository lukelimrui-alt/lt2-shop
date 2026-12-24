// LT2 Shop - marketplace front-end
const FEE_RATE = 0.05; // 5% cut on money sent

// Shop balance (not your LT2 cash - a website can't read in-game money).
// It persists in your browser and you can edit it from the header.
let balance = Number(localStorage.getItem("lt2shop_balance") || 12500);
let listings = [
  { item: "Golden Axe", seller: "LumberLord", price: 2600 },
  { item: "Glow Wood", seller: "TreeMuncher", price: 950 },
  { item: "Utility Truck", seller: "TruckKing", price: 5200 },
  { item: "Oak Wood", seller: "Woody", price: 22 },
  { item: "Race Car", seller: "SpeedDemon", price: 8900 },
  { item: "Spooky Axe", seller: "GhostChop", price: 870 },
];

const $ = (id) => document.getElementById(id);
const money = (n) => "$" + Math.round(n).toLocaleString("en-US");

function itemIcon(item) {
  const s = item.toLowerCase();
  if (s.includes("axe") || s.includes("hatchet")) return "🪓";
  if (s.includes("truck") || s.includes("car")) return "🚚";
  if (s.includes("sawmill")) return "🪚";
  if (s.includes("wire")) return "⚡";
  if (s.includes("gift") || s.includes("present")) return "🎁";
  if (s.includes("glass")) return "🪟";
  if (s.includes("lamp")) return "💡";
  if (s.includes("wood") || s.includes("log") || s.includes("plank")) return "🪵";
  return "📦";
}
function itemCategory(item) {
  const s = item.toLowerCase();
  if (s.includes("axe") || s.includes("hatchet")) return "Axe";
  if (s.includes("truck") || s.includes("car")) return "Vehicle";
  if (s.includes("wire")) return "Wire";
  if (s.includes("wood") || s.includes("log") || s.includes("plank")) return "Wood";
  return "Item";
}
function updateStats() {
  if ($("stat-listings")) $("stat-listings").textContent = listings.length;
  if ($("stat-items")) $("stat-items").textContent = Object.keys(ITEM_VALUES).length;
}

function renderMarket(filter = "") {
  updateStats();
  const list = $("market-list");
  list.innerHTML = "";
  const q = filter.trim().toLowerCase();
  const shown = listings.filter(
    (l) => !q || l.item.toLowerCase().includes(q) || l.seller.toLowerCase().includes(q)
  );
  if (shown.length === 0) {
    list.innerHTML = '<p class="hint">No listings match - try another search.</p>';
    return;
  }
  for (const l of shown) {
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <div class="item-icon" aria-hidden="true">${itemIcon(l.item)}</div>
      <h3>${l.item}</h3>
      <div class="seller">seller: @${l.seller}</div>
      <div class="meta-row"><div class="price">${money(l.price)}</div><span class="chip">${itemCategory(l.item)}</span></div>
      <button data-trade="${l.item}">Trade</button>`;
    list.appendChild(card);
  }
  list.querySelectorAll("[data-trade]").forEach((btn) => {
    btn.addEventListener("click", () => openTrade(btn.dataset.trade));
  });
}

function openTrade(item) {
  const l = listings.find((x) => x.item === item);
  if (!l) return;
  $("trade-title").textContent = "Trade: " + l.item + " - " + money(l.price);
  $("trade-seller").textContent = "Seller: @" + l.seller;
  $("trade-user").textContent = l.seller;
  $("trade-modal").classList.remove("hidden");
  $("trade-copy").onclick = () => {
    navigator.clipboard && navigator.clipboard.writeText(l.seller);
    $("trade-copy").textContent = "Copied!";
    setTimeout(() => ($("trade-copy").textContent = "Copy username"), 900);
  };
}

function updateBalance() {
  $("balance").textContent = money(balance);
  localStorage.setItem("lt2shop_balance", balance);
  // if the account is linked, keep the backend wallet in sync (no executor needed)
  const token = localStorage.getItem("lt2shop_token");
  if (token) {
    fetch("/api/balance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, balance }),
    }).catch(() => {});
  }
}
$("balance").addEventListener("click", () => {
  const v = prompt("Set your shop balance ($):", balance);
  const n = Number(v);
  if (!isNaN(n) && n >= 0) {
    balance = n;
    updateBalance();
  }
});

function fillSellItems() {
  const sel = $("sell-item");
  sel.innerHTML = '<option value="">- pick from list -</option>';
  for (const name of Object.keys(ITEM_VALUES)) {
    const opt = document.createElement("option");
    opt.value = name;
    opt.textContent = name;
    sel.appendChild(opt);
  }
}

function updateFeePreview() {
  const price = Number($("sell-price").value) || 0;
  $("fee-preview").textContent = money(price * FEE_RATE);
  $("net-preview").textContent = money(price * (1 - FEE_RATE));
}

function renderGuide(filter = "") {
  const body = $("guide-body");
  body.innerHTML = "";
  const q = filter.trim().toLowerCase();
  const entries = Object.entries(ITEM_VALUES)
    .filter(([item]) => !q || item.toLowerCase().includes(q))
    .sort((a, b) => b[1] - a[1]);
  for (const [item, value] of entries) {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${item}</td><td class="value">${money(value)}</td>`;
    body.appendChild(tr);
  }
}

function setupTabs() {
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
      document.querySelectorAll(".page").forEach((p) => p.classList.remove("active"));
      tab.classList.add("active");
      $(tab.dataset.tab).classList.add("active");
    });
  });
}

function setupSell() {
  $("sell-price").addEventListener("input", updateFeePreview);
  $("sell-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const custom = $("sell-custom").value.trim();
    const item = custom || $("sell-item").value;
    const user = $("sell-user").value.trim();
    const price = Number($("sell-price").value);
    if (!item || !price || price <= 0 || !user) return;
    listings.push({ item, seller: user, price });
    renderMarket($("search").value);
    $("sell-msg").textContent = `${item} listed for ${money(price)} by @${user} - fee ${money(price * FEE_RATE)}`;
    $("sell-price").value = "";
    $("sell-custom").value = "";
    updateFeePreview();
  });
}

setupTabs();
fillSellItems();
renderGuide();
renderMarket();
updateBalance();
setupSell();

$("search").addEventListener("input", () => renderMarket($("search").value));
$("guide-search").addEventListener("input", () => renderGuide($("guide-search").value));
$("trade-close").addEventListener("click", () => $("trade-modal").classList.add("hidden"));

// ---- account linking (talks to server.js backend) ----
let linkedUser = localStorage.getItem("lt2shop_user") || "";
if (linkedUser) $("link-user").value = linkedUser;

$("link-btn").addEventListener("click", async () => {
  const username = $("link-user").value.trim();
  const userId = $("link-id").value.trim();
  if (!username && !userId) return;
  try {
    const res = await fetch("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(userId ? { userId: Number(userId), username } : { username }),
    });
    const data = await res.json();
    if (data.token) {
      const label = data.username || username;
      localStorage.setItem("lt2shop_user", label);
      localStorage.setItem("lt2shop_token", data.token);
      linkedUser = label;
      $("link-token").textContent = data.token + (data.userId ? " (id " + data.userId + ")" : "");
    }
  } catch (e) {
    $("link-token").textContent = "backend offline - run: node server.js";
  }
});

// show a saved token + poll the live balance
const savedToken = localStorage.getItem("lt2shop_token");
if (savedToken) $("link-token").textContent = savedToken;

async function refreshOwnerEarnings() {
  try {
    const res = await fetch("/api/owner/earnings");
    if (!res.ok) return;
    const data = await res.json();
    $("owner-earnings").textContent = money(data.pendingFees || 0) + " owed";
  } catch (e) {}
}
refreshOwnerEarnings();
setInterval(refreshOwnerEarnings, 8000);

$("fee-paid-btn")?.addEventListener("click", async () => {
  if (!confirm("ONLY press this after the 5% fee cash was actually dropped to you/mod in LT2. Mark all pending fees paid?")) return;
  try {
    const res = await fetch("/api/owner/payout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    const data = await res.json();
    if (data.ok) $("owner-earnings").textContent = "$0 owed";
  } catch (e) {}
});

setInterval(async () => {
  if (!linkedUser) return;
  try {
    const res = await fetch("/api/balance?user=" + encodeURIComponent(linkedUser));
    if (!res.ok) return;
    const data = await res.json();
    $("link-balance").textContent = money(data.balance || 0);
    const age = data.updated ? (Date.now() - new Date(data.updated).getTime()) / 1000 : Infinity;
    if (age > 60) {
      $("link-updated").textContent = "(stale - sync script not running)";
      $("link-updated").style.color = "var(--danger)";
    } else {
      $("link-updated").textContent = "(" + Math.round(age) + "s ago)";
      $("link-updated").style.color = "var(--accent)";
    }
  } catch (e) {}
}, 4000);
