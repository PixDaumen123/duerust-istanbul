"use strict";
/* Dürüst – App-Logik.
   Speicher: SupaStore (Supabase, wenn config.js ausgefüllt) oder DemoStore (nur dieses Gerät).
   Texte: i18n.js. Recherchierte Inhalte: data.js.
   Ob ein Ort geprüft ist oder ein Star, entscheidet allein der Admin. */

const DATA = window.DUERUST_DATA, I18N = window.DUERUST_I18N;
const CATS = DATA.categories, DISTS = DATA.districts.concat(["other"]);
const CFG = window.DUERUST_CONFIG || {};
const LIVE = !!(CFG.supabaseUrl && CFG.supabaseKey && window.supabase);
const BUCKET = "duerust-photos";
let PHOTO_PREFIX = LIVE ? CFG.supabaseUrl.replace(/\/$/, "") + "/storage/v1/object/public/" + BUCKET + "/" : "data:image/jpeg;base64,";
const LEGACY_CAT = { "Bars & Rooftops": "bars", "Shisha (Nargile)": "shisha", "Essen & Trinken": "food", "Café & Tee": "cafe", "Basar & Souvenirs": "bazaar",
  "Gewürze & Süßes": "sweets", "Teppich & Leder": "carpet", "Schmuck": "jewelry", "Hamam & Friseur": "hamam", "Taxi & Transfer": "taxi", "Sonstiges": "other" };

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

/* ---------- Sprache ---------- */
const LANG_IDS = I18N.langs.map(l => l.id);
function pickLang() {
  const saved = ls.get("duerust-lang"); if (LANG_IDS.includes(saved)) return saved;
  for (const n of (navigator.languages || [navigator.language || "en"])) { const c = String(n).slice(0, 2).toLowerCase(); if (LANG_IDS.includes(c)) return c; }
  return "en";
}
let LANG = pickLang();
const LOCALE = { de: "de-DE", en: "en-GB", ru: "ru-RU", tr: "tr-TR", fa: "fa-IR", bg: "bg-BG" };
function t(key, vars) {
  let s = (I18N.t[LANG] && I18N.t[LANG][key]) || I18N.t.en[key] || I18N.t.de[key] || key;
  if (vars) for (const k in vars) s = s.split("{" + k + "}").join(vars[k]);
  return s;
}
const tx = o => !o ? "" : typeof o === "string" ? o : (o[LANG] || o.en || o.de || "");
function applyStatic() {
  const rtl = (I18N.langs.find(l => l.id === LANG) || {}).rtl;
  document.documentElement.lang = LANG; document.documentElement.dir = rtl ? "rtl" : "ltr";
  document.querySelectorAll("[data-i18n]").forEach(e => { e.textContent = t(e.dataset.i18n); });
  document.querySelectorAll("[data-i18n-ph]").forEach(e => { e.placeholder = t(e.dataset.i18nPh); e.setAttribute("aria-label", t(e.dataset.i18nPh)); });
  document.querySelectorAll("[data-i18n-al]").forEach(e => { e.setAttribute("aria-label", t(e.dataset.i18nAl)); });
}

/* ---------- Supabase-Speicher ----------
   Ohne Anmeldung: Jedes Gerät hat einen zufälligen Schlüssel (nur hier gespeichert).
   Die Datenbank kennt nur seinen Hash. Alle Zugriffe laufen über public.duerust_*. */
function deviceKey() {
  let k = ls.get("duerust-key");
  if (typeof k !== "string" || !/^[0-9a-f]{32,64}$/.test(k)) {
    const a = new Uint8Array(16); crypto.getRandomValues(a);
    k = Array.from(a, b => b.toString(16).padStart(2, "0")).join(""); ls.set("duerust-key", k);
  }
  return k;
}
function SupaStore() {
  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const key = deviceKey();
  let me = null;
  const chk = r => { if (r.error) throw r.error; return r.data; };
  const rpc = async (fn, args) => chk(await sb.rpc(fn, args || {}));
  return {
    live: true,
    async init() { me = await rpc("duerust_start", { p_key: key }); me.fresh = true; },
    uid: () => me ? me.id : null,
    async isAdmin() { return !!(me && me.admin); },
    async adminCode(code) { const ok = await rpc("duerust_admin_code", { p_key: key, p_code: code }); if (ok && me) me.admin = true; return ok; },
    async adminSet(id, status, star) { await rpc("duerust_admin_setzen", { p_key: key, p_place: id, p_status: status, p_star: star }); },
    async signIn() {}, async signOut() {},
    async profile() { if (!me) await this.init(); return { id: me.id, name: me.name, role: me.role }; },
    async saveProfile(p) { await rpc("duerust_profil", { p_key: key, p_name: p.name, p_role: p.role }); if (me) { me.name = p.name; me.role = p.role; } },
    async names(ids) { if (!ids.length) return {}; return await rpc("duerust_namen", { p_ids: ids.filter(i => /^[0-9a-f-]{36}$/.test(i)) }); },
    async places() { return (await rpc("duerust_orte", { p_key: key })).map(x => Object.assign(x, { st: normStats(x.st) })); },
    async ratings(pid) { return await rpc("duerust_bewertungen", { p_place: pid, p_key: key }); },
    async myRatingsCount() { if (me && me.fresh) { me.fresh = false; return +me.ratings || 0; } const r = await rpc("duerust_start", { p_key: key }); return +r.ratings || 0; },
    async savePlace(doc, id) {
      await rpc("duerust_ort_speichern", { p_key: key, p_id: id || null, p_kind: doc.kind || "tipp", p_name: doc.name, p_cat: doc.cat, p_dist: doc.dist,
        p_addr: doc.addr || "", p_descr: doc.descr || "", p_items: doc.items || [], p_level: doc.level || null });
    },
    async deletePlace(id) { await rpc("duerust_ort_loeschen", { p_key: key, p_id: id }); },
    async rate(pid, r) { await rpc("duerust_bewerten", { p_key: key, p_place: pid, p_stars: r.stars, p_kept: typeof r.kept === "boolean" ? r.kept : null, p_body: r.body || "", p_photo: r.photo || null }); },
    async view(pid) { try { await rpc("duerust_aufruf", { p_place: pid, p_visitor: visitorId() }); } catch (e) {} },
    async messages() { return await rpc("duerust_nachrichten"); },
    onMessages(cb) { try { sb.channel("duerust-chat").on("postgres_changes", { event: "*", schema: "duerust", table: "messages" }, () => cb()).subscribe(); } catch (e) {} },
    async send(body, photo) { await rpc("duerust_senden", { p_key: key, p_body: body, p_photo: photo || null }); },
    async delMessage(id) { await rpc("duerust_nachricht_loeschen", { p_key: key, p_id: id }); },
    async upload(blob) {
      const path = "g/" + (me ? me.id : "x") + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + ".jpg";
      chk(await sb.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg" }));
      return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    }
  };
}
const normStats = s => ({ n: +(s && s.n) || 0, avg: +(s && s.avg) || 0, kept: +(s && s.kept) || 0, broke: +(s && s.broke) || 0, views: +(s && s.views) || 0 });

/* ---------- Demo-Speicher (nur dieses Gerät; Demo-Nutzer ist Admin) ---------- */
function DemoStore() {
  const KEY = "duerust-demo-v3", now = Date.now(), iso = ms => new Date(now - ms).toISOString();
  const seed = () => ({
    me: { id: "demo-ich", name: "Demo", role: "tourist" },
    names: { "demo-a": "Lena, Köln", "demo-b": "Murat, Berlin", "demo-c": "Anna, Kazan" },
    admin: { "beispiel-gewuerz": { status: "ok", star: true } },
    places: [
      { id: "beispiel-tee", owner: "demo-a", kind: "tipp", name: "Beispiel: Teestube am Fähranleger", cat: "cafe", dist: "Karaköy", level: 1, addr: "", descr: "Çay zum normalen Preis, direkt am Wasser.",
        items: [{ n: "Çay", p: 25 }, { n: "Simit", p: 20 }], created_at: iso(864e5) },
      { id: "beispiel-gewuerz", owner: "demo-b", kind: "anbieter", name: "Beispiel: Gewürzstand Musterhändler", cat: "sweets", dist: "Eminönü", level: 2, addr: "", descr: "Beispiel für einen Anbieter mit verbindlichen Preisen.",
        items: [{ n: "Lokum 500 g", p: 350 }, { n: "Sumak 100 g", p: 80 }, { n: "Baklava 1 kg", p: 900 }], created_at: iso(2 * 864e5) }
    ],
    ratings: [
      { place_id: "beispiel-gewuerz", user_id: "demo-a", stars: 5, kept: true, body: "Preis wie in der App.", created_at: iso(5e6) },
      { place_id: "beispiel-gewuerz", user_id: "demo-c", stars: 4, kept: true, body: "Честно и дружелюбно.", created_at: iso(7e6) },
      { place_id: "beispiel-tee", user_id: "demo-c", stars: 5, kept: null, body: "", created_at: iso(3e6) }
    ],
    views: { "beispiel-gewuerz": ["demo-a", "demo-b", "demo-c"], "beispiel-tee": ["demo-c"] },
    messages: [
      { id: 1, user_id: "demo-c", body: "Taxi IST → Sultanahmet?", created_at: iso(4e6) },
      { id: 2, user_id: "demo-b", body: "Mit Taxameter um die 2.300 ₺. Festpreise ablehnen.", created_at: iso(3.6e6) }
    ]
  });
  let d = ls.get(KEY) || seed(); d.admin = d.admin || {};
  const save = () => { if (!ls.set(KEY, d)) throw new Error("storage"); };
  const listeners = [];
  const curated = () => DATA.places.map(p => ({ id: p.id, owner: null, kind: "redaktion", name: p.name, cat: p.cat, dist: p.dist, level: p.level, addr: p.addr, descr: tx(p.descr), items: [],
    info: { key: p.id, level: p.level, d: p.descr, tip: p.tip || null, src: p.src }, created_at: "2026-11-01T00:00:00Z" }));
  return {
    live: false,
    async init() {}, uid: () => d.me.id, async isAdmin() { return true; }, async adminCode() { return true; },
    async adminSet(id, status, star) { d.admin[id] = { status, star }; save(); },
    async signIn() {}, async signOut() {},
    async profile() { return d.me; },
    async saveProfile(p) { d.me = Object.assign(d.me, p); d.names[d.me.id] = p.name; save(); },
    async names(ids) { const o = {}; ids.forEach(i => { o[i] = i === d.me.id ? d.me.name : d.names[i] || "Tourist"; }); return o; },
    async places() {
      return d.places.concat(curated()).map(p => {
        const rs = d.ratings.filter(r => r.place_id === p.id), a = d.admin[p.id] || {};
        const st = { n: rs.length, avg: rs.length ? rs.reduce((x, r) => x + r.stars, 0) / rs.length : 0,
          kept: rs.filter(r => r.kept === true).length, broke: rs.filter(r => r.kept === false).length, views: (d.views[p.id] || []).length };
        return Object.assign({}, p, { status: a.status || "neu", star: !!a.star, st });
      });
    },
    async ratings(pid) { return d.ratings.filter(r => r.place_id === pid).sort((a, b) => b.created_at.localeCompare(a.created_at)); },
    async myRatingsCount() { return d.ratings.filter(r => r.user_id === d.me.id).length; },
    async savePlace(doc, id) {
      if (id) { const i = d.places.findIndex(p => p.id === id); if (i >= 0) d.places[i] = Object.assign({}, d.places[i], doc); }
      else d.places.unshift(Object.assign({ id: rid(), owner: d.me.id, created_at: new Date().toISOString() }, doc));
      save();
    },
    async deletePlace(id) { d.places = d.places.filter(p => p.id !== id); d.ratings = d.ratings.filter(r => r.place_id !== id); delete d.admin[id]; save(); },
    async rate(pid, r) { d.ratings = d.ratings.filter(x => !(x.place_id === pid && x.user_id === d.me.id)); d.ratings.push(Object.assign({ place_id: pid, user_id: d.me.id, created_at: new Date().toISOString() }, r)); save(); },
    async view(pid) { const v = d.views[pid] || (d.views[pid] = []); if (!v.includes(visitorId())) { v.push(visitorId()); save(); } },
    async messages() { return d.messages.slice(-100); },
    onMessages(cb) { listeners.push(cb); },
    async send(body, photo) { const m = { id: (d.messages.length ? d.messages[d.messages.length - 1].id : 0) + 1, user_id: d.me.id, body, created_at: new Date().toISOString() }; if (photo) m.photo = photo; d.messages.push(m); save(); listeners.forEach(f => f()); },
    async delMessage(id) { d.messages = d.messages.filter(m => m.id !== id); save(); listeners.forEach(f => f()); },
    async upload(blob) { return await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); }); }
  };
}

let store = LIVE ? SupaStore() : DemoStore();

/* ---------- Zustand ---------- */
const S = { places: [], loaded: false, chat: [], chatLoaded: false, me: null, admin: false, names: {}, cat: "all", dist: "", sort: "rec", q: "", onlyFav: false, onlyOk: false,
  open: null, myRating: null, rate: ls.get("duerust-rate", 55), myRatings: 0, favs: new Set(ls.get("duerust-favs", [])) };
const signedIn = () => !!store.uid() && (!store.live || !!S.me);
const role = () => S.me ? S.me.role : "tourist";
function toggleFav(id) { S.favs.has(id) ? S.favs.delete(id) : S.favs.add(id); ls.set("duerust-favs", [...S.favs]); }
let toastT;
function toast(m) { const e = $("#toast"); e.textContent = m; e.style.display = "block"; clearTimeout(toastT); toastT = setTimeout(() => e.style.display = "none", 3400); }
function errMsg(e) {
  const m = (e && (e.message || e.error_description)) || "";
  if (/row-level security|not allowed|permission denied/i.test(m)) return t("e_rls");
  if (/rate limit|too many/i.test(m)) return t("e_many");
  if (/own place/i.test(m)) return t("own");
  if (/login|bad key/i.test(m)) return t("e_gen");
  if (/quota|storage/i.test(m)) return t("e_quota");
  return t("e_gen");
}
async function copy(text) { try { await navigator.clipboard.writeText(text); toast(t("copied")); } catch (e) { toast(t("copy_fail")); } }
function needLogin() { if (signedIn()) return false; toast(t("need_login")); location.hash = "#profil"; return true; }

/* ---------- Anzeige-Bausteine ---------- */
const catId = c => LEGACY_CAT[c] || c;
const catLabel = c => { const x = CATS.find(k => k.id === catId(c)); return x ? tx(x.l) : str(c, 40); };
const distLabel = d => d === "other" || d === "Anderes Viertel" ? t("other_dist") : str(d, 40);
const num = n => Math.round(n).toLocaleString(LOCALE[LANG]);
const tl = n => num(n) + " ₺";
const eur = n => "≈ " + (n / S.rate).toLocaleString(LOCALE[LANG], { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
const fmtAvg = a => a.toLocaleString(LOCALE[LANG], { maximumFractionDigits: 1 });
const starsEl = avg => { const f = Math.round(avg); return h("span", { class: "stars", "aria-label": fmtAvg(avg) + " / 5" }, "★".repeat(f) + "☆".repeat(5 - f)); };
const items = p => Array.isArray(p.items) ? p.items.filter(i => i && typeof i.n === "string" && i.p > 0).slice(0, 30) : [];
const info = p => (p.info && typeof p.info === "object") ? p.info : {};
const pDescr = p => p.kind === "redaktion" && info(p).d ? tx(info(p).d) : str(p.descr, 600);
const pTip = p => tx(info(p).tip);
const lvl = p => +p.level || +info(p).level || 0;
function levelEl(l) { l = +l; if (!(l >= 1 && l <= 4)) return null; return h("span", { class: "level" }, "₺".repeat(l), h("i", null, "₺".repeat(4 - l)), h("span", { class: "meta" }, " " + t("lv" + l))); }
function badges(p) {
  return [p.star ? h("span", { class: "pill star" }, "★ " + t("b_star")) : null,
    p.status === "ok" ? h("span", { class: "pill good" }, "✓ " + t("b_ok")) : null,
    p.status === "warn" ? h("span", { class: "pill bad" }, "! " + t("b_warn")) : null];
}
const ORDER = { ok: 2, neu: 1, warn: 0 };
const valueScore = p => p.st.n && lvl(p) ? p.st.avg * 2 - lvl(p) : -99;
function sortBy(arr, mode) {
  if (mode === "value") return arr.sort((a, b) => valueScore(b) - valueScore(a) || b.st.n - a.st.n);
  if (mode === "rating") return arr.sort((a, b) => (b.st.n ? b.st.avg : -1) - (a.st.n ? a.st.avg : -1) || b.st.n - a.st.n);
  if (mode === "cheap") return arr.sort((a, b) => (lvl(a) || 9) - (lvl(b) || 9) || (b.st.avg - a.st.avg));
  return sortPlaces(arr);
}
const sortPlaces = arr => arr.sort((a, b) => (b.star - a.star) || (ORDER[b.status] ?? 1) - (ORDER[a.status] ?? 1) || b.st.avg - a.st.avg || b.st.n - a.st.n || (b.created_at || "").localeCompare(a.created_at || ""));
const placeUrl = id => location.origin + location.pathname + "#ort-" + id;
const appUrl = () => location.origin + location.pathname;
const mapsUrl = p => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent([p.name, p.addr, p.dist === "other" ? "" : p.dist, "Istanbul"].filter(Boolean).join(" "));
function nameEl(uid) { return h("span", { "data-uid": uid }, S.names[uid] || "Tourist"); }
async function fillNames(root) {
  const ids = [...new Set([...root.querySelectorAll("[data-uid]")].map(e => e.getAttribute("data-uid")))].filter(i => !(i in S.names));
  if (ids.length) { try { Object.assign(S.names, await store.names(ids)); } catch (e) {} }
  root.querySelectorAll("[data-uid]").forEach(e => { const n = S.names[e.getAttribute("data-uid")]; if (n) e.textContent = n; });
}
function placeCard(p, big) {
  const st = p.st;
  return h("button", { class: "card" + (big ? " starcard" : ""), type: "button", onclick: () => { location.hash = "#ort-" + p.id; } },
    h("div", { class: "row" }, h("span", { class: "name grow", dir: "auto" }, str(p.name, 80)), S.favs.has(p.id) ? h("span", { class: "pill bad" }, "♥") : null),
    h("div", { class: "meta" }, catLabel(p.cat) + " · " + distLabel(p.dist)),
    big && pDescr(p) ? h("p", { dir: "auto" }, pDescr(p)) : null,
    (p.star || p.status !== "neu") ? h("div", { class: "row" }, badges(p)) : null,
    plRow(p));
}
function plRow(p) {
  const st = p.st;
  return h("div", { class: "pl", "aria-label": t("pl_t") },
    levelEl(lvl(p)) || h("span", { class: "meta" }, t("price_l") + ": –"),
    h("span", { class: "r" }, st.n ? [starsEl(st.avg), h("span", { class: "meta" }, fmtAvg(st.avg) + " (" + num(st.n) + ")")] : h("span", { class: "meta" }, "☆☆☆☆☆ " + t("no_stars"))));
}

/* ---------- Entdecken ---------- */
async function loadPlaces() {
  try { S.places = await store.places(); S.loaded = true; }
  catch (e) { S.loaded = true; put($("#placeList"), h("p", { class: "muted" }, t("load_err"))); return; }
  renderPlaces(); renderStars(); if (S.open) renderDetail(); renderProfil();
  const m = /^#ort-(.+)$/.exec(location.hash); if (m && !S.open) openPlace(m[1]);
}
function renderFilters() {
  put($("#chips"), [{ id: "all", l: null }, ...CATS].map(k => h("button", { class: "chip" + (S.cat === k.id ? " on" : ""), type: "button", "aria-pressed": String(S.cat === k.id),
    onclick: () => { S.cat = k.id; renderFilters(); renderPlaces(); } }, k.l ? tx(k.l) : t("all"))));
  const ds = $("#distSel");
  put(ds, h("option", { value: "" }, t("all_dist")), DISTS.map(d => h("option", { value: d }, distLabel(d)))); ds.value = S.dist;
  const ss = $("#sortSel");
  put(ss, ["rec", "value", "rating", "cheap"].map(m => h("option", { value: m }, t("so_" + m)))); ss.value = S.sort;
  $("#addBtn").textContent = role() === "anbieter" ? t("add_shop") : t("add_place");
}
function renderCatHint() {
  const box = $("#catHint");
  if (S.cat !== "bars" && S.cat !== "shisha") { put(box); return; }
  const b = S.cat === "bars" ? "bar" : "shi";
  put(box, h("div", { class: "hint" }, h("h3", null, t("h_" + b + "_t")), h("p", null, t("h_" + b + "1")), h("p", null, t("h_" + b + "2")), h("a", { href: "#check" }, t("h_link"))));
}
function renderPlaces() {
  renderCatHint();
  const box = $("#placeList");
  if (!S.loaded) { put(box, h("p", { class: "muted" }, t("loading"))); return; }
  const q = S.q.trim().toLowerCase();
  let arr = S.places.filter(p => (S.cat === "all" || catId(p.cat) === S.cat) && (!S.dist || p.dist === S.dist) && (!S.onlyFav || S.favs.has(p.id)) && (!S.onlyOk || p.status === "ok") &&
    (!q || [p.name, p.dist, catLabel(p.cat), pDescr(p), ...items(p).map(i => i.n)].join(" ").toLowerCase().includes(q)));
  sortBy(arr, S.sort);
  if (!arr.length) {
    const any = S.places.length;
    put(box, h("div", { class: "card" }, h("h3", null, S.onlyFav ? t("e_fav_t") : any ? t("e_none_t") : t("e_zero_t")),
      h("p", { class: "muted" }, S.onlyFav ? t("e_fav") : S.onlyOk ? t("e_ok") : any ? t("e_none") : t("e_zero")),
      h("button", { class: "btn sm", type: "button", style: "align-self:flex-start", onclick: () => openForm() }, t("recommend"))));
    return;
  }
  put(box, arr.map(p => placeCard(p, false)), impLink());
}

/* ---------- Stars ---------- */
function renderStars() {
  const v = $("#v-stars"), arr = sortPlaces(S.places.filter(p => p.star));
  put(v, h("h2", null, "★ " + t("st_t")), h("p", { class: "muted" }, t("st_sub")),
    !S.loaded ? h("p", { class: "muted" }, t("loading")) :
    arr.length ? arr.map(p => placeCard(p, true)) : h("div", { class: "card" }, h("p", { class: "muted" }, t("st_empty")),
      S.admin ? h("p", { class: "meta" }, t("demo_admin")) : null));
}

/* ---------- Detail ---------- */
function closeSheet() {
  $("#sheet").classList.remove("on"); put($("#sheetBox"));
  const was = S.open; S.open = null;
  if (was && /^#ort-/.test(location.hash)) history.replaceState(null, "", "#orte");
}
function showSheet(...kids) { put($("#sheetBox"), kids); $("#sheet").classList.add("on"); $("#sheetBox").scrollTop = 0; }
const seen = new Set();
function openPlace(id) {
  const p = S.places.find(x => x.id === id);
  if (!p) { if (S.loaded) toast(t("gone")); return; }
  S.open = id; S.myRating = null;
  if (!seen.has(id)) { seen.add(id); store.view(id).then(loadPlacesQuiet); }
  showSheet(h("div", { class: "row" }, h("span", { class: "grow" }), h("button", { class: "btn sm", type: "button", onclick: closeSheet }, t("close"))),
    h("div", { id: "dyn", style: "display:flex;flex-direction:column;gap:12px" }), h("div", { id: "rateBox" }));
  renderDetail();
}
let quietT; function loadPlacesQuiet() { clearTimeout(quietT); quietT = setTimeout(loadPlaces, 400); }
async function renderDetail() {
  const id = S.open; if (!id || !$("#dyn")) return;
  const p = S.places.find(x => x.id === id); if (!p) { closeSheet(); return; }
  const st = p.st, it = items(p), vendor = p.kind === "anbieter", cur = p.kind === "redaktion", mine = !!p.owner && p.owner === store.uid(), inf = info(p);
  let rs = []; try { rs = await store.ratings(id); } catch (e) {}
  if (S.open !== id || !$("#dyn")) return;
  const fav = S.favs.has(id);
  put($("#dyn"),
    h("div", null, h("h2", { dir: "auto" }, str(p.name, 80)), h("div", { class: "meta" }, catLabel(p.cat) + " · " + distLabel(p.dist) + (p.addr ? " · " + str(p.addr, 160) : ""))),
    h("div", { class: "row" }, badges(p), h("span", { class: "pill kind" }, t("k_" + (p.kind || "tipp"))), h("span", { class: "meta" }, t("views", { n: num(st.views) }))),
    h("div", null, h("p", { class: "meta" }, t("pl_t")), h("div", { class: "plbox" },
      h("div", null, h("span", { class: "meta" }, t("price_l")), levelEl(lvl(p)) || h("span", { class: "meta" }, "–")),
      h("div", null, h("span", { class: "meta" }, t("rating_l")), st.n ? [starsEl(st.avg), h("span", { class: "meta" }, t("avg_of", { a: fmtAvg(st.avg), n: num(st.n) }))] : h("span", { class: "meta" }, t("no_rating")),
        S.admin && vendor && (st.kept + st.broke) ? h("span", { class: "meta" }, t("kept_of", { k: num(st.kept), n: num(st.kept + st.broke) })) : vendor && st.kept ? h("span", { class: "pill good" }, t("kept") + " · " + num(st.kept)) : null))),
    pDescr(p) ? h("p", { dir: "auto" }, pDescr(p)) : null,
    pTip(p) ? h("div", { class: "hint" }, h("h3", null, t("tip")), h("p", null, pTip(p))) : null,
    cur ? h("p", { class: "muted" }, t("cur_note") + " ", okUrl(inf.src) ? h("a", { href: inf.src, target: "_blank", rel: "noopener" }, t("source")) : null) : null,
    !cur ? h("div", { class: "card" }, h("h3", null, vendor ? t("p_vendor") : t("p_tipp")),
      it.length ? h("div", { class: "plist" }, it.map(i => h("div", { class: "pr" }, h("span", { class: "l", dir: "auto" }, str(i.n, 60)), h("span", { class: "v" }, tl(i.p), h("small", null, eur(i.p)))))) : h("p", { class: "muted" }, t("p_none")),
      vendor ? h("p", { class: "muted" }, t("vendor_note")) : null) : null,
    h("div", { class: "row" },
      h("button", { class: "fav", type: "button", "aria-pressed": String(fav), onclick: () => { toggleFav(id); renderDetail(); renderPlaces(); toast(S.favs.has(id) ? t("t_fav_on") : t("t_fav_off")); } }, fav ? t("fav_on") : t("fav_add")),
      h("button", { class: "btn sm pri", type: "button", onclick: () => shareCard(p) }, t("share_img")),
      h("button", { class: "btn sm", type: "button", onclick: () => copyText(p) }, t("copy_link")),
      h("a", { class: "btn sm", href: mapsUrl(p), target: "_blank", rel: "noopener" }, t("map")),
      mine ? h("button", { class: "btn sm", type: "button", onclick: () => openForm(id) }, t("edit")) : null,
      mine || (S.admin && !cur) ? h("button", { class: "btn sm danger", type: "button", onclick: async e => {
        const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = t("del_sure"); return; }
        try { await store.deletePlace(id); closeSheet(); toast(t("deleted")); loadPlaces(); } catch (er) { toast(errMsg(er)); }
      } }, t("del")) : null),
    S.admin ? adminBox(p) : null,
    h("div", { style: "display:flex;flex-direction:column;gap:10px" }, h("h3", null, t("exp")),
      rs.length ? rs.map(r => h("div", { class: "rev" },
        h("div", { class: "row" }, starsEl(r.stars), h("span", { class: "meta" }, nameEl(r.user_id)),
          r.kept === true ? h("span", { class: "pill good" }, t("kept")) : r.kept === false && S.admin ? h("span", { class: "pill bad" }, t("broke")) : null),
        r.body ? h("p", { dir: "auto" }, str(r.body, 600)) : null,
        okPhoto(r.photo) ? h("img", { src: r.photo, alt: "", loading: "lazy" }) : null)) : h("p", { class: "muted" }, t("no_exp"))));
  fillNames($("#dyn"));
  S.myRating = rs.find(r => r.user_id === store.uid()) || null;
  renderRateBox(true);
}
function adminBox(p) {
  let status = p.status || "neu", star = !!p.star;
  const seg = h("div", { class: "seg" });
  const draw = () => put(seg, ["neu", "ok", "warn"].map(s => h("button", { type: "button", class: status === s ? "on" : "", onclick: () => { status = s; draw(); } }, t("adm_" + s))));
  draw();
  const cb = h("input", { type: "checkbox", id: "admStar" }); cb.checked = star; cb.addEventListener("change", () => { star = cb.checked; });
  return h("div", { class: "card admin" }, h("h3", null, t("adm_t")), h("p", { class: "meta" }, t("adm_status")), seg,
    h("label", { class: "tglrow", for: "admStar" }, cb, "★ " + t("adm_star")),
    h("button", { class: "btn sm pri", type: "button", style: "align-self:flex-start", onclick: async () => {
      try { await store.adminSet(p.id, status, star); toast(t("adm_saved")); loadPlaces(); } catch (e) { toast(errMsg(e)); } } }, t("save")));
}
function renderRateBox(force) {
  const box = $("#rateBox"), id = S.open; if (!box || !id) return;
  const p = S.places.find(x => x.id === id); if (!p) return;
  if (p.owner && p.owner === store.uid()) { put(box, h("p", { class: "muted" }, t("own"))); return; }
  if (!signedIn()) { put(box, h("div", { class: "card" }, h("h3", null, t("was_here")), h("p", { class: "muted" }, t("login_rate")), h("a", { class: "btn pri", href: "#profil", style: "align-self:flex-start" }, t("login")))); return; }
  if (!force && box.dataset.for === id && box.children.length) return;
  box.dataset.for = id;
  const mine = S.myRating || {};
  let s = mine.stars || 0, k = mine.kept, ph = okPhoto(mine.photo) ? mine.photo : null;
  const pick = h("div", { class: "starpick", role: "group" });
  const drawStars = () => put(pick, [1, 2, 3, 4, 5].map(i => h("button", { type: "button", class: i <= s ? "on" : "", "aria-label": i + " / 5", onclick: () => { s = i; drawStars(); } }, "★")));
  drawStars();
  const seg = h("div", { class: "seg" });
  const drawSeg = () => put(seg, h("button", { type: "button", class: k === true ? "on" : "", onclick: () => { k = true; drawSeg(); } }, t("kept")),
    h("button", { type: "button", class: k === false ? "on" : "", onclick: () => { k = false; drawSeg(); } }, t("broke")));
  drawSeg();
  const txt = h("textarea", { id: "rateText", maxlength: "600", placeholder: t("r_ph") }); txt.value = mine.body || "";
  const phState = h("span", { class: "meta" }, ph ? t("ph_ok") : "");
  const file = h("input", { type: "file", id: "ratePhoto", accept: "image/*", class: "hide", onchange: async e => {
    const f = e.target.files[0]; if (!f) return; phState.textContent = t("ph_load"); const r = await upload(f); ph = r || ph; phState.textContent = ph ? t("ph_ok") : ""; } });
  const btn = h("button", { class: "btn pri", type: "submit" }, t("r_save"));
  put(box, h("form", { class: "card", onsubmit: async e => {
      e.preventDefault(); if (!s) { toast(t("r_pick")); return; }
      const r = { stars: s, body: txt.value.trim().slice(0, 600), kept: p.kind === "anbieter" && typeof k === "boolean" ? k : null, photo: ph || null };
      btn.disabled = true;
      try { await store.rate(id, r); toast(t("r_thx")); S.myRating = r; S.myRatings = await store.myRatingsCount(); loadPlaces(); } catch (er) { toast(errMsg(er)); } finally { btn.disabled = false; }
    } },
    h("h3", null, mine.stars ? t("r_edit") : t("r_new")), pick, p.kind === "anbieter" ? seg : null, txt,
    h("div", { class: "row" }, h("label", { class: "btn sm", style: "flex-direction:row;color:var(--ink)" }, t("ph_add"), file), phState, h("span", { class: "grow" }), btn)));
}

/* ---------- Teilen ---------- */
function copyText(p) {
  const st = p.st;
  copy(p.name + " (" + distLabel(p.dist) + ")" + (st.n ? " · " + fmtAvg(st.avg) + "/5" : "") + (p.status === "ok" ? " · " + t("img_ok") : "") + "\n" + placeUrl(p.id));
}
function wrap(c, text, x, y, maxW, lh, maxLines) {
  const words = text.split(/\s+/); let line = "", lines = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? line + " " + words[i] : words[i];
    if (c.measureText(test).width > maxW && line) { lines++; if (lines === maxLines) { c.fillText(line + " …", x, y); return y + lh; } c.fillText(line, x, y); y += lh; line = words[i]; }
    else line = test;
  }
  if (line) { c.fillText(line, x, y); y += lh; } return y;
}
function roundRect(c, x, y, w, hh, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + hh, r); c.arcTo(x + w, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
async function shareCard(p) {
  try { await document.fonts.ready; } catch (e) {}
  const W = 1080, H = 1350, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const c = cv.getContext("2d"), st = p.st, rtl = document.documentElement.dir === "rtl";
  const D = '"Bricolage Grotesque", "Trebuchet MS", sans-serif', B = '"Instrument Sans", system-ui, sans-serif';
  c.direction = rtl ? "rtl" : "ltr"; c.textAlign = rtl ? "right" : "left"; const X = rtl ? W - 80 : 80;
  c.fillStyle = "#0d2536"; c.fillRect(0, 0, W, H);
  c.fillStyle = "#1a4fb4"; c.beginPath(); c.arc(rtl ? -60 : W + 60, -40, 420, 0, Math.PI * 2); c.fill();
  c.direction = "ltr"; c.textAlign = rtl ? "right" : "left";
  c.fillStyle = "#ffffff"; c.font = "800 64px " + D; c.fillText("dürüst.", X, 140);
  c.direction = rtl ? "rtl" : "ltr";
  c.fillStyle = "#8eaaba"; c.font = "500 34px " + B; c.fillText(t("img_sub"), X, 192);
  c.fillStyle = "#ffe27a"; c.font = "600 40px " + B; c.fillText(p.star ? t("img_star") : t("img_tip"), X, 330);
  c.fillStyle = "#ffffff"; c.font = "800 84px " + D;
  let y = wrap(c, p.name.replace(/^Beispiel:\s*/, ""), X, 430, W - 160, 92, 3);
  c.fillStyle = "#8eaaba"; c.font = "500 36px " + B; c.fillText(catLabel(p.cat) + " · " + distLabel(p.dist), X, y + 6); y += 90;
  if (p.status === "ok") { const w = 460; c.fillStyle = "#62d6a0"; roundRect(c, rtl ? W - 80 - w : 80, y - 10, w, 64, 32); c.fill(); c.fillStyle = "#06221a"; c.font = "700 32px " + B; c.fillText("✓ " + t("img_ok"), rtl ? W - 112 : 112, y + 33); y += 100; }
  if (st.n) { c.fillStyle = "#f0b955"; c.font = "700 56px " + B; c.fillText("★".repeat(Math.round(st.avg)) + "☆".repeat(5 - Math.round(st.avg)), X, y + 20);
    c.fillStyle = "#e4eef4"; c.font = "600 34px " + B; c.fillText(t("img_avg", { a: fmtAvg(st.avg), n: num(st.n) }), X, y + 80); y += 140; }
  const d = pTip(p) || pDescr(p); if (d) { c.fillStyle = "#e4eef4"; c.font = "500 38px " + B; wrap(c, d, X, y + 10, W - 160, 52, 4); }
  c.fillStyle = "#8eaaba"; c.font = "500 30px " + B; c.fillText(t("img_foot"), X, H - 170);
  c.direction = "ltr"; c.fillStyle = "#ffffff"; c.font = "600 34px " + B; c.fillText(location.host + location.pathname.replace(/\/$/, ""), X, H - 100);
  const blob = await new Promise(r => cv.toBlob(r, "image/png"));
  if (!blob) { toast(t("e_gen")); return; }
  const file = new File([blob], "duerust-" + (p.name.replace(/[^\wäöüß-]+/gi, "-").slice(0, 40) || "tipp") + ".png", { type: "image/png" });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: p.name + " " + placeUrl(p.id) }); return; } }
  catch (e) { if (e && e.name === "AbortError") return; }
  const url = URL.createObjectURL(blob);
  showSheet(h("div", { class: "row" }, h("h2", { class: "grow" }, t("sh_t")), h("button", { class: "btn sm", type: "button", onclick: closeSheet }, t("close"))),
    h("img", { src: url, alt: p.name, style: "width:100%;border-radius:12px" }),
    h("a", { class: "btn pri", href: url, download: file.name, style: "align-self:flex-start" }, t("sh_save")), h("p", { class: "muted" }, t("sh_hint")));
}
async function shareApp() {
  const text = t("app_text") + " " + appUrl();
  try { if (navigator.share) { await navigator.share({ title: "dürüst Istanbul", text, url: appUrl() }); return; } } catch (e) { if (e && e.name === "AbortError") return; }
  copy(text);
}

/* ---------- Ort / Geschäft anlegen ---------- */
function openForm(editId) {
  if (needLogin()) return;
  const ex = editId ? S.places.find(x => x.id === editId) : null;
  const vendor = ex ? ex.kind === "anbieter" : role() === "anbieter";
  const cat = h("select", { id: "fCat" }, CATS.map(c => h("option", { value: c.id }, tx(c.l)))); cat.value = ex ? catId(ex.cat) : (S.cat !== "all" ? S.cat : "food");
  const dist = h("select", { id: "fDist" }, DISTS.map(d => h("option", { value: d }, distLabel(d)))); dist.value = ex ? ex.dist : (S.dist || DISTS[0]);
  const name = h("input", { type: "text", id: "fName", maxlength: "80", value: ex ? str(ex.name, 80) : "" });
  const addr = h("input", { type: "text", id: "fAddr", maxlength: "160", placeholder: t("f_addr_ph"), value: ex ? str(ex.addr, 160) : "" });
  const desc = h("textarea", { id: "fDesc", maxlength: "600" }); desc.value = ex ? str(ex.descr, 600) : "";
  const rows = h("div", { style: "display:flex;flex-direction:column;gap:6px" });
  let rc = 0;
  const addRow = (n, pr) => { rc++; const row = h("div", { class: "itemrow" },
    h("input", { type: "text", id: "fItN" + rc, maxlength: "60", placeholder: t("f_item_ph"), "aria-label": t("f_item_ph"), value: n || "" }),
    h("input", { type: "number", id: "fItP" + rc, min: "1", step: "1", inputmode: "numeric", placeholder: "₺", "aria-label": "₺", value: pr || "" }),
    h("button", { type: "button", class: "btn sm", "aria-label": "×", onclick: () => row.remove() }, "×")); rows.append(row); };
  (ex ? items(ex) : []).forEach(i => addRow(i.n, i.p)); if (!rows.children.length) { addRow(); addRow(); }
  let level = ex ? lvl(ex) : 0;
  const lvPick = h("div", { class: "lvpick", role: "group", "aria-label": t("f_level") });
  const drawLv = () => put(lvPick, [1, 2, 3, 4].map(l => h("button", { type: "button", class: "chip" + (level === l ? " on" : ""), "aria-pressed": String(level === l), onclick: () => { level = l; drawLv(); } }, "₺".repeat(l) + " " + t("lv" + l))));
  drawLv();
  const agree = h("input", { type: "checkbox", id: "fAgree" }); if (ex) agree.checked = true;
  const btn = h("button", { class: "btn pri", type: "submit" }, ex ? t("save") : t("publish"));
  showSheet(h("form", { style: "display:flex;flex-direction:column;gap:12px", onsubmit: async e => {
      e.preventDefault();
      const nm = name.value.trim(); if (nm.length < 2) { toast(t("f_e_name")); return; }
      const its = [...rows.children].map(r => ({ n: r.children[0].value.trim().slice(0, 60), p: Math.round(parseFloat(r.children[1].value)) })).filter(i => i.n && i.p > 0);
      if (!level) { toast(t("f_e_level")); return; }
      if (vendor && !its.length) { toast(t("f_e_items")); return; }
      if (vendor && !agree.checked) { toast(t("f_e_agree")); return; }
      const doc = { name: nm, cat: cat.value, dist: dist.value, addr: addr.value.trim(), descr: desc.value.trim(), kind: vendor ? "anbieter" : "tipp", items: its, level };
      btn.disabled = true;
      try { await store.savePlace(doc, editId); closeSheet(); toast(t("f_ok")); loadPlaces(); } catch (er) { toast(errMsg(er)); btn.disabled = false; }
    } },
    h("div", { class: "row" }, h("h2", { class: "grow" }, ex ? t("f_edit") : vendor ? t("f_shop") : t("f_place")), h("button", { class: "btn sm", type: "button", onclick: closeSheet }, t("cancel"))),
    h("p", { class: "muted" }, vendor ? t("f_note_shop") : t("f_note_place")),
    h("label", null, vendor ? t("f_name_shop") : t("f_name"), name),
    h("div", { class: "row" }, h("label", { class: "grow" }, t("f_cat"), cat), h("label", { class: "grow" }, t("f_dist"), dist)),
    h("div", { style: "display:flex;flex-direction:column;gap:6px" }, h("h3", null, t("f_level")), lvPick),
    h("label", null, t("f_addr"), addr), h("label", null, vendor ? t("f_desc_shop") : t("f_desc"), desc),
    h("div", { style: "display:flex;flex-direction:column;gap:6px" }, h("h3", null, vendor ? t("f_items_shop") : t("f_items")), rows,
      h("button", { type: "button", class: "btn sm", style: "align-self:flex-start", onclick: () => addRow() }, t("f_row"))),
    vendor ? h("label", { style: "flex-direction:row;align-items:flex-start;gap:8px;color:var(--ink);font-weight:400" }, agree, h("span", null, t("f_agree"))) : null,
    btn));
}

/* ---------- Fotos ---------- */
async function upload(file) {
  if (needLogin()) return null;
  try {
    const bmp = await createImageBitmap(file), m = store.live ? 1280 : 640, sc = Math.min(1, m / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, "image/jpeg", .8));
    const url = await store.upload(blob); return okPhoto(url) ? url : null;
  } catch (e) { toast(t("ph_fail")); return null; }
}

/* ---------- Chat ---------- */
let chatPh = null;
async function loadChat() { try { S.chat = await store.messages(); S.chatLoaded = true; renderChat(); } catch (e) { put($("#chatList"), h("p", { class: "muted" }, t("c_err"))); } }
function renderChat() {
  const box = $("#chatList"); if (!S.chatLoaded) { put(box, h("p", { class: "muted" }, t("loading"))); return; }
  if (!S.chat.length) { put(box, h("p", { class: "muted" }, t("c_empty"))); return; }
  const v = $("#v-chat"), atEnd = v.scrollHeight - v.scrollTop - v.clientHeight < 80;
  put(box, S.chat.map(m => h("div", { class: "msg" + (m.user_id === store.uid() ? " me" : ""), dir: "auto" },
    h("span", { class: "who" }, nameEl(m.user_id)), m.body ? h("span", { dir: "auto" }, str(m.body, 500)) : null,
    okPhoto(m.photo) ? h("img", { src: m.photo, alt: "", loading: "lazy" }) : null,
    h("div", { class: "row" }, h("span", { class: "meta grow" }, new Date(m.created_at).toLocaleString(LOCALE[LANG], { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })),
      m.user_id === store.uid() || S.admin ? h("button", { class: "del", type: "button", onclick: async () => { try { await store.delMessage(m.id); if (store.live) loadChat(); } catch (e) { toast(errMsg(e)); } } }, t("del")) : null))));
  fillNames(box); if (atEnd) v.scrollTop = v.scrollHeight;
}
$("#chatBar").addEventListener("submit", async e => {
  e.preventDefault(); if (needLogin()) return;
  const m = $("#chatText").value.trim(); if (!m && !chatPh) return;
  try { await store.send(m.slice(0, 500), chatPh); $("#chatText").value = ""; chatPh = null; $("#chatPhotoTxt").textContent = t("c_photo"); if (store.live) loadChat(); const v = $("#v-chat"); setTimeout(() => v.scrollTop = v.scrollHeight, 50); }
  catch (er) { toast(errMsg(er)); }
});
$("#chatPhoto").addEventListener("change", async e => {
  const f = e.target.files[0]; if (!f) return;
  $("#chatPhotoTxt").textContent = t("c_load"); chatPh = await upload(f); $("#chatPhotoTxt").textContent = chatPh ? t("c_photo") + " ✓" : t("c_photo"); e.target.value = "";
});

/* ---------- Preis-Check ---------- */
const taxiFare = km => Math.max(DATA.taxi.min, DATA.taxi.start + DATA.taxi.km * km);
function verdict(p, lo, hi) {
  const range = t("v_range", { lo: tl(lo), hi: tl(hi) });
  if (p <= hi) return { c: "good", t: p < lo ? t("v_cheap") : t("v_fair"), d: range };
  if (p <= hi * 1.5) return { c: "warn", t: t("v_dear"), d: range + " " + t("v_dear_d") };
  return { c: "bad", t: t("v_bad"), d: range + " " + t("v_bad_d") };
}
function renderCheck() {
  const item = h("select", { id: "ckItem" }, DATA.checks.map(c => h("option", { value: c.id }, tx(c.n))));
  const price = h("input", { type: "number", id: "ckPrice", min: "1", step: "1", inputmode: "numeric", placeholder: "₺" });
  const km = h("input", { type: "number", id: "ckKm", min: "0", step: "0.5", inputmode: "decimal", value: "8" });
  const kmWrap = h("label", { for: "ckKm" }, t("ck_km"), km);
  const out = h("div", { "aria-live": "polite" });
  const calc = () => {
    const c = DATA.checks.find(x => x.id === item.value); kmWrap.classList.toggle("hide", !c.taxi);
    const p = parseFloat(price.value); if (!(p > 0)) { put(out); return; }
    let v;
    if (c.taxi) { const f = taxiFare(Math.max(0, parseFloat(km.value) || 0)); v = verdict(p, Math.round(f * 0.95), Math.round(f * 1.25)); v.d = t("v_taxi", { f: tl(f) }) + (v.c === "good" ? "" : " " + t("v_taxi_bad")); }
    else v = verdict(p, c.lo, c.hi);
    put(out, h("div", { class: "verdict " + v.c }, h("b", null, v.t), h("p", null, v.d), c.note ? h("p", { class: "muted" }, tx(c.note)) : null, h("p", { class: "meta" }, tl(p) + " " + eur(p))));
  };
  [item, price, km].forEach(e => e.addEventListener("input", calc)); calc();
  const kmT = h("input", { type: "number", id: "km", min: "0", step: "0.5", value: "8", inputmode: "decimal" });
  const tOut = h("div", { class: "pr" });
  const tCalc = () => { const f = taxiFare(Math.max(0, parseFloat(kmT.value) || 0)); put(tOut, h("span", { class: "l" }, t("tx_fair"), h("small", null, t("tx_plus"))), h("span", { class: "v" }, tl(f), h("small", null, eur(f)))); };
  kmT.addEventListener("input", tCalc); tCalc();
  const rate = h("input", { type: "number", id: "rate", min: "1", step: "0.1", value: S.rate, style: "width:96px", "aria-label": "₺ / €" });
  rate.addEventListener("change", () => { const r = parseFloat(rate.value); if (r > 1) { S.rate = r; ls.set("duerust-rate", r); renderCheck(); if (S.open) renderDetail(); } });
  const links = DATA.sources.filter(s => okUrl(s[1]));
  put($("#v-check"),
    h("h2", null, t("ck_t")), h("p", { class: "muted" }, t("ck_sub")),
    h("div", { class: "card" }, h("label", { for: "ckItem" }, t("ck_what"), item), kmWrap, h("label", { for: "ckPrice" }, t("ck_price"), price), out),
    h("div", { class: "card" }, h("h3", null, t("tx_t")), h("label", { for: "km" }, t("ck_km"), kmT), h("div", { class: "plist" }, tOut), h("p", { class: "muted" }, t("tx_note"))),
    h("div", { class: "card" }, h("h3", null, t("usual")), h("div", { class: "plist" }, DATA.checks.filter(c => !c.taxi).map(c => h("div", { class: "pr" }, h("span", { class: "l" }, tx(c.n)), h("span", { class: "v" }, tl(c.lo) + " – " + tl(c.hi)))))),
    h("div", { class: "card" }, h("h3", null, t("en_t")), h("div", { class: "plist" },
      h("div", { class: "pr" }, h("span", { class: "l" }, "Hagia Sophia", h("small", null, t("en_gal"))), h("span", { class: "v" }, "25 €")),
      h("div", { class: "pr" }, h("span", { class: "l" }, "Galata"), h("span", { class: "v" }, "30 €")),
      h("div", { class: "pr" }, h("span", { class: "l" }, "Sultanahmet Camii"), h("span", { class: "v" }, t("en_free"))))),
    h("div", { class: "card" }, h("h3", null, t("fx_t")), h("div", { class: "row", dir: "ltr" }, h("span", null, "1 € ="), rate, h("span", null, "₺")), h("p", { class: "muted" }, t("fx_note"))),
    h("p", { class: "muted" }, t("src_t") + ": ", links.map((s, i) => [h("a", { href: s[1], target: "_blank", rel: "noopener" }, s[0]), i < links.length - 1 ? ", " : ""]), ". " + t("src_note")));
}

/* ---------- Profil ---------- */
function shareBox() {
  return h("div", { class: "card" }, h("h3", null, t("sc_t")), h("p", { class: "muted" }, t("sc_d")),
    h("button", { class: "btn pri", type: "button", style: "align-self:flex-start", onclick: shareApp }, t("sc_btn")), h("p", { class: "muted" }, t("sc_home")));
}
function trustBox() { return h("div", { class: "card" }, h("h3", null, t("tr_t")), h("p", null, t("tr1")), h("p", null, t("tr2")), h("p", null, t("tr3"))); }
function renderProfil() {
  const v = $("#v-profil");
  if (!S.me) { put(v, h("p", { class: "muted" }, t("loading"))); return; }
  const me = S.me, myPlaces = S.places.filter(p => p.owner && p.owner === store.uid()), favs = S.places.filter(p => S.favs.has(p.id));
  const nm = h("input", { type: "text", id: "pName", maxlength: "40", value: me.name });
  const seg = h("div", { class: "seg" },
    h("button", { type: "button", class: me.role === "tourist" ? "on" : "", onclick: () => saveProfile({ role: "tourist" }) }, t("role_tourist")),
    h("button", { type: "button", class: me.role === "anbieter" ? "on" : "", onclick: () => saveProfile({ role: "anbieter" }) }, t("role_vendor")));
  const linkList = (arr, empty) => arr.length ? arr.map(p => h("a", { class: "btn", href: "#ort-" + p.id, style: "flex-direction:column;align-items:flex-start" }, str(p.name, 80),
    h("span", { class: "meta" }, catLabel(p.cat) + " · " + t("views", { n: num(p.st.views) })))) : h("p", { class: "muted" }, empty);
  put(v, h("h2", null, t("hello", { n: me.name })),
    S.admin && !store.live ? h("div", { class: "card admin" }, h("h3", null, t("adm_t")), h("p", { class: "muted" }, t("demo_admin"))) : null,
    h("div", { class: "card" }, h("h3", null, t("favs")), linkList(favs, t("e_fav"))),
    shareBox(),
    h("div", { class: "card" }, h("h3", null, t("role_t")), seg, h("p", { class: "muted" }, me.role === "anbieter" ? t("role_vendor_d") : t("role_tourist_d")),
      h("button", { class: "btn pri", type: "button", style: "align-self:flex-start", onclick: () => openForm() }, me.role === "anbieter" ? t("f_shop") : t("f_place"))),
    h("div", { class: "card" }, h("h3", null, t("mine")), linkList(myPlaces, t("mine_empty")), h("p", { class: "meta" }, t("my_r", { n: num(S.myRatings) }))),
    h("form", { class: "card", onsubmit: e => { e.preventDefault(); const n = nm.value.trim(); if (n) saveProfile({ name: n.slice(0, 40) }); } },
      h("label", { for: "pName" }, t("name_l"), nm), h("button", { class: "btn sm", type: "submit", style: "align-self:flex-start" }, t("name_save")), h("p", { class: "muted" }, t("name_tip"))),
    trustBox(),
    store.live ? h("p", { class: "muted" }, t("anon_note")) : null,
    store.live && !S.admin ? adminCodeBox() : null,
    impLink());
}
function impLink() { return h("p", { class: "meta", style: "text-align:center;padding:8px 0" }, h("a", { href: "impressum.html" }, t("imp"))); }
function adminCodeBox() {
  const inp = h("input", { type: "text", id: "admCode", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", maxlength: "20" });
  return h("details", { class: "card" }, h("summary", { class: "meta", style: "cursor:pointer" }, t("adm_code_t")),
    h("form", { style: "display:flex;flex-direction:column;gap:8px;margin-top:8px", onsubmit: async e => {
        e.preventDefault();
        try { if (await store.adminCode(inp.value)) { S.admin = true; toast(t("adm_code_ok")); renderProfil(); loadPlaces(); renderChat(); } else toast(t("adm_code_bad")); }
        catch (er) { toast(errMsg(er)); }
      } }, h("label", { for: "admCode" }, t("adm_code_l"), inp), h("button", { class: "btn sm", type: "submit", style: "align-self:flex-start" }, t("adm_code_btn"))));
}
async function saveProfile(patch) {
  const p = Object.assign({}, S.me, patch);
  try { await store.saveProfile(p); S.me = p; S.names[store.uid()] = p.name; renderProfil(); renderFilters(); toast(t("adm_saved")); } catch (e) { toast(errMsg(e)); }
}
async function afterAuth() {
  try { S.me = await store.profile(); } catch (e) { S.me = null; }
  if (S.me) S.names[store.uid()] = S.me.name;
  try { S.admin = await store.isAdmin(); } catch (e) { S.admin = false; }
  try { S.myRatings = await store.myRatingsCount(); } catch (e) {}
  renderFilters(); renderProfil(); renderChat(); renderStars(); if (S.open) renderDetail();
}

/* ---------- Sprache wechseln, Navigation ---------- */
function renderAll() {
  applyStatic(); renderFilters(); renderPlaces(); renderStars(); renderCheck(); renderChat(); renderProfil();
  const ban = $("#banner"); if (!store.live) { ban.textContent = t("demo"); ban.classList.remove("hide"); } else ban.classList.add("hide");
  if (S.open) { if ($("#dyn")) renderDetail(); else closeSheet(); }
}
function setupLang() {
  const sel = $("#langSel");
  put(sel, I18N.langs.map(l => h("option", { value: l.id }, l.name))); sel.value = LANG;
  sel.addEventListener("change", () => { LANG = sel.value; ls.set("duerust-lang", LANG); renderAll(); });
}
const VIEWS = ["orte", "stars", "check", "chat", "profil"];
function route() {
  const hsh = location.hash.slice(1), m = /^ort-(.+)$/.exec(hsh);
  const v = m ? "orte" : (VIEWS.includes(hsh) ? hsh : "orte");
  document.querySelectorAll(".view").forEach(e => e.classList.toggle("on", e.id === "v-" + v));
  document.querySelectorAll("nav a").forEach(a => { const on = a.dataset.v === v; a.classList.toggle("on", on); if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  if (m) { if (S.open !== m[1]) openPlace(m[1]); } else if (S.open) closeSheet();
  if (v === "chat") { const c = $("#v-chat"); setTimeout(() => c.scrollTop = c.scrollHeight, 0); }
}
window.addEventListener("hashchange", route);
$("#q").addEventListener("input", e => { S.q = e.target.value; renderPlaces(); });
$("#distSel").addEventListener("change", e => { S.dist = e.target.value; renderPlaces(); });
$("#sortSel").addEventListener("change", e => { S.sort = e.target.value; renderPlaces(); });
$("#addBtn").addEventListener("click", () => openForm());
$("#favChip").addEventListener("click", e => { S.onlyFav = !S.onlyFav; e.currentTarget.setAttribute("aria-pressed", String(S.onlyFav)); renderPlaces(); });
$("#trustChip").addEventListener("click", e => { S.onlyOk = !S.onlyOk; e.currentTarget.setAttribute("aria-pressed", String(S.onlyOk)); renderPlaces(); });
$("#sheet").addEventListener("click", e => { if (e.target.id === "sheet") closeSheet(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") closeSheet(); });

async function boot() {
  setupLang(); renderAll(); route();
  /* Live-Modus nur, wenn die Datenbank antwortet; sonst weiter im Demo-Modus */
  if (store.live) {
    try { await store.init(); }
    catch (e) { console.warn("Dürüst: Live-Datenbank nicht erreichbar, Demo-Modus aktiv.", e && (e.code || e.message)); store = DemoStore(); PHOTO_PREFIX = "data:image/jpeg;base64,"; renderAll(); }
  }
  await afterAuth();
  store.onMessages(() => loadChat());
  await Promise.all([loadPlaces(), loadChat()]);
  route();
}
boot();
