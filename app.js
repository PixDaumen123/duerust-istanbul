"use strict";
/* Dürüst Istanbul – App-Logik.
   Zwei Speicher mit derselben Schnittstelle:
   - SupaStore: Supabase (wenn config.js ausgefüllt ist)
   - DemoStore: localStorage auf diesem Gerät (Demo-Modus)
   Recherchierte Inhalte kommen aus data.js. */

const DATA = window.DUERUST_DATA || { categories: [], districts: [], places: [], checks: [], phrases: [], sources: [], taxi: { start: 71.94, km: 47.92, min: 230 } };
const CATS = DATA.categories, DISTS = DATA.districts;
const CFG = window.DUERUST_CONFIG || {};
const LIVE = !!(CFG.supabaseUrl && CFG.supabaseKey && window.supabase);
const PHOTO_PREFIX = LIVE ? CFG.supabaseUrl.replace(/\/$/, "") + "/storage/v1/object/public/ist-photos/" : "data:image/jpeg;base64,";
const NIGHT_CATS = ["Bars & Rooftops", "Shisha (Nargile)"];

/* ---------- Hilfen ---------- */
const $ = s => document.querySelector(s);
function put(el, ...kids) { el.replaceChildren(...kids.flat(3).filter(k => k != null && k !== false)); return el; }
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const k in (attrs || {})) {
    const v = attrs[k]; if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v);
    else if (k === "value") e.value = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat(3)) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return e;
}
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
};
const str = (v, max) => typeof v === "string" ? v.slice(0, max || 300) : "";
const okPhoto = u => typeof u === "string" && u.startsWith(PHOTO_PREFIX) && u.length < 400000;
const okUrl = u => typeof u === "string" && /^https:\/\/[^\s"<>]+$/.test(u);
const rid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
function visitorId() { let v = ls.get("duerust-visitor"); if (!v) { v = rid(); ls.set("duerust-visitor", v); } return v; }
let toastT;
function toast(t) { const e = $("#toast"); e.textContent = t; e.style.display = "block"; clearTimeout(toastT); toastT = setTimeout(() => e.style.display = "none", 3400); }
function errMsg(e) {
  const m = (e && (e.message || e.error_description)) || "";
  if (/row-level security/i.test(m)) return "Das darfst du nicht. Bist du angemeldet?";
  if (/rate limit/i.test(m)) return "Zu viele Versuche. Bitte in ein paar Minuten erneut.";
  if (/quota|storage/i.test(m)) return "Speicher voll.";
  return "Das hat nicht geklappt. Bitte erneut versuchen.";
}
const normStats = s => ({ n: +(s && s.n) || 0, avg: +(s && s.avg) || 0, kept: +(s && s.kept) || 0, broke: +(s && s.broke) || 0, views: +(s && s.views) || 0 });
async function copy(text, ok) { try { await navigator.clipboard.writeText(text); toast(ok); } catch (e) { toast("Kopieren nicht möglich."); } }

/* ---------- Supabase-Speicher ---------- */
function SupaStore() {
  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey);
  let user = null;
  const chk = r => { if (r.error) throw r.error; return r.data; };
  return {
    live: true,
    async init(onAuth) {
      const { data } = await sb.auth.getSession();
      user = data.session ? data.session.user : null;
      sb.auth.onAuthStateChange((_e, s) => {
        const u = s ? s.user : null;
        if ((u && u.id) !== (user && user.id)) { user = u; onAuth(); }
      });
    },
    uid: () => user ? user.id : null,
    async signIn(email) { chk(await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } })); },
    async signOut() { await sb.auth.signOut(); user = null; },
    async profile() {
      if (!user) return null;
      const got = chk(await sb.from("ist_profiles").select("*").eq("id", user.id).maybeSingle());
      if (got) return got;
      const p = { id: user.id, name: (user.email || "Tourist").split("@")[0].slice(0, 40) || "Tourist", role: "tourist" };
      return chk(await sb.from("ist_profiles").insert(p).select().single());
    },
    async saveProfile(p) { chk(await sb.from("ist_profiles").update({ name: p.name, role: p.role }).eq("id", user.id)); },
    async names(ids) {
      if (!ids.length) return {};
      const d = chk(await sb.from("ist_profiles").select("id,name").in("id", ids));
      return Object.fromEntries(d.map(r => [r.id, r.name]));
    },
    async places() {
      const [p, s] = await Promise.all([
        sb.from("ist_places").select("*").order("created_at", { ascending: false }).limit(500),
        sb.rpc("ist_place_stats")
      ]);
      const list = chk(p);
      const st = Object.fromEntries((s.data || []).map(r => [r.place_id, r]));
      return list.map(x => Object.assign(x, { st: normStats(st[x.id]) }));
    },
    async ratings(pid) { return chk(await sb.from("ist_ratings").select("*").eq("place_id", pid).order("created_at", { ascending: false })); },
    async myRatingsCount() { if (!user) return 0; const r = await sb.from("ist_ratings").select("place_id", { count: "exact", head: true }).eq("user_id", user.id); return r.count || 0; },
    async savePlace(doc, id) {
      if (id) chk(await sb.from("ist_places").update(Object.assign({}, doc, { updated_at: new Date().toISOString() })).eq("id", id));
      else chk(await sb.from("ist_places").insert(doc));
    },
    async deletePlace(id) { chk(await sb.from("ist_places").delete().eq("id", id)); },
    async rate(pid, r) { chk(await sb.from("ist_ratings").upsert(Object.assign({ place_id: pid, user_id: user.id }, r))); },
    async view(pid) { try { await sb.rpc("ist_track_view", { p_place: pid, p_visitor: visitorId() }); } catch (e) {} },
    async messages() { return chk(await sb.from("ist_messages").select("*").order("id", { ascending: false }).limit(100)).reverse(); },
    onMessages(cb) { sb.channel("ist-chat").on("postgres_changes", { event: "*", schema: "public", table: "ist_messages" }, () => cb()).subscribe(); },
    async send(body, photo) { const m = { body }; if (photo) m.photo = photo; chk(await sb.from("ist_messages").insert(m)); },
    async delMessage(id) { chk(await sb.from("ist_messages").delete().eq("id", id)); },
    async upload(blob) {
      const path = user.id + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + ".jpg";
      chk(await sb.storage.from("ist-photos").upload(path, blob, { contentType: "image/jpeg" }));
      return sb.storage.from("ist-photos").getPublicUrl(path).data.publicUrl;
    }
  };
}

/* ---------- Demo-Speicher (nur dieses Gerät) ---------- */
function DemoStore() {
  const KEY = "duerust-demo-v1";
  const now = Date.now();
  const seed = () => ({
    me: { id: "demo-ich", name: "Du (Demo)", role: "tourist" },
    names: { "demo-a": "Lena aus Köln", "demo-b": "Murat aus Berlin", "demo-c": "Jana aus Hamburg" },
    places: [
      { id: "beispiel-tee", owner: "demo-a", kind: "tipp", name: "Beispiel: Teestube am Fähranleger", cat: "Café & Tee", dist: "Karaköy",
        addr: "Beispieleintrag", descr: "So sieht ein Tipp von Touristen aus.", items: [{ n: "Çay", p: 25 }, { n: "Simit", p: 20 }, { n: "Türkischer Kaffee", p: 90 }], created_at: new Date(now - 864e5).toISOString() },
      { id: "beispiel-gewuerz", owner: "demo-b", kind: "anbieter", name: "Beispiel: Gewürzstand Musterhändler", cat: "Gewürze & Süßes", dist: "Eminönü",
        addr: "Beispieleintrag", descr: "So sieht ein Anbieter mit verbindlichen Preisen aus.", items: [{ n: "Lokum gemischt, 500 g", p: 350 }, { n: "Sumak, 100 g", p: 80 }, { n: "Baklava, 1 kg", p: 900 }], created_at: new Date(now - 2 * 864e5).toISOString() }
    ],
    ratings: [
      { place_id: "beispiel-gewuerz", user_id: "demo-a", stars: 5, kept: true, body: "Preis wie in der App, nichts aufgeschlagen.", created_at: new Date(now - 5e6).toISOString() },
      { place_id: "beispiel-gewuerz", user_id: "demo-c", stars: 4, kept: true, body: "Fair und freundlich.", created_at: new Date(now - 7e6).toISOString() },
      { place_id: "beispiel-gewuerz", user_id: "demo-x", stars: 5, kept: true, body: "Preise hängen auch am Stand aus.", created_at: new Date(now - 9e6).toISOString() },
      { place_id: "beispiel-tee", user_id: "demo-c", stars: 5, kept: null, body: "Tee zum normalen Preis, direkt am Wasser.", created_at: new Date(now - 3e6).toISOString() }
    ],
    views: { "beispiel-gewuerz": ["demo-a", "demo-b", "demo-c", "demo-x"], "beispiel-tee": ["demo-c", "demo-a"] },
    messages: [
      { id: 1, user_id: "demo-c", body: "Was zahlt ihr gerade für ein Taxi vom Flughafen IST nach Sultanahmet?", created_at: new Date(now - 4e6).toISOString() },
      { id: 2, user_id: "demo-b", body: "Mit Taxameter um die 2.300 ₺. Festpreis-Angebote am Ausgang einfach ablehnen.", created_at: new Date(now - 3.6e6).toISOString() }
    ]
  });
  let d = ls.get(KEY) || seed();
  const save = () => { if (!ls.set(KEY, d)) throw new Error("storage"); };
  const listeners = [];
  const curated = () => DATA.places.map(p => ({ id: p.id, owner: null, kind: "redaktion", name: p.name, cat: p.cat, dist: p.dist, addr: p.addr, descr: p.descr, items: [],
    info: { key: p.id, level: p.level, tip: p.tip, src: p.src }, created_at: "2026-11-01T00:00:00Z" }));
  return {
    live: false,
    async init() {},
    uid: () => d.me.id,
    async signIn() {}, async signOut() {},
    async profile() { return d.me; },
    async saveProfile(p) { d.me = Object.assign(d.me, p); d.names[d.me.id] = p.name; save(); },
    async names(ids) { const o = {}; ids.forEach(i => { o[i] = i === d.me.id ? d.me.name : d.names[i] || "Tourist"; }); return o; },
    async places() {
      return d.places.concat(curated()).map(p => {
        const rs = d.ratings.filter(r => r.place_id === p.id);
        const st = { n: rs.length, avg: rs.length ? rs.reduce((a, r) => a + r.stars, 0) / rs.length : 0,
          kept: rs.filter(r => r.kept === true).length, broke: rs.filter(r => r.kept === false).length, views: (d.views[p.id] || []).length };
        return Object.assign({}, p, { st });
      });
    },
    async ratings(pid) { return d.ratings.filter(r => r.place_id === pid).sort((a, b) => b.created_at.localeCompare(a.created_at)); },
    async myRatingsCount() { return d.ratings.filter(r => r.user_id === d.me.id).length; },
    async savePlace(doc, id) {
      if (id) { const i = d.places.findIndex(p => p.id === id); if (i >= 0) d.places[i] = Object.assign({}, d.places[i], doc); }
      else d.places.unshift(Object.assign({ id: rid(), owner: d.me.id, created_at: new Date().toISOString() }, doc));
      save();
    },
    async deletePlace(id) { d.places = d.places.filter(p => p.id !== id); d.ratings = d.ratings.filter(r => r.place_id !== id); save(); },
    async rate(pid, r) {
      d.ratings = d.ratings.filter(x => !(x.place_id === pid && x.user_id === d.me.id));
      d.ratings.push(Object.assign({ place_id: pid, user_id: d.me.id, created_at: new Date().toISOString() }, r)); save();
    },
    async view(pid) { const v = d.views[pid] || (d.views[pid] = []); if (!v.includes(visitorId())) { v.push(visitorId()); save(); } },
    async messages() { return d.messages.slice(-100); },
    onMessages(cb) { listeners.push(cb); },
    async send(body, photo) {
      const m = { id: (d.messages.length ? d.messages[d.messages.length - 1].id : 0) + 1, user_id: d.me.id, body, created_at: new Date().toISOString() };
      if (photo) m.photo = photo; d.messages.push(m); save(); listeners.forEach(f => f());
    },
    async delMessage(id) { d.messages = d.messages.filter(m => m.id !== id); save(); listeners.forEach(f => f()); },
    async upload(blob) {
      return await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
    }
  };
}

const store = LIVE ? SupaStore() : DemoStore();

/* ---------- Zustand ---------- */
const S = { places: [], loaded: false, chat: [], chatLoaded: false, me: null, names: {}, cat: "Alle", dist: "", q: "", onlyFav: false, onlyTrust: false,
  open: null, rate: ls.get("duerust-rate", 55), myRatings: 0, favs: new Set(ls.get("duerust-favs", [])) };
const signedIn = () => !!store.uid() && (!store.live || !!S.me);
const role = () => S.me ? S.me.role : "tourist";
function toggleFav(id) { S.favs.has(id) ? S.favs.delete(id) : S.favs.add(id); ls.set("duerust-favs", [...S.favs]); }

/* ---------- Vertrauen und Anzeige ---------- */
function trust(st, p) {
  if (st.n < 3) return p && p.kind === "redaktion" && !st.n ? { c: "neu", t: "Noch ungeprüft", o: 1 } : { c: "neu", t: "Neu · " + st.n + " von 3 Bewertungen", o: 1 };
  if (st.broke * 2 > st.n || st.avg < 3) return { c: "bad", t: "Vorsicht", o: 0 };
  if (st.avg >= 4 && st.broke === 0) return { c: "good", t: "Vertrauenswürdig", o: 3 };
  return { c: "warn", t: "Gemischt", o: 2 };
}
const KIND = { anbieter: "Anbieter · Preise verbindlich", tipp: "Tourist-Tipp", redaktion: "Von uns recherchiert" };
const LEVEL_TXT = ["", "günstig", "mittel", "gehoben", "sehr teuer"];
function levelEl(l) { l = +l; if (!(l >= 1 && l <= 4)) return null; return h("span", { class: "level", title: "Preisniveau " + LEVEL_TXT[l] }, "₺".repeat(l), h("i", null, "₺".repeat(4 - l)), h("span", { class: "meta" }, " " + LEVEL_TXT[l])); }
const tl = n => Math.round(n).toLocaleString("de-DE") + " ₺";
const eur = n => "≈ " + (n / S.rate).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
const fmtAvg = a => a.toLocaleString("de-DE", { maximumFractionDigits: 1 });
function starsEl(avg) { const f = Math.round(avg); return h("span", { class: "stars", "aria-label": fmtAvg(avg) + " von 5 Sternen" }, "★".repeat(f) + "☆".repeat(5 - f)); }
const items = p => Array.isArray(p.items) ? p.items.filter(i => i && typeof i.n === "string" && i.p > 0).slice(0, 30) : [];
const info = p => (p.info && typeof p.info === "object") ? p.info : {};
const tagEl = i => h("span", { class: "tag" }, str(i.n, 60), h("b", null, tl(i.p)));
const placeUrl = id => location.origin + location.pathname + "#ort-" + id;
const appUrl = () => location.origin + location.pathname;
const mapsUrl = p => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent([p.name, p.addr, p.dist, "Istanbul"].filter(Boolean).join(" "));
function nameEl(uid) { return h("span", { "data-uid": uid }, S.names[uid] || "Tourist"); }
async function fillNames(root) {
  const ids = [...new Set([...root.querySelectorAll("[data-uid]")].map(e => e.getAttribute("data-uid")))].filter(i => !(i in S.names));
  if (ids.length) { try { Object.assign(S.names, await store.names(ids)); } catch (e) {} }
  root.querySelectorAll("[data-uid]").forEach(e => { const n = S.names[e.getAttribute("data-uid")]; if (n) e.textContent = n; });
}
function needLogin() { if (signedIn()) return false; toast("Bitte zuerst anmelden."); location.hash = "#profil"; return true; }

/* ---------- Entdecken ---------- */
async function loadPlaces() {
  try { S.places = await store.places(); S.loaded = true; }
  catch (e) { S.loaded = true; put($("#placeList"), h("p", { class: "muted" }, "Orte konnten nicht geladen werden. Prüfe die Verbindung.")); return; }
  renderPlaces(); if (S.open) renderDetail(); renderProfil();
  const m = /^#ort-(.+)$/.exec(location.hash); if (m && !S.open) openPlace(m[1]);
}
function renderChips() {
  put($("#chips"), ...["Alle", ...CATS].map(k => h("button", { class: "chip" + (S.cat === k ? " on" : ""), type: "button", "aria-pressed": String(S.cat === k), onclick: () => { S.cat = k; renderChips(); renderPlaces(); } },
    k === "Bars & Rooftops" ? "Bars" : k === "Shisha (Nargile)" ? "Shisha" : k)));
  const ds = $("#distSel");
  if (!ds.options.length) { ds.append(h("option", { value: "" }, "Alle Viertel"), ...DISTS.map(d => h("option", { value: d }, d))); ds.addEventListener("change", () => { S.dist = ds.value; renderPlaces(); }); }
}
function renderCatHint() {
  const box = $("#catHint");
  if (!NIGHT_CATS.includes(S.cat)) { put(box, ); return; }
  const bar = S.cat === "Bars & Rooftops";
  put(box, h("div", { class: "hint" },
    h("h3", null, bar ? "Bevor du bestellst" : "Shisha in Istanbul"),
    bar ? [h("p", null, "Fair in einer normalen Bar: Bier (Efes, 0,5 l) bis etwa 250 ₺, Cocktail 250–400 ₺. Rooftops und Hotelbars kosten deutlich mehr."),
           h("p", null, "Lädt dich ein Fremder auf der Straße in „seine“ Bar ein: ablehnen. Die Rechnung zahlst am Ende du.")]
        : [h("p", null, "In Sultanahmet-Cafés kostet eine Shisha um 400 ₺, in traditionellen Cafés deutlich weniger. Immer vorher nach dem Preis fragen."),
           h("p", null, "In Cafés darf Shisha nur draußen geraucht werden. Rauchen in Innenräumen kostet 2026 für Einzelpersonen 1.764 ₺ Bußgeld.")],
    h("a", { href: "#check" }, "Preis prüfen")));
}
function renderPlaces() {
  renderCatHint();
  if (!S.loaded) return;
  const box = $("#placeList"), q = S.q.trim().toLowerCase();
  let arr = S.places.filter(p => (S.cat === "Alle" || p.cat === S.cat) && (!S.dist || p.dist === S.dist) && (!S.onlyFav || S.favs.has(p.id)) &&
    (!q || [p.name, p.dist, p.cat, p.descr, ...items(p).map(i => i.n)].join(" ").toLowerCase().includes(q)));
  arr.forEach(p => p.tr = trust(p.st, p));
  if (S.onlyTrust) arr = arr.filter(p => p.tr.c === "good");
  arr.sort((a, b) => b.tr.o - a.tr.o || b.st.avg - a.st.avg || b.st.n - a.st.n || (a.kind === "redaktion") - (b.kind === "redaktion") || (b.created_at || "").localeCompare(a.created_at || ""));
  if (!arr.length) {
    const any = S.places.length;
    put(box, h("div", { class: "card" }, h("h3", null, S.onlyFav ? "Noch nichts gemerkt" : any ? "Kein Treffer" : "Noch keine Orte"),
      h("p", { class: "muted" }, S.onlyFav ? "Tippe bei einem Ort auf „Merken“, dann erscheint er hier." :
        S.onlyTrust ? "Noch kein Ort hier hat genug gute Bewertungen. Schalte „Nur geprüfte“ aus." :
        any ? "Ändere Suche, Kategorie oder Viertel." : "Sei die erste Person: Empfiehl einen Ort, an dem du fair behandelt wurdest."),
      any ? h("button", { class: "btn sm", type: "button", style: "align-self:flex-start", onclick: () => openForm() }, "Ort empfehlen") : null));
    return;
  }
  put(box, ...arr.map(p => {
    const it = items(p), st = p.st, inf = info(p);
    return h("button", { class: "card", type: "button", onclick: () => { location.hash = "#ort-" + p.id; } },
      h("div", { class: "row" }, h("span", { class: "name grow" }, str(p.name, 80)), S.favs.has(p.id) ? h("span", { class: "pill bad", "aria-label": "Gemerkt" }, "♥") : null, h("span", { class: "pill " + p.tr.c }, p.tr.t)),
      h("div", { class: "meta" }, str(p.cat, 40) + " · " + str(p.dist, 40)),
      h("div", { class: "row" },
        st.n ? [starsEl(st.avg), h("span", { class: "meta" }, fmtAvg(st.avg) + " (" + st.n + ")")] : null,
        levelEl(inf.level),
        h("span", { class: "meta" }, (st.n || inf.level ? "· " : "") + st.views + " Aufrufe"),
        h("span", { class: "pill kind" }, KIND[p.kind] || KIND.tipp)),
      it.length ? h("div", { class: "tags" }, it.slice(0, 3).map(tagEl), it.length > 3 ? h("span", { class: "meta" }, "+" + (it.length - 3) + " weitere") : null) : null);
  }));
}

/* ---------- Detail ---------- */
function closeSheet() {
  $("#sheet").classList.remove("on"); put($("#sheetBox"), );
  const wasPlace = S.open; S.open = null;
  if (wasPlace && /^#ort-/.test(location.hash)) history.replaceState(null, "", "#orte");
}
function showSheet(...kids) { put($("#sheetBox"), ...kids); $("#sheet").classList.add("on"); $("#sheetBox").scrollTop = 0; }
const seen = new Set();
function openPlace(id) {
  const p = S.places.find(x => x.id === id);
  if (!p) { if (S.loaded) toast("Diesen Ort gibt es nicht mehr."); return; }
  S.open = id; S.myRating = null;
  if (!seen.has(id)) { seen.add(id); store.view(id).then(loadPlacesQuiet); }
  showSheet(h("div", { class: "row" }, h("span", { class: "grow" }), h("button", { class: "btn sm", type: "button", onclick: closeSheet }, "Schließen")),
    h("div", { id: "dyn", style: "display:flex;flex-direction:column;gap:12px" }), h("div", { id: "rateBox" }));
  renderDetail(); renderRateBox();
}
let quietT; function loadPlacesQuiet() { clearTimeout(quietT); quietT = setTimeout(loadPlaces, 400); }
async function renderDetail() {
  const id = S.open, dyn = $("#dyn"); if (!id || !dyn) return;
  const p = S.places.find(x => x.id === id); if (!p) { closeSheet(); return; }
  const st = p.st, tr = trust(st, p), it = items(p), vendor = p.kind === "anbieter", cur = p.kind === "redaktion", mine = !!p.owner && p.owner === store.uid(), inf = info(p);
  let rs = []; try { rs = await store.ratings(id); } catch (e) {}
  if (S.open !== id || !$("#dyn")) return;
  const fav = S.favs.has(id);
  put($("#dyn"), 
    h("div", null, h("h2", null, str(p.name, 80)), h("div", { class: "meta" }, str(p.cat, 40) + " · " + str(p.dist, 40) + (p.addr ? " · " + str(p.addr, 160) : ""))),
    h("div", { class: "row" }, h("span", { class: "pill " + tr.c }, tr.t), h("span", { class: "pill kind" }, KIND[p.kind] || KIND.tipp), levelEl(inf.level), h("span", { class: "meta" }, st.views + " Aufrufe")),
    h("div", { class: "row" }, st.n ? [starsEl(st.avg), h("span", { class: "meta" }, fmtAvg(st.avg) + " aus " + st.n + " Bewertungen")] : h("span", { class: "meta" }, "Noch keine Bewertung von Touristen"),
      vendor && (st.kept + st.broke) ? h("span", { class: "meta" }, "· Preis eingehalten: " + st.kept + " von " + (st.kept + st.broke)) : null),
    p.descr ? h("p", null, str(p.descr, 600)) : null,
    inf.tip ? h("div", { class: "hint" }, h("h3", null, "Tipp"), h("p", null, str(inf.tip, 400))) : null,
    cur ? h("p", { class: "muted" }, "Diesen Ort haben wir aus Reiseführern und Bewertungsseiten 2026 zusammengestellt. Ob die Preise fair sind, zeigen erst eure Bewertungen. ",
      okUrl(inf.src) ? h("a", { href: inf.src, target: "_blank", rel: "noopener" }, "Quelle") : null) : null,
    !cur ? h("div", { class: "card" }, h("h3", null, vendor ? "Verbindliche Preise" : "Das haben Touristen hier bezahlt"),
      it.length ? h("div", { class: "plist" }, it.map(i => h("div", { class: "pr" }, h("span", { class: "l" }, str(i.n, 60)), h("span", { class: "v" }, tl(i.p), h("small", null, eur(i.p))))))
        : h("p", { class: "muted" }, "Noch keine Preise eingetragen."),
      vendor ? h("p", { class: "muted" }, "Der Anbieter hat zugesagt, dass diese Preise für jeden Touristen gelten. Verlangt er mehr: Bewertung „Mehr verlangt“ abgeben.") : null) : null,
    h("div", { class: "row" },
      h("button", { class: "fav", type: "button", "aria-pressed": String(fav), onclick: () => { toggleFav(id); renderDetail(); renderPlaces(); toast(S.favs.has(id) ? "Gemerkt." : "Nicht mehr gemerkt."); } }, fav ? "♥ Gemerkt" : "♡ Merken"),
      h("button", { class: "btn sm pri", type: "button", onclick: () => shareCard(p) }, "Als Bild teilen"),
      h("button", { class: "btn sm", type: "button", onclick: () => copyText(p) }, "Link kopieren"),
      h("a", { class: "btn sm", href: mapsUrl(p), target: "_blank", rel: "noopener" }, "Karte"),
      mine ? h("button", { class: "btn sm", type: "button", onclick: () => openForm(id) }, "Bearbeiten") : null,
      mine ? h("button", { class: "btn sm danger", type: "button", onclick: async e => {
        const b = e.currentTarget;
        if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Wirklich löschen?"; return; }
        try { await store.deletePlace(id); closeSheet(); toast("Eintrag gelöscht."); loadPlaces(); } catch (er) { toast(errMsg(er)); }
      } }, "Löschen") : null),
    h("div", { style: "display:flex;flex-direction:column;gap:10px" }, h("h3", null, "Erfahrungen"),
      rs.length ? rs.map(r => h("div", { class: "rev" },
        h("div", { class: "row" }, starsEl(r.stars), h("span", { class: "meta" }, nameEl(r.user_id)),
          r.kept === true ? h("span", { class: "pill good" }, "Preis eingehalten") : r.kept === false ? h("span", { class: "pill bad" }, "Mehr verlangt") : null),
        r.body ? h("p", null, str(r.body, 600)) : null,
        okPhoto(r.photo) ? h("img", { src: r.photo, alt: "Foto zur Bewertung", loading: "lazy" }) : null))
        : h("p", { class: "muted" }, "Noch keine Erfahrungen. Warst du hier? Schreib, was du bezahlt hast.")));
  fillNames($("#dyn"));
  S.myRating = rs.find(r => r.user_id === store.uid()) || null;
  renderRateBox();
}
function renderRateBox() {
  const box = $("#rateBox"), id = S.open; if (!box || !id) return;
  const p = S.places.find(x => x.id === id); if (!p) return;
  if (p.owner && p.owner === store.uid()) { put(box, h("p", { class: "muted" }, "Das ist dein Eintrag. Eigene Einträge kannst du nicht bewerten.")); return; }
  if (!signedIn()) { put(box, h("div", { class: "card" }, h("h3", null, "Warst du hier?"), h("p", { class: "muted" }, "Melde dich an, um Sterne zu vergeben."), h("a", { class: "btn pri", href: "#profil", style: "align-self:flex-start" }, "Anmelden"))); return; }
  if (box.dataset.for === id && box.children.length && box.dataset.mine === String(!!S.myRating)) return;
  box.dataset.for = id; box.dataset.mine = String(!!S.myRating);
  const mine = S.myRating || {};
  let s = mine.stars || 0, k = mine.kept, ph = okPhoto(mine.photo) ? mine.photo : null;
  const pick = h("div", { class: "starpick", role: "group", "aria-label": "Sterne" });
  const drawStars = () => put(pick, ...[1, 2, 3, 4, 5].map(i => h("button", { type: "button", class: i <= s ? "on" : "", "aria-label": i + " Sterne", onclick: () => { s = i; drawStars(); } }, "★")));
  drawStars();
  const seg = h("div", { class: "seg" });
  const drawSeg = () => put(seg, 
    h("button", { type: "button", class: k === true ? "on" : "", onclick: () => { k = true; drawSeg(); } }, "Preis eingehalten"),
    h("button", { type: "button", class: k === false ? "on" : "", onclick: () => { k = false; drawSeg(); } }, "Mehr verlangt"));
  drawSeg();
  const txt = h("textarea", { id: "rateText", maxlength: "600", placeholder: "Was hast du bestellt oder gekauft, was hast du bezahlt?" }); txt.value = mine.body || "";
  const phState = h("span", { class: "meta" }, ph ? "Foto angehängt" : "");
  const file = h("input", { type: "file", id: "ratePhoto", accept: "image/*", class: "hide", onchange: async e => {
    const f = e.target.files[0]; if (!f) return; phState.textContent = "Lade Foto hoch …";
    const r = await upload(f); ph = r || ph; phState.textContent = ph ? "Foto angehängt" : ""; } });
  const btn = h("button", { class: "btn pri", type: "submit" }, "Bewertung speichern");
  put(box, h("form", { class: "card", onsubmit: async e => {
      e.preventDefault(); if (!s) { toast("Bitte Sterne wählen."); return; }
      const r = { stars: s, body: txt.value.trim().slice(0, 600), kept: p.kind === "anbieter" && typeof k === "boolean" ? k : null, photo: ph || null };
      btn.disabled = true;
      try { await store.rate(id, r); toast("Danke. Deine Bewertung ist online."); S.myRating = Object.assign({}, r); box.dataset.mine = "true"; S.myRatings = await store.myRatingsCount(); loadPlaces(); }
      catch (er) { toast(errMsg(er)); } finally { btn.disabled = false; }
    } },
    h("h3", null, mine.stars ? "Deine Bewertung ändern" : "Deine Erfahrung"), pick,
    p.kind === "anbieter" ? seg : null, txt,
    h("div", { class: "row" }, h("label", { class: "btn sm", style: "flex-direction:row;color:var(--ink)" }, "Foto anhängen", file), phState,
      h("span", { class: "grow" }), btn)));
}

/* ---------- Teilen ---------- */
function copyText(p) {
  const st = p.st, it = items(p);
  copy("Tipp aus Istanbul: " + p.name + " (" + p.dist + ")" + (st.n ? " · " + fmtAvg(st.avg) + " von 5 Sternen aus " + st.n + " Bewertungen" : "") +
    (it.length ? "\nPreise: " + it.slice(0, 5).map(i => i.n + " " + tl(i.p)).join(", ") : "") + "\n" + placeUrl(p.id), "Kopiert. Jetzt in WhatsApp oder Instagram einfügen.");
}
function roundRect(c, x, y, w, hh, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + hh, r); c.arcTo(x + w, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function wrap(c, text, x, y, maxW, lh, maxLines) {
  const words = text.split(/\s+/); let line = "", lines = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? line + " " + words[i] : words[i];
    if (c.measureText(test).width > maxW && line) {
      lines++; if (lines === maxLines) { c.fillText(line + " …", x, y); return y + lh; }
      c.fillText(line, x, y); y += lh; line = words[i];
    } else line = test;
  }
  if (line) { c.fillText(line, x, y); y += lh; } return y;
}
async function shareCard(p) {
  try { await document.fonts.ready; } catch (e) {}
  const W = 1080, H = 1350, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const c = cv.getContext("2d"), st = p.st, tr = trust(st, p), it = items(p).slice(0, 4), inf = info(p);
  const D = '"Bricolage Grotesque", "Trebuchet MS", sans-serif', B = '"Instrument Sans", system-ui, sans-serif';
  c.fillStyle = "#0d2536"; c.fillRect(0, 0, W, H);
  c.fillStyle = "#1a4fb4"; c.beginPath(); c.arc(W + 60, -40, 420, 0, Math.PI * 2); c.fill();
  c.fillStyle = "#ffffff"; c.font = "800 64px " + D; c.fillText("dürüst", 80, 140);
  c.fillStyle = "#45c6cd"; c.fillText(".", 80 + c.measureText("dürüst").width, 140);
  c.fillStyle = "#8eaaba"; c.font = "500 34px " + B; c.fillText("Faire Preise in Istanbul", 80, 192);
  c.fillStyle = "#ffe27a"; c.font = "600 40px " + B; c.fillText(st.n ? "Hier wurden wir fair behandelt:" : "Unser Tipp in Istanbul:", 80, 330);
  c.fillStyle = "#ffffff"; c.font = "800 84px " + D;
  let y = wrap(c, p.name.replace(/^Beispiel:\s*/, ""), 80, 430, W - 160, 92, 3);
  c.fillStyle = "#8eaaba"; c.font = "500 36px " + B; c.fillText(p.cat + " · " + p.dist, 80, y + 6); y += 80;
  if (st.n) {
    c.fillStyle = "#f0b955"; c.font = "700 56px " + B; const f = Math.round(st.avg);
    c.fillText("★".repeat(f) + "☆".repeat(5 - f), 80, y + 20);
    c.fillStyle = "#e4eef4"; c.font = "600 36px " + B; c.fillText(fmtAvg(st.avg) + " von 5 · " + st.n + " Bewertungen", 420, y + 12);
    y += 90;
  }
  if (tr.c === "good") { c.fillStyle = "#62d6a0"; roundRect(c, 80, y - 10, 420, 64, 32); c.fill(); c.fillStyle = "#06221a"; c.font = "700 32px " + B; c.fillText("Vertrauenswürdig", 112, y + 33); y += 100; }
  if (!it.length && inf.tip) { c.fillStyle = "#e4eef4"; c.font = "500 38px " + B; y = wrap(c, inf.tip, 80, y + 10, W - 160, 52, 4) + 20; }
  for (const i of it) {
    const label = i.n.slice(0, 28), price = tl(i.p);
    c.font = "600 34px " + B; const lw = c.measureText(label).width; c.font = "800 40px " + D; const pw = c.measureText(price).width;
    const w = Math.min(W - 160, 70 + lw + 28 + pw);
    c.fillStyle = "#ffe27a"; c.beginPath(); c.moveTo(80 + 34, y); c.lineTo(80 + w, y); c.lineTo(80 + w, y + 74); c.lineTo(80 + 34, y + 74); c.lineTo(80, y + 37); c.closePath(); c.fill();
    c.fillStyle = "#0d2536"; c.beginPath(); c.arc(80 + 30, y + 37, 8, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#33270a"; c.font = "600 34px " + B; c.fillText(label, 80 + 56, y + 49);
    c.font = "800 40px " + D; c.fillText(price, 80 + w - 24 - pw, y + 51);
    y += 96; if (y > H - 260) break;
  }
  c.fillStyle = "#8eaaba"; c.font = "500 30px " + B;
  c.fillText(p.kind === "anbieter" ? "Preise vom Anbieter verbindlich zugesagt" : p.kind === "redaktion" ? "Preise prüfen? Taxi-Rechner & Preis-Check in der App" : "Preise, die Touristen bezahlt haben", 80, H - 170);
  c.fillStyle = "#ffffff"; c.font = "600 34px " + B; c.fillText(location.host + location.pathname.replace(/\/$/, ""), 80, H - 100);
  const blob = await new Promise(r => cv.toBlob(r, "image/png"));
  if (!blob) { toast("Bild konnte nicht erstellt werden."); return; }
  const file = new File([blob], "duerust-" + (p.name.replace(/[^\wäöüß-]+/gi, "-").slice(0, 40) || "tipp") + ".png", { type: "image/png" });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], text: "Tipp aus Istanbul: " + p.name + " " + placeUrl(p.id) });
      return;
    }
  } catch (e) { if (e && e.name === "AbortError") return; }
  const url = URL.createObjectURL(blob);
  showSheet(h("div", { class: "row" }, h("h2", { class: "grow" }, "Bild zum Teilen"), h("button", { class: "btn sm", type: "button", onclick: closeSheet }, "Schließen")),
    h("img", { src: url, alt: "Empfehlungsbild für " + p.name, style: "width:100%;border-radius:12px" }),
    h("a", { class: "btn pri", href: url, download: file.name, style: "align-self:flex-start" }, "Bild speichern"),
    h("p", { class: "muted" }, "Auf dem Handy: Bild lange antippen und teilen."));
}
async function shareApp() {
  const text = "Fahrt ihr nach Istanbul? Mit dieser App seht ihr faire Preise, Taxi-Rechner und Orte, an denen Touristen nicht abgezockt wurden: " + appUrl();
  try { if (navigator.share) { await navigator.share({ title: "Dürüst Istanbul", text, url: appUrl() }); return; } } catch (e) { if (e && e.name === "AbortError") return; }
  copy(text, "Text kopiert. Jetzt in WhatsApp einfügen.");
}

/* ---------- Ort / Geschäft anlegen ---------- */
function openForm(editId) {
  if (needLogin()) return;
  const ex = editId ? S.places.find(x => x.id === editId) : null;
  const vendor = ex ? ex.kind === "anbieter" : role() === "anbieter";
  const sel = (id, opts, val) => { const s = h("select", { id }, opts.map(o => h("option", { value: o }, o))); if (val && opts.includes(val)) s.value = val; return s; };
  const name = h("input", { type: "text", id: "fName", maxlength: "80", value: ex ? str(ex.name, 80) : "" });
  const cat = sel("fCat", CATS, ex ? ex.cat : (S.cat !== "Alle" ? S.cat : null)), dist = sel("fDist", DISTS, ex ? ex.dist : S.dist);
  const addr = h("input", { type: "text", id: "fAddr", maxlength: "160", placeholder: "z. B. Stand 42, gegenüber vom Brunnen", value: ex ? str(ex.addr, 160) : "" });
  const desc = h("textarea", { id: "fDesc", maxlength: "600" }); desc.value = ex ? str(ex.descr, 600) : "";
  const rows = h("div", { style: "display:flex;flex-direction:column;gap:6px" });
  let rc = 0;
  const addRow = (n, p) => { rc++; const row = h("div", { class: "itemrow" },
    h("input", { type: "text", id: "fItN" + rc, maxlength: "60", placeholder: "z. B. Çay, Shisha, Bier", "aria-label": "Produkt", value: n || "" }),
    h("input", { type: "number", id: "fItP" + rc, min: "1", step: "1", inputmode: "numeric", placeholder: "₺", "aria-label": "Preis in Lira", value: p || "" }),
    h("button", { type: "button", class: "btn sm", "aria-label": "Zeile entfernen", onclick: () => row.remove() }, "×")); rows.append(row); };
  (ex ? items(ex) : []).forEach(i => addRow(i.n, i.p)); if (!rows.children.length) { addRow(); addRow(); }
  const agree = h("input", { type: "checkbox", id: "fAgree" }); if (ex) agree.checked = true;
  const btn = h("button", { class: "btn pri", type: "submit" }, ex ? "Speichern" : "Veröffentlichen");
  showSheet(h("form", { style: "display:flex;flex-direction:column;gap:12px", onsubmit: async e => {
      e.preventDefault();
      const nm = name.value.trim(); if (nm.length < 2) { toast("Bitte einen Namen eintragen."); return; }
      const its = [...rows.children].map(r => ({ n: r.children[0].value.trim().slice(0, 60), p: Math.round(parseFloat(r.children[1].value)) })).filter(i => i.n && i.p > 0);
      if (vendor && !its.length) { toast("Bitte mindestens ein Produkt mit Preis eintragen."); return; }
      if (vendor && !agree.checked) { toast("Bitte die Preisgarantie bestätigen."); return; }
      const doc = { name: nm, cat: cat.value, dist: dist.value, addr: addr.value.trim(), descr: desc.value.trim(), kind: vendor ? "anbieter" : "tipp", items: its };
      btn.disabled = true;
      try { await store.savePlace(doc, editId); closeSheet(); toast(ex ? "Gespeichert." : vendor ? "Dein Geschäft ist online." : "Danke. Dein Tipp ist online."); loadPlaces(); }
      catch (er) { toast(errMsg(er)); btn.disabled = false; }
    } },
    h("div", { class: "row" }, h("h2", { class: "grow" }, ex ? "Eintrag bearbeiten" : vendor ? "Geschäft anmelden" : "Ort empfehlen"), h("button", { class: "btn sm", type: "button", onclick: closeSheet }, "Abbrechen")),
    h("p", { class: "muted" }, vendor ? "Deine Preise sind öffentlich und gelten verbindlich für jeden Touristen." : "Empfiehl nur Orte, an denen du selbst fair behandelt wurdest."),
    h("label", null, vendor ? "Name des Geschäfts" : "Name des Ortes", name),
    h("div", { class: "row" }, h("label", { class: "grow" }, "Kategorie", cat), h("label", { class: "grow" }, "Viertel", dist)),
    h("label", null, "Adresse oder Wegbeschreibung", addr),
    h("label", null, vendor ? "Beschreibung" : "Deine Erfahrung in zwei Sätzen", desc),
    h("div", { style: "display:flex;flex-direction:column;gap:6px" }, h("h3", null, vendor ? "Produkte und verbindliche Preise (in Lira)" : "Was hast du bezahlt? (in Lira)"), rows,
      h("button", { type: "button", class: "btn sm", style: "align-self:flex-start", onclick: () => addRow() }, "+ Zeile")),
    vendor ? h("label", { style: "flex-direction:row;align-items:flex-start;gap:8px;color:var(--ink);font-weight:400" }, agree, h("span", null, "Ich garantiere: Diese Preise gelten für jeden Kunden, egal woher er kommt.")) : null,
    btn));
}

/* ---------- Fotos ---------- */
async function upload(file) {
  if (needLogin()) return null;
  try {
    const bmp = await createImageBitmap(file); const m = store.live ? 1280 : 640, sc = Math.min(1, m / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, "image/jpeg", .8));
    const url = await store.upload(blob); return okPhoto(url) ? url : null;
  } catch (e) { toast("Foto konnte nicht hochgeladen werden."); return null; }
}

/* ---------- Chat ---------- */
let chatPh = null;
async function loadChat() {
  try { S.chat = await store.messages(); S.chatLoaded = true; renderChat(); }
  catch (e) { put($("#chatList"), h("p", { class: "muted" }, "Der Chat ist gerade nicht erreichbar.")); }
}
function renderChat() {
  const box = $("#chatList"); if (!S.chatLoaded) return;
  if (!S.chat.length) { put(box, h("p", { class: "muted" }, "Noch keine Nachrichten. Schreib die erste: Wo bist du gerade, was hast du bezahlt?")); return; }
  const v = $("#v-chat"), atEnd = v.scrollHeight - v.scrollTop - v.clientHeight < 80;
  put(box, ...S.chat.map(m => h("div", { class: "msg" + (m.user_id === store.uid() ? " me" : "") },
    h("span", { class: "who" }, nameEl(m.user_id)), m.body ? h("span", null, str(m.body, 500)) : null,
    okPhoto(m.photo) ? h("img", { src: m.photo, alt: "Foto im Chat", loading: "lazy" }) : null,
    h("div", { class: "row" }, h("span", { class: "meta grow" }, new Date(m.created_at).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })),
      m.user_id === store.uid() ? h("button", { class: "del", type: "button", onclick: async () => { try { await store.delMessage(m.id); if (store.live) loadChat(); } catch (e) { toast(errMsg(e)); } } }, "Löschen") : null))));
  fillNames(box); if (atEnd) v.scrollTop = v.scrollHeight;
}
$("#chatBar").addEventListener("submit", async e => {
  e.preventDefault(); if (needLogin()) return;
  const t = $("#chatText").value.trim(); if (!t && !chatPh) return;
  try { await store.send(t.slice(0, 500), chatPh); $("#chatText").value = ""; chatPh = null; $("#chatPhotoTxt").textContent = "Foto"; if (store.live) loadChat(); const v = $("#v-chat"); setTimeout(() => v.scrollTop = v.scrollHeight, 50); }
  catch (er) { toast(errMsg(er)); }
});
$("#chatPhoto").addEventListener("change", async e => {
  const f = e.target.files[0]; if (!f) return;
  $("#chatPhotoTxt").textContent = "Lädt …"; chatPh = await upload(f); $("#chatPhotoTxt").textContent = chatPh ? "Foto ✓" : "Foto"; e.target.value = "";
});

/* ---------- Preis-Check ---------- */
const taxiFare = km => Math.max(DATA.taxi.min, DATA.taxi.start + DATA.taxi.km * km);
function verdict(price, lo, hi) {
  const range = "Üblich sind " + tl(lo) + " bis " + tl(hi) + ".";
  if (price <= hi) return { c: "good", t: price < lo ? "Günstig" : "Fair", d: range };
  if (price <= hi * 1.5) return { c: "warn", t: "Eher teuer", d: range + " Vergleiche oder frag nach der Preisliste." };
  return { c: "bad", t: "Deutlich zu teuer", d: range + " Lass dir eine Preisliste zeigen oder geh weiter." };
}
function renderCheck() {
  const groups = [...new Set(DATA.checks.map(c => c.g))];
  const item = h("select", { id: "ckItem" }, groups.map(g => h("optgroup", { label: g }, DATA.checks.filter(c => c.g === g).map(c => h("option", { value: c.id }, c.n)))));
  const price = h("input", { type: "number", id: "ckPrice", min: "1", step: "1", inputmode: "numeric", placeholder: "z. B. 300" });
  const km = h("input", { type: "number", id: "ckKm", min: "0", step: "0.5", inputmode: "decimal", value: "8" });
  const kmWrap = h("label", { for: "ckKm" }, "Strecke in Kilometern", km);
  const out = h("div", { "aria-live": "polite" });
  const calc = () => {
    const c = DATA.checks.find(x => x.id === item.value); kmWrap.classList.toggle("hide", !c.taxi);
    const p = parseFloat(price.value);
    if (!(p > 0)) { put(out, ); return; }
    let v;
    if (c.taxi) {
      const f = taxiFare(Math.max(0, parseFloat(km.value) || 0));
      v = verdict(p, Math.round(f * 0.95), Math.round(f * 1.25));
      v.d = "Laut Taxameter etwa " + tl(f) + ", mit Stau und Maut etwas mehr." + (v.c === "good" ? "" : v.c === "warn" ? " Frag, ob das Taxameter läuft." : " Besteh auf dem Taxameter oder steig aus.");
    } else v = verdict(p, c.lo, c.hi);
    put(out, h("div", { class: "verdict " + v.c }, h("b", null, v.t), h("p", null, v.d), c.note ? h("p", { class: "muted" }, c.note) : null, h("p", { class: "meta" }, tl(p) + " " + eur(p))));
  };
  [item, price, km].forEach(e => e.addEventListener("input", calc)); calc();
  const kmT = h("input", { type: "number", id: "km", min: "0", step: "0.5", value: "8", inputmode: "decimal" });
  const tOut = h("div", { class: "pr" });
  const tCalc = () => { const f = taxiFare(Math.max(0, parseFloat(kmT.value) || 0));
    put(tOut, h("span", { class: "l" }, "Fair laut Taxameter", h("small", null, "plus Maut; im Stau etwas mehr")), h("span", { class: "v" }, tl(f), h("small", null, eur(f)))); };
  kmT.addEventListener("input", tCalc); tCalc();
  const rate = h("input", { type: "number", id: "rate", min: "1", step: "0.1", value: S.rate, style: "width:96px", "aria-label": "Lira pro Euro" });
  rate.addEventListener("change", () => { const r = parseFloat(rate.value); if (r > 1) { S.rate = r; ls.set("duerust-rate", r); renderCheck(); if (S.open) renderDetail(); } });
  const fmtR = c => c.taxi ? "71,94 ₺ + 47,92 ₺/km" : tl(c.lo) + "–" + tl(c.hi);
  put($("#v-check"), 
    h("h2", null, "Ist das fair?"),
    h("p", { class: "muted" }, "Gib ein, was man von dir verlangt. Du siehst sofort, ob das normal ist."),
    h("div", { class: "card" }, h("label", { for: "ckItem" }, "Was?", item), kmWrap, h("label", { for: "ckPrice" }, "Verlangter Preis in Lira", price), out),
    h("div", { class: "card" }, h("h3", null, "Taxi-Rechner"), h("label", { for: "km" }, "Strecke in Kilometern", kmT), h("div", { class: "plist" }, tOut),
      h("p", { class: "muted" }, "Gelbes Taxi, Tarif seit 20.07.2026: 71,94 ₺ Start, 47,92 ₺ pro km, mindestens 230 ₺. Kein Nachtzuschlag. Taxameter aus oder Festpreis: aussteigen oder per App (BiTaksi, Uber) bestellen.")),
    h("div", { class: "card" }, h("h3", null, "Übliche Preise 2026"), h("div", { class: "plist" }, DATA.checks.map(c => h("div", { class: "pr" }, h("span", { class: "l" }, c.n, c.note ? h("small", null, c.note) : null), h("span", { class: "v" }, fmtR(c)))))),
    h("div", { class: "card" }, h("h3", null, "Eintritt (in Euro festgelegt)"), h("div", { class: "plist" },
      h("div", { class: "pr" }, h("span", { class: "l" }, "Hagia Sophia", h("small", null, "obere Galerie")), h("span", { class: "v" }, "25 €")),
      h("div", { class: "pr" }, h("span", { class: "l" }, "Galataturm"), h("span", { class: "v" }, "30 €")),
      h("div", { class: "pr" }, h("span", { class: "l" }, "Blaue Moschee"), h("span", { class: "v" }, "kostenlos"))),
      h("p", { class: "muted" }, "Straßenhändler mit „Skip the line“-Tickets verlangen oft deutlich mehr.")),
    h("div", { class: "card" }, h("h3", null, "Umrechnung"), h("div", { class: "row" }, h("span", null, "1 € ="), rate, h("span", null, "₺")),
      h("p", { class: "muted" }, "Voreinstellung nur ungefähr. Bitte an den Tageskurs anpassen.")),
    sourcesEl());
}
function sourcesEl() {
  const links = DATA.sources.filter(s => okUrl(s[1]));
  return h("p", { class: "muted" }, "Quellen: ", links.map((s, i) => [h("a", { href: s[1], target: "_blank", rel: "noopener" }, s[0]), i < links.length - 1 ? ", " : ""]), ". Preise ändern sich in der Türkei schnell.");
}

/* ---------- Hilfe ---------- */
function renderHilfe() {
  put($("#v-hilfe"), 
    h("h2", null, "Hilfe unterwegs"),
    h("div", { class: "card" }, h("h3", null, "Notfall"),
      h("div", { class: "plist" },
        h("div", { class: "pr" }, h("span", { class: "l" }, "Notruf", h("small", null, "Polizei, Rettung, Feuerwehr")), h("a", { class: "big", href: "tel:112" }, "112")),
        h("div", { class: "pr" }, h("span", { class: "l" }, "Verbraucher-Beschwerde", h("small", null, "Bei Abzocke beim Einkauf")), h("a", { class: "big", href: "tel:175" }, "175")),
        h("div", { class: "pr" }, h("span", { class: "l" }, "Deutsches Generalkonsulat", h("small", null, "İnönü Cad. 10, Gümüşsuyu · Pass verloren, ernste Notlage")), h("a", { class: "btn sm", href: "tel:+902123346100" }, "+90 212 334 61 00")))),
    h("div", { class: "card" }, h("h3", null, "Wenn du abgezockt wirst"),
      h("p", null, "Ruhig bleiben, Quittung (fiş) verlangen und ein Foto von Karte, Rechnung und Ladenschild machen."),
      h("p", null, "Bei Geschäften und Restaurants hilft die Verbraucher-Hotline 175. Bei Taxis: Kennzeichen fotografieren."),
      h("p", null, "Danach hier bewerten, damit andere gewarnt sind.")),
    h("div", { class: "card" }, h("h3", null, "Wichtige Sätze auf Türkisch"),
      h("div", null, DATA.phrases.map(p => h("div", { class: "phr" }, h("span", { class: "tr", lang: "tr" }, p[0]), h("span", { class: "say" }, p[1]), h("span", { class: "de" }, p[2]),
        h("button", { class: "btn sm", type: "button", "aria-label": "Satz kopieren: " + p[0], onclick: () => copy(p[0], "Kopiert: " + p[0]) }, "Kopieren")))),
      h("p", { class: "muted" }, "Großgeschriebene Silben werden betont.")),
    h("div", { class: "card" }, h("h3", null, "Bekannte Maschen"),
      h("p", null, "Speisekarte ohne Preise: vor dem Bestellen nach dem Preis fragen."),
      h("p", null, "Schuhputzer lässt die Bürste fallen: nicht aufheben, weitergehen."),
      h("p", null, "Fremder lädt in eine Bar ein: die Rechnung zahlst am Ende du."),
      h("p", null, "Taxi „ohne Taxameter, guter Preis“: immer teurer als der Tarif."),
      h("p", null, "Shisha oder Tee „aufs Haus“: oft steht es später doch auf der Rechnung. Nachfragen.")),
    h("p", { class: "muted" }, "Quellen: ", h("a", { href: "https://istanbul.com/de/blog/general-info/important-phone-numbers-in-turkey", target: "_blank", rel: "noopener" }, "Wichtige Telefonnummern"), ", ",
      h("a", { href: "https://www.auswaertiges-amt.de/de/aussenpolitik/laender/tuerkei-node/tuerkei/201966", target: "_blank", rel: "noopener" }, "Auswärtiges Amt")));
}

/* ---------- Profil ---------- */
function shareCardEl() {
  return h("div", { class: "card" }, h("h3", null, "Freunde fahren auch nach Istanbul?"),
    h("p", { class: "muted" }, "Je mehr Touristen mitmachen, desto mehr faire Orte findest du."),
    h("button", { class: "btn pri", type: "button", style: "align-self:flex-start", onclick: shareApp }, "App weiterempfehlen"),
    h("p", { class: "muted" }, "Auf den Home-Bildschirm: im Browser auf „Teilen“ bzw. das Menü tippen und „Zum Home-Bildschirm“ wählen. Dann öffnet sich Dürüst wie eine App."));
}
function renderProfil() {
  const v = $("#v-profil");
  if (store.live && !store.uid()) {
    const em = h("input", { type: "email", id: "loginEmail", autocomplete: "email", placeholder: "deine@email.de", required: true });
    const btn = h("button", { class: "btn pri", type: "submit" }, "Anmelde-Link schicken");
    put(v, h("h2", null, "Anmelden"),
      h("form", { class: "card", onsubmit: async e => {
          e.preventDefault(); btn.disabled = true;
          try { await store.signIn(em.value.trim()); put(v, h("h2", null, "Schau in dein Postfach"), h("p", null, "Wir haben dir einen Link an " + em.value.trim() + " geschickt. Tippe darauf, dann bist du angemeldet.")); }
          catch (er) { toast(errMsg(er)); btn.disabled = false; }
        } },
        h("p", null, "Zum Lesen brauchst du kein Konto. Zum Empfehlen, Bewerten und Chatten schon."),
        h("label", { for: "loginEmail" }, "E-Mail", em), btn,
        h("p", { class: "muted" }, "Kein Passwort nötig. Deine E-Mail wird nicht angezeigt.")),
      shareCardEl(), trustCard());
    return;
  }
  if (store.live && !S.me) { put(v, h("p", { class: "muted" }, "Lade Profil …")); return; }
  const me = S.me; if (!me) return;
  const myPlaces = S.places.filter(p => p.owner && p.owner === store.uid());
  const favs = S.places.filter(p => S.favs.has(p.id));
  const nm = h("input", { type: "text", id: "pName", maxlength: "40", value: me.name });
  const seg = h("div", { class: "seg" },
    h("button", { type: "button", class: me.role === "tourist" ? "on" : "", onclick: () => saveProfile({ role: "tourist" }) }, "Tourist"),
    h("button", { type: "button", class: me.role === "anbieter" ? "on" : "", onclick: () => saveProfile({ role: "anbieter" }) }, "Anbieter"));
  const linkList = (arr, empty) => arr.length ? arr.map(p => h("a", { class: "btn", href: "#ort-" + p.id, style: "flex-direction:column;align-items:flex-start" }, str(p.name, 80), h("span", { class: "meta" }, p.cat + " · " + p.st.views + " Aufrufe · " + p.st.n + " Bewertungen"))) : h("p", { class: "muted" }, empty);
  put(v, 
    h("h2", null, "Hallo, " + me.name),
    h("div", { class: "card" }, h("h3", null, "Gemerkt"), linkList(favs, "Noch nichts. Tippe bei einem Ort auf „Merken“.")),
    shareCardEl(),
    h("div", { class: "card" }, h("h3", null, "Ich nutze die App als"), seg,
      h("p", { class: "muted" }, me.role === "anbieter" ? "Als Anbieter meldest du dein Geschäft an und veröffentlichst Preise, die für jeden Touristen verbindlich gelten." : "Als Tourist empfiehlst du faire Orte, vergibst Sterne und schreibst im Chat."),
      h("button", { class: "btn pri", type: "button", style: "align-self:flex-start", onclick: () => openForm() }, me.role === "anbieter" ? "Geschäft anmelden" : "Ort empfehlen")),
    h("div", { class: "card" }, h("h3", null, "Meine Einträge"), linkList(myPlaces, "Noch keine."), h("p", { class: "meta" }, "Abgegebene Bewertungen: " + S.myRatings)),
    h("form", { class: "card", onsubmit: e => { e.preventDefault(); const n = nm.value.trim(); if (n) saveProfile({ name: n.slice(0, 40) }); } },
      h("label", { for: "pName" }, "Angezeigter Name", nm),
      h("button", { class: "btn sm", type: "submit", style: "align-self:flex-start" }, "Name speichern"),
      h("p", { class: "muted" }, "Tipp: Vorname und Stadt, z. B. „Lena aus Köln“. So wirken Empfehlungen echter.")),
    trustCard(),
    store.live ? h("button", { class: "btn", type: "button", style: "align-self:flex-start", onclick: async () => { await store.signOut(); S.me = null; afterAuth(); } }, "Abmelden") : null);
}
function trustCard() {
  return h("div", { class: "card" }, h("h3", null, "So entsteht Vertrauen"),
    h("p", null, "Ein Ort gilt erst ab 3 Bewertungen und mindestens 4 Sternen im Schnitt als vertrauenswürdig."),
    h("p", null, "Meldet ein Tourist, dass ein Anbieter mehr als den veröffentlichten Preis verlangt hat, verliert der Anbieter den Status."),
    h("p", null, "„Von uns recherchiert“ heißt: aus Reiseführern 2026 zusammengestellt, aber noch nicht von Touristen geprüft."),
    h("p", null, "Aufrufe sind öffentlich und zählen jedes Gerät einmal."));
}
async function saveProfile(patch) {
  const p = Object.assign({}, S.me, patch);
  try { await store.saveProfile(p); S.me = p; S.names[store.uid()] = p.name; renderProfil(); gate(); toast("Gespeichert."); }
  catch (e) { toast(errMsg(e)); }
}
async function afterAuth() {
  try { S.me = await store.profile(); } catch (e) { S.me = null; }
  if (S.me) S.names[store.uid()] = S.me.name;
  try { S.myRatings = await store.myRatingsCount(); } catch (e) {}
  gate(); renderProfil(); renderChat(); renderRateBox();
}
function gate() {
  $("#addBtn").textContent = role() === "anbieter" ? "+ Geschäft" : "+ Ort";
  const ban = $("#banner");
  if (!store.live) { ban.textContent = "Testphase: Was du einträgst, bleibt vorerst nur auf diesem Gerät."; ban.classList.remove("hide"); }
  else ban.classList.add("hide");
}

/* ---------- Navigation ---------- */
const VIEWS = ["orte", "check", "chat", "hilfe", "profil"];
function route() {
  const hsh = location.hash.slice(1), m = /^ort-(.+)$/.exec(hsh);
  const v = m ? "orte" : (VIEWS.includes(hsh) ? hsh : hsh === "preise" ? "check" : "orte");
  document.querySelectorAll(".view").forEach(e => e.classList.toggle("on", e.id === "v-" + v));
  document.querySelectorAll("nav a").forEach(a => { const on = a.dataset.v === v; a.classList.toggle("on", on); if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  if (m) { if (S.open !== m[1]) openPlace(m[1]); }
  else if (S.open) closeSheet();
  if (v === "profil") renderProfil();
  if (v === "chat") { const c = $("#v-chat"); setTimeout(() => c.scrollTop = c.scrollHeight, 0); }
}
window.addEventListener("hashchange", route);
$("#q").addEventListener("input", e => { S.q = e.target.value; renderPlaces(); });
$("#addBtn").addEventListener("click", () => openForm());
$("#favChip").addEventListener("click", e => { S.onlyFav = !S.onlyFav; e.currentTarget.setAttribute("aria-pressed", String(S.onlyFav)); renderPlaces(); });
$("#trustChip").addEventListener("click", e => { S.onlyTrust = !S.onlyTrust; e.currentTarget.setAttribute("aria-pressed", String(S.onlyTrust)); renderPlaces(); });
$("#sheet").addEventListener("click", e => { if (e.target.id === "sheet") closeSheet(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") closeSheet(); });

async function boot() {
  renderChips(); renderCheck(); renderHilfe(); gate(); route();
  try { await store.init(afterAuth); } catch (e) {}
  await afterAuth();
  store.onMessages(() => loadChat());
  await Promise.all([loadPlaces(), loadChat()]);
  route();
}
boot();
