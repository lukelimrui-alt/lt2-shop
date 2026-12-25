// LT2 Shop - marketplace front-end
const FEE_RATE = 0.05; // 5% cut on money sent

// Shop balance (not your LT2 cash - a website can't read in-game money).
// It persists in your browser and you can edit it from the header.
let balance = Number(localStorage.getItem("lt2shop_balance") || 12500);
let listings = []; // real listings from the backend - no demo sellers
let currentChatKey = null;
let chatTimer = null;

async function loadListings() {
  try {
    const res = await fetch("/api/listings");
    if (res.ok) {
      const data = await res.json();
      listings = data.listings || [];
    }
  } catch (e) {}
  renderMarket($("search") ? $("search").value : "");
}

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

let favorites = new Set(JSON.parse(localStorage.getItem("lt2shop_favs") || "[]"));
function saveFavs(){ localStorage.setItem("lt2shop_favs", JSON.stringify([...favorites])); }
function toast(msg){ const t=$("toast"); if(!t) return; t.textContent=msg; t.classList.remove("hidden"); clearTimeout(t._h); t._h=setTimeout(()=>t.classList.add("hidden"),2600); }
function isMine(l){ const me=(localStorage.getItem("lt2shop_user")||linkedUser||"").toLowerCase(); const mine=JSON.parse(localStorage.getItem("lt2shop_my_sellers")||"[]").map(s=>s.toLowerCase()); return me && l.seller.toLowerCase()===me || mine.includes(l.seller.toLowerCase()); }
async function cancelListing(l){
  if(!confirm(`Cancel your listing "${l.item}" for ${money(l.price)}?`)) return;
  try{
    const res=await fetch("/api/listings/delete",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:l.id,seller:localStorage.getItem("lt2shop_user")||l.seller,token:localStorage.getItem("lt2shop_token")||undefined})});
    const d=await res.json().catch(()=>({}));
    if(!res.ok){ toast(d.error||"Could not cancel — link your account first"); return; }
    listings=listings.filter(x=>x.id!==l.id); favorites.delete(l.id); saveFavs(); renderMarket($("search")?.value||""); toast("Listing cancelled");
  }catch(e){ toast("Server offline"); }
}
function renderMarket(filter = "") {
  updateStats();
  const list = $("market-list"); if(!list) return;
  list.innerHTML = "";
  const q = filter.trim().toLowerCase();
  const sort=$("sort")?.value||"new", cat=$("category")?.value||"";
  let shown=listings.filter(l=>(!q||l.item.toLowerCase().includes(q)||l.seller.toLowerCase().includes(q))
    && (!cat || itemCategory(l.item)===cat || (cat==="Axle"&&itemCategory(l.item)==="Axe"))
    && (!$("fav-only")?.checked || favorites.has(l.id))
    && (!$("mine-only")?.checked || isMine(l)));
  shown=[...shown].sort((a,b)=> sort==="price-low"?a.price-b.price: sort==="price-high"?b.price-a.price: sort==="name"?a.item.localeCompare(b.item): new Date(b.at||0)-new Date(a.at||0));
  if($("result-count")) $("result-count").textContent=`(${shown.length} shown)`;
  if (shown.length === 0) { list.innerHTML = '<div class="card empty"><h3>No listings found</h3><p class="hint">Try clearing filters — or be the first to sell it.</p></div>'; return; }
  for (const l of shown) {
    const card = document.createElement("div"); card.className = "card"+(isMine(l)?" mine":"");
    const guide=ITEM_VALUES[l.item], diff=guide? Math.round((l.price-guide)/guide*100):null;
    const deal=diff!==null && diff<=-10? `<span class="chip deal">${Math.abs(diff)}% under guide</span>`: diff!==null && diff>=25? `<span class="chip pricey">+${diff}% vs guide</span>`:"";
    card.innerHTML = `
      <button type="button" class="fav ${favorites.has(l.id)?"on":""}" data-fav="${l.id||""}" aria-label="Favorite">${favorites.has(l.id)?"★":"☆"}</button>
      <div class="item-icon" aria-hidden="true">${itemIcon(l.item)}</div>
      <h3>${escapeHtml(l.item)}</h3>
      <div class="seller">seller: @${escapeHtml(l.seller)} ${l.at? "· "+new Date(l.at).toLocaleDateString():""}</div>
      <div class="meta-row"><div class="price">${money(l.price)}</div><span class="chip">${itemCategory(l.item)}</span></div>
      <div class="deal-row">${deal}${isMine(l)?'<span class="chip mine-chip">YOURS — double-click / right-click to cancel</span>':""}</div>
      <button data-trade="${l.id || escapeHtml(l.item)}">Trade</button>`;
    if(isMine(l) && l.id){
      card.addEventListener("dblclick",()=>cancelListing(l));
      card.addEventListener("contextmenu",(e)=>{e.preventDefault();cancelListing(l);});
      let lastTap=0;
      card.addEventListener("touchend",()=>{const n=Date.now(); if(n-lastTap<350) cancelListing(l); lastTap=n;},{passive:true});
    }
    list.appendChild(card);
  }
  list.querySelectorAll("[data-trade]").forEach((btn)=>btn.addEventListener("click",()=>openTrade(btn.dataset.trade)));
  list.querySelectorAll("[data-fav]").forEach((btn)=>btn.addEventListener("click",(e)=>{e.stopPropagation(); const id=btn.dataset.fav; favorites.has(id)?favorites.delete(id):favorites.add(id); saveFavs(); renderMarket($("search").value);}));
}

function openTrade(idOrItem) {
  const l = listings.find((x) => x.id === idOrItem) || listings.find((x) => x.item === idOrItem);
  if (!l) return;
  $("trade-title").textContent = "Trade: " + l.item + " - " + money(l.price);
  $("trade-seller").textContent = "Seller: @" + l.seller;
  $("trade-user").textContent = l.seller;
  $("trade-modal").classList.remove("hidden");
  currentChatKey = l.id || (l.item + "|" + l.seller);
  const savedName = localStorage.getItem("lt2shop_chat_name") || linkedUser || "";
  if (savedName && $("chat-name")) $("chat-name").value = savedName;
  loadChat();
  if (chatTimer) clearInterval(chatTimer);
  chatTimer = setInterval(loadChat, 3000);
  $("trade-copy").onclick = () => {
    navigator.clipboard && navigator.clipboard.writeText(l.seller);
    $("trade-copy").textContent = "Copied!";
    setTimeout(() => ($("trade-copy").textContent = "Copy username"), 900);
  };
}

async function loadChat() {
  if (!currentChatKey) return;
  try {
    const res = await fetch("/api/chat?key=" + encodeURIComponent(currentChatKey));
    if (!res.ok) return;
    const data = await res.json();
    const box = $("chat-messages");
    if (!box) return;
    if (!data.messages || data.messages.length === 0) {
      box.innerHTML = '<p class="hint">No messages yet — say hi to the seller.</p>';
      return;
    }
    box.innerHTML = data.messages.map((m) =>
      `<div class="msg-line"><span class="who">${escapeHtml(m.user)}</span><span class="when">${new Date(m.at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</span><br>${escapeHtml(m.text)}</div>`
    ).join("");
    box.scrollTop = box.scrollHeight;
  } catch (e) {}
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function sendChat() {
  const text = $("chat-input").value.trim();
  const user = $("chat-name").value.trim() || "anonymous";
  if (!text || !currentChatKey) return;
  localStorage.setItem("lt2shop_chat_name", user);
  $("chat-input").value = "";
  try {
    await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: currentChatKey, user, text }),
    });
  } catch (e) {}
  loadChat();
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
    const mine=JSON.parse(localStorage.getItem("lt2shop_my_sellers")||"[]"); if(!mine.includes(user)){mine.push(user);localStorage.setItem("lt2shop_my_sellers",JSON.stringify(mine));}
    fetch("/api/listings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item, seller: user, price }),
    }).then(r=>r.json()).then(d=>{ if(d.listing) listings.push(d.listing); }).catch(()=>listings.push({id:"local-"+Date.now(),item,seller:user,price,at:new Date().toISOString()}));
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
loadListings();
updateBalance();
setupSell();
$("chat-send")?.addEventListener("click", sendChat);
$("chat-input")?.addEventListener("keydown", (e) => { if (e.key === "Enter") sendChat(); });

let searchTimer;
$("search").addEventListener("input", () => { clearTimeout(searchTimer); searchTimer=setTimeout(()=>renderMarket($("search").value),120); });
["sort","category","fav-only","mine-only"].forEach(id=>$(id)?.addEventListener("change",()=>renderMarket($("search").value)));
$("clear-filters")?.addEventListener("click",()=>{ $("search").value=""; $("sort").value="new"; $("category").value=""; $("fav-only").checked=false; $("mine-only").checked=false; renderMarket(""); });
$("guide-search").addEventListener("input", () => renderGuide($("guide-search").value));
$("trade-close").addEventListener("click", () => {
  $("trade-modal").classList.add("hidden");
  if (chatTimer) { clearInterval(chatTimer); chatTimer = null; }
});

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
