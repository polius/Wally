/* The frame around every page: sidebar, phone tab bar, the person switch, routing and keys. */
import { $, t, esc, state, av, pname, icon, couple, savePrefs, emit, POST, MOD } from "./core.js";
import { hideTip, dialogOpen } from "./ui.js";

const PAGES = {
  dashboard: () => import("./pages/dashboard.js"),
  transactions: () => import("./pages/transactions.js"),
  recurring: () => import("./pages/recurring.js"),
  budget: () => import("./pages/budget.js"),
  settings: () => import("./pages/settings.js"),
  review: () => import("./pages/review.js"),
};
/* Places: four, plus Settings at the foot of the sidebar (on phones, in the person menu at the top) */
const NAV = [
  ["dashboard", "/", "overview", () => t("Summary")],
  ["transactions", "/transactions", "list", () => t("Transactions")],
  ["budget", "/budget", "target", () => t("Budget")],
  ["recurring", "/recurring", "repeat", () => t("Recurring")],
];
const SETTINGS = ["settings", "/settings", "settings", () => t("Settings")];

let page = null;       // the page module on screen
let pageName = "";
let pageToken = 0;
let opened = false;    // false while the frame from last time is up and the data is on its way

/* Where Wally was, to come back to it after signing in. In this tab only: signing in in another
   tab, or after closing this one, follows that tab's own page or the bookmark. The address alone
   is not enough: signing out returns to the app's front page, and a home-screen launch does too. */
const RETURN = "wally.returnTo";
function appPath(path) {
  if (!path) return null;
  try {
    const u = new URL(path, location.origin);
    if (u.origin !== location.origin || u.pathname === "/api" || u.pathname.startsWith("/api/")) return null;
    return u.pathname + u.search + u.hash;
  } catch (e) { return null; }
}
export function rememberPath(path) {
  const p = appPath(path || location.pathname + location.search + location.hash);
  try { if (p) sessionStorage.setItem(RETURN, p); } catch (e) { /* fine */ }
}
export function lastPath() {
  try { return appPath(sessionStorage.getItem(RETURN)); } catch (e) { return null; }
}

/* ---------- routing ---------- */
export function route(path) {
  const [p, query] = (path || location.pathname + location.search).split("?");
  const parts = p.replace(/^\/+|\/+$/g, "").split("/");
  const name = parts[0] === "" ? "dashboard" : parts[0];
  return { name: PAGES[name] ? name : "dashboard", rest: parts.slice(1), query: new URLSearchParams(query || "") };
}
export function navigate(path, opts) {
  opts = opts || {};
  if (opts.replace) history.replaceState(opts.state || null, "", path);
  else if (path !== location.pathname + location.search) history.pushState(opts.state || null, "", path);
  return show();
}
export async function show(first) {
  if (first) opened = true;
  rememberPath();
  if (!opened) return;  // A click on the frame before the data is here: the address changed, and the first show opens it
  const r = route();
  const token = ++pageToken;
  hideTip();
  const mod = await PAGES[r.name]();
  if (token !== pageToken) return;
  if (page && page.unmount) page.unmount();
  // Each page gets a fresh #main, so nothing a page attached to it outlives the page
  const old = $("main");
  const main = old.cloneNode(false);
  old.replaceWith(main);
  const same = pageName === r.name;
  pageName = r.name;
  page = mod;
  main.dataset.page = r.name;
  main.classList.toggle("w-still", first === true);
  document.title = (r.name === "dashboard" ? "" : navLabel(r.name) + " · ") + "Wally";
  mod.mount(main, r);
  renderSide();
  renderTabbar();
  saveFrame();
  // Move focus to the new page, unless a dialog, the add sheet or the command bar opened meanwhile
  const overlay = dialogOpen() || !$("add-modal").hidden || !$("cmd").hidden;
  if (!same) { window.scrollTo(0, 0); if (!overlay) main.focus({ preventScroll: true }); }
}
function navLabel(name) { const n = NAV.concat([SETTINGS]).find((x) => x[0] === name); return n ? n[3]() : name === "review" ? t("Month in review") : ""; }
/* Something changed (a save, an undo, the person switch): every visible figure is worked out again */
export function refresh(reason) {
  if (page && page.update) page.update(reason || {});
  renderSide();
  emit("change", reason || {});
}
export function currentPage() { return pageName; }

/* The sidebar and tab bar as they are now, for index.html to draw straight away next time. Names and
   labels only: no figure is kept on this device. */
const FRAME = "wally.frame";
function saveFrame() {
  const b = $("banner"), root = document.documentElement;
  try { localStorage.setItem(FRAME, JSON.stringify({ side: $("side").innerHTML, tabbar: $("tabbar").innerHTML, banner: b.hidden ? "" : b.innerHTML, lang: root.lang, dir: root.dir })); } catch (e) { /* drawn when ready instead */ }
}
export function forgetFrame() { try { localStorage.removeItem(FRAME); } catch (e) { /* fine */ } }

/* ---------- the person switch ---------- */
export function setScope(sc) {
  // Picked from the menu: the focus goes back to the menu's button, not to the page
  const from = [...document.querySelectorAll(".w-pswitch")].findIndex((w) => w.contains(document.activeElement));
  state.scope = sc;
  try { localStorage.setItem("wally.scope", sc); } catch (e) { /* fine */ }
  closeMenus();
  refresh({ scope: true });
  document.querySelectorAll(".w-pswitch").forEach((w) => { w.outerHTML = scopeSwitch({ household: w.hasAttribute("data-household") }); });
  if (from >= 0) {
    const back = () => { const b = document.querySelectorAll(".w-pswitch")[from]; if (b && !b.contains(document.activeElement)) b.querySelector(".w-pswitch-b").focus(); };
    back(); requestAnimationFrame(back);
  }
}
/* household: a page whose figures are the whole household's (Budget). Everyone is ticked and the people are
   there but disabled, with a line that says why; picking Everyone there changes nothing on the other pages */
function scopeButtons(household) {
  const all = '<button type="button" role="menuitemradio"' + (household ? "" : ' data-scope="all"') + ' aria-checked="' + (household || state.scope === "all") + '">' + av("all") + "<span>" + t("Everyone") + "</span><span>" + state.people.length + "</span></button>";
  return all + state.people.map((p) => {
    const k = String(p.id);
    return '<button type="button" role="menuitemradio"' + (household ? ' aria-checked="false" disabled' : ' data-scope="' + k + '" aria-checked="' + (state.scope === k) + '"') + ">" + av(k) + "<span>" + esc(p.name) + "</span><span>" + (k === state.me ? t("You") : "") + "</span></button>";
  }).join("") + (household ? '<p class="w-menunote" role="note">' + t("Budget is for the whole household.") + "</p>" : "");
}
const navLink = ([name, href, ic, label]) =>
  // Month in review opens from Summary, so Summary stays lit under it
  '<a href="' + href + '" data-link class="' + (pageName === name || (name === "dashboard" && pageName === "review") ? "on" : "") + '"' + (pageName === name ? ' aria-current="page"' : "") + ' aria-label="' + esc(label()) + '" data-hint="' + esc(label()) + '">' + icon(ic) + '<span class="w-lbl">' + label() + "</span></a>";

/* What the signed-in person can do from the foot of the sidebar */
function meActions() {
  const out = [];
  if (state.status && state.status.signin) out.push('<button type="button" role="menuitem" data-signout>' + icon("logout") + "<span>" + t("Sign out") + "</span></button>");
  else if (couple()) out.push('<button type="button" role="menuitem" data-switch>' + icon("users") + "<span>" + t("Switch person") + "</span></button>");
  return out.join("");
}

/* ---------- sidebar: places at the top, Settings and who is signed in at the foot ---------- */
export function renderSide() {
  const side = $("side");
  if (!side || !opened) return;
  const me = state.me, signin = state.status && state.status.signin;
  hideSideHint();
  const label = esc(railed() ? t("Expand sidebar") : t("Collapse sidebar"));
  // Your name at the foot: a click switches person straight away. Signing out keeps a menu,
  // so one stray click doesn't end the session (and, encrypted, drop this browser's copy).
  const meb = !me ? "" : signin
    ? '<button type="button" class="w-meb" data-menu="me" aria-haspopup="menu" aria-expanded="false" data-hint="' + esc(pname(me)) + '">' + av(me) + '<span class="w-lbl">' + esc(pname(me)) + "</span></button>" +
      '<div class="w-menu w-memenu" role="menu" hidden>' + meActions() + "</div>"
    : couple()
      ? '<button type="button" class="w-meb" data-switch aria-label="' + esc(t("Switch person") + ": " + pname(me)) + '" data-hint="' + esc(pname(me)) + '" data-hint-sub="' + esc(t("Switch person")) + '">' + av(me) + '<span class="w-lbl">' + esc(pname(me)) + "</span></button>"
      : '<a class="w-meb" href="/settings/people" data-link data-hint="' + esc(pname(me)) + '">' + av(me) + '<span class="w-lbl">' + esc(pname(me)) + "</span></a>";
  side.innerHTML =
    '<div class="w-sidehead"><a class="w-brand" href="/" data-link><span class="w-mark"></span><span class="w-brand-t">Wally</span></a>' +
    '<button type="button" class="w-sidetog" data-side-toggle data-hint-always aria-controls="side" aria-expanded="' + !railed() + '" aria-label="' + label + '" data-hint="' + label + '">' + icon("sidebar") + "</button></div>" +
    '<nav class="w-nav" aria-label="' + esc(t("Pages")) + '">' + NAV.map(navLink).join("") + "</nav>" +
    '<div class="w-sidefoot"><nav class="w-nav">' + navLink(SETTINGS) + "</nav>" + themeButton() +
    (meb ? '<div class="w-me">' + meb + "</div>" : "") + "</div>";
}

/* The theme, a click away: Auto, Light or Dark, as Settings › Appearance sets it. In the sidebar a row under Settings
   with a menu that opens upward (beside the rail when it is folded); on phones a switch in the person menu */
const THEMES = [["auto", "l-sun-moon", () => t("Auto")], ["light", "sun", () => t("Light")], ["dark", "moon", () => t("Dark")]];
const themeOf = () => THEMES.find((x) => x[0] === theme()) || THEMES[0];
function themeButton() {
  const [, ic, name] = themeOf();
  const items = THEMES.map(([k, i, n]) => '<button type="button" role="menuitemradio" data-theme-set="' + k + '" aria-checked="' + (k === themeOf()[0]) + '">' + icon(i) + "<span>" + esc(n()) + "</span></button>").join("");
  return '<div class="w-thw"><button type="button" class="w-thb" data-menu="theme" aria-haspopup="menu" aria-expanded="false" aria-label="' + esc(t("Appearance") + ": " + name()) + '" data-hint="' + esc(t("Appearance")) + '" data-hint-sub="' + esc(name()) + '">' +
    icon(ic) + '<span class="w-lbl">' + esc(t("Appearance")) + '</span><span class="w-lbl w-thv">' + esc(name()) + "</span></button>" +
    '<div class="w-menu w-memenu w-thmenu" role="menu" aria-label="' + esc(t("Appearance")) + '" hidden>' + items + "</div></div>";
}
function themeSwitch() {
  return '<div class="w-menuseg w-ponly" role="group" aria-label="' + esc(t("Appearance")) + '">' + THEMES.map(([k, i, n]) =>
    '<button type="button" role="menuitemradio" data-theme-set="' + k + '" aria-checked="' + (k === themeOf()[0]) + '">' + icon(i) + "<span>" + esc(n()) + "</span></button>").join("") + "</div>";
}
/* Picked anywhere (the sidebar, the person menu, Settings): every place that shows it follows. The person menu's
   switch is set in place, so a menu open on a phone stays open, its focus where it was */
export function pickTheme(mode) {
  setTheme(mode);
  document.querySelectorAll(".w-menuseg [data-theme-set]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.themeSet === mode)));
  refresh({ theme: true });
}

/* The sidebar folds to an icon rail on wide screens too, and this browser remembers it.
   (Tablets always have the rail; phones the tab bar.) The class is also set before first paint, in index.html. */
export function railed() { return document.documentElement.classList.contains("w-rail"); }
export function setRail(on) {
  closeMenus();
  hideSideHint();
  document.documentElement.classList.toggle("w-rail", on);
  try { localStorage.setItem("wally.side", on ? "rail" : ""); } catch (e) { /* fine */ }
  renderSide();
  const b = document.querySelector("[data-side-toggle]");
  if (b) b.focus();
}

/* On the rail, where labels are hidden, hovering or focusing a place names it in a small card
   beside the rail (a title="" tooltip comes late and looks foreign). The fold button always does. */
let hintFor = null;
function hintEl() {
  let el = document.getElementById("side-hint");
  if (!el) { el = document.createElement("div"); el.id = "side-hint"; el.className = "w-sidehint"; el.setAttribute("aria-hidden", "true"); document.body.appendChild(el); }
  return el;
}
const onRail = () => railed() || matchMedia("(min-width:768px) and (max-width:1023px)").matches;
function sideHint(target) {
  const n = target && target.closest && target.closest("#side [data-hint]");
  if (n === hintFor) return;
  hintFor = n;
  const el = hintEl();
  if (!n || (!onRail() && !n.hasAttribute("data-hint-always")) || document.querySelector("#side .w-menu:not([hidden])")) { el.classList.remove("on"); return; }
  el.innerHTML = "<b>" + esc(n.dataset.hint) + "</b>" + (n.dataset.hintSub ? "<span>" + esc(n.dataset.hintSub) + "</span>" : "");
  const r = n.getBoundingClientRect(), side = $("side").getBoundingClientRect(), rtl = document.dir === "rtl";
  el.style.top = Math.round(r.top + r.height / 2) + "px";
  el.style.left = rtl ? "" : Math.round(side.right + 8) + "px";
  el.style.right = rtl ? Math.round(innerWidth - side.left + 8) + "px" : "";
  el.classList.add("on");
}
export function hideSideHint() { hintFor = null; const el = document.getElementById("side-hint"); if (el) el.classList.remove("on"); }

/* ---------- phone tab bar: the four places, with Add in the middle, in thumb reach ---------- */
function renderTabbar() {
  const bar = $("tabbar");
  const tab = (name, href, ic, label) => '<a href="' + href + '" data-link class="' + (pageName === name ? "on" : "") + '"' + (pageName === name ? ' aria-current="page"' : "") + ">" + icon(ic) + "<span>" + label() + "</span></a>";
  const tabs = NAV.map((n) => tab(...n));
  bar.innerHTML = '<div class="w-tabpill">' + tabs.slice(0, 2).join("") +
    '<button type="button" class="w-tabadd" data-open-add aria-label="' + esc(t("Add")) + '">' + icon("plus") + "</button>" + tabs.slice(2).join("") + "</div>";
}

/* Person chips, for Month in review's story */
export function scopeChips() {
  if (!couple()) return "";
  return '<div class="w-pchips" role="group" aria-label="' + esc(t("Show money for")) + '">' + scopeButtons().replace(/role="menuitemradio"/g, "").replace(/aria-checked=/g, "aria-pressed=") + "</div>";
}
/* The person menu at the top right of a page: whose money is shown ("Everyone ▾"). On a phone,
   where the sidebar is gone, it also holds Switch person or Sign out. */
export function scopeSwitch(opts) {
  const household = !!(opts && opts.household);
  // On a phone the sidebar is gone: Settings lives here, as in iOS apps, with Switch person or Sign out
  const settings = '<a href="/settings" data-link role="menuitem" class="w-ponly">' + icon("settings") + "<span>" + t("Settings") + "</span></a>";
  const acts = meActions(), phoneActs = '<div class="w-menusep w-ponly" role="separator"></div>' + themeSwitch() + settings + (acts ? acts.replace(/role="menuitem"/g, 'role="menuitem" class="w-ponly"') : "");
  if (!couple()) {
    // Alone: nothing to switch, but phones still need Settings (and a way to sign out)
    const me = state.me || (state.people[0] ? String(state.people[0].id) : null);
    if (!me) return "";
    return '<div class="w-pswitch w-ponly"><button type="button" class="w-pswitch-b" data-menu="scope" aria-haspopup="menu" aria-expanded="false" aria-label="' + esc(pname(me)) + '">' +
      av(me) + icon("down") + '</button><div class="w-menu w-pswitch-m" role="menu" hidden>' + themeSwitch() + settings + (acts || "") + "</div></div>";
  }
  const sc = household ? "all" : state.scope, who = sc === "all" ? t("Everyone") : pname(sc);
  return '<div class="w-pswitch"' + (household ? " data-household" : "") + '><button type="button" class="w-pswitch-b" data-menu="scope" aria-haspopup="menu" aria-expanded="false" aria-label="' + esc(t("Showing") + ": " + who) + '">' +
    av(sc) + '<span class="w-pswho">' + esc(who) + "</span>" + icon("down") + '</button><div class="w-menu w-pswitch-m" role="menu" aria-label="' + esc(t("Show money for")) + '" hidden>' + scopeButtons(household) + phoneActs + "</div></div>";
}
/* The page's own actions: the person menu, then Add (phones add from the tab bar). opts.household: see scopeButtons */
export function headActions(extra, opts) {
  return '<div class="w-hact">' + (extra || "") + scopeSwitch(opts) +
    '<button type="button" class="w-btn primary w-hadd" data-open-add title="' + esc(t("Add")) + ' (N)">' + icon("plus") + "<span>" + t("Add") + "</span><kbd>N</kbd></button></div>";
}

/* ---------- menus: one open at a time, Escape and a click outside close it ---------- */
export function closeMenus(focusBack) {
  document.querySelectorAll(".w-menu:not([hidden])").forEach((m) => {
    m.hidden = true;
    const b = m.previousElementSibling;
    if (b) { b.setAttribute("aria-expanded", "false"); if (focusBack) b.focus(); }
  });
}
export function toggleMenu(b) {
  const m = b.nextElementSibling, was = !m.hidden;
  closeMenus();
  hideSideHint();
  if (was) return;
  m.hidden = false;
  // Beside the rail a foot menu is fixed (the sidebar scrolls and would clip it): it opens level with its button
  if (m.classList.contains("w-thmenu")) m.style.bottom = getComputedStyle(m).position === "fixed" ? Math.max(8, innerHeight - b.getBoundingClientRect().bottom) + "px" : "";
  b.setAttribute("aria-expanded", "true");
  (m.querySelector('[aria-checked="true"]') || m.querySelector("button,a")).focus();
}
function menuKeys(ev) {
  const m = ev.target.closest(".w-menu");
  if (!m) return false;
  const items = [...m.querySelectorAll("button,a")].filter((n) => n.offsetParent !== null && !n.disabled);
  const i = items.indexOf(document.activeElement);
  if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
    ev.preventDefault();
    const k = ev.key === "ArrowDown" ? 1 : -1;
    items[(i + k + items.length) % items.length].focus();
    return true;
  }
  if ((ev.key === "Home" || ev.key === "End") && items.length) {
    ev.preventDefault();
    items[ev.key === "Home" ? 0 : items.length - 1].focus();
    return true;
  }
  if (ev.key === "Tab") { closeMenus(); return false; }
  return false;
}

export function setTheme(mode) {
  if (mode === "light" || mode === "dark") document.documentElement.setAttribute("data-theme", mode);
  else document.documentElement.removeAttribute("data-theme");
  // The browser bar follows the chosen theme; Auto lets each tag's media query pick
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    const dark = mode === "dark" || (mode !== "light" && m.media.includes("dark"));
    m.content = dark ? "#0E0F12" : "#F4F5F8";
  });
  try { localStorage.setItem("wally.theme", mode); } catch (e) { /* fine */ }
}
export function theme() { try { return localStorage.getItem("wally.theme") || "auto"; } catch (e) { return "auto"; } }

/* ---------- wiring ---------- */
let handlers = {};
export function setHandlers(h) { handlers = Object.assign(handlers, h); }
export function typing(ev) {
  const n = ev.target;
  return n && (n.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName));
}
export function initShell() {
  document.addEventListener("click", (ev) => {
    const a = ev.target.closest("a[data-link]");
    if (a && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey && a.origin === location.origin) { ev.preventDefault(); navigate(a.pathname + a.search); return; }
    if (ev.target.closest("[data-open-add]")) { handlers.openAdd && handlers.openAdd(); return; }
    if (ev.target.closest("[data-open-cmd]")) { handlers.openCmd && handlers.openCmd(); return; }
    if (ev.target.closest("[data-side-toggle]")) { setRail(!railed()); return; }
    const mb = ev.target.closest("[data-menu]");
    if (mb) { toggleMenu(mb); return; }
    const inMenu = ev.target.closest(".w-menu");
    // The theme switch in the person menu (phones) is a switch, not a command: the menu stays open to compare
    const seg = ev.target.closest(".w-menuseg [data-theme-set]");
    if (seg) { pickTheme(seg.dataset.themeSet); return; }
    if (!inMenu || ev.target.closest("a,button")) closeMenus();
    const sc = ev.target.closest("[data-scope]");
    if (sc) { setScope(sc.dataset.scope); return; }
    const th = ev.target.closest("[data-theme-set]");
    if (th) { pickTheme(th.dataset.themeSet); return; }
    if (ev.target.closest("[data-signout]")) { handlers.signOut && handlers.signOut(); return; }
    if (ev.target.closest("[data-switch]")) { handlers.switchPerson && handlers.switchPerson(); return; }
  });
  const side = $("side");
  side.addEventListener("mouseover", (ev) => sideHint(ev.target));
  side.addEventListener("mouseleave", hideSideHint);
  side.addEventListener("focusin", (ev) => { if (ev.target.matches(":focus-visible")) sideHint(ev.target); });
  side.addEventListener("focusout", hideSideHint);
  side.addEventListener("scroll", hideSideHint, { passive: true });
  side.addEventListener("pointerdown", hideSideHint);
  window.addEventListener("popstate", () => show());
  document.addEventListener("keydown", (ev) => {
    if (ev.defaultPrevented) return;
    if (ev.key === "Escape" && document.querySelector(".w-menu:not([hidden])")) { ev.preventDefault(); closeMenus(true); return; }
    if (menuKeys(ev)) return;
    const overlay = dialogOpen() || !$("add-modal").hidden || !$("cmd").hidden;
    if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "k") { ev.preventDefault(); if (!overlay || !$("cmd").hidden) handlers.openCmd && handlers.openCmd(); return; }
    if (overlay || typing(ev) || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const k = ev.key;
    if (k === "n" || k === "N") { ev.preventDefault(); handlers.openAdd && handlers.openAdd(); }
    else if (k === "/") { ev.preventDefault(); if (pageName !== "transactions") navigate("/transactions?focus=search"); else emit("focus-search"); }
    else if (k === "?") { ev.preventDefault(); handlers.openCmd && handlers.openCmd({ keys: true }); }
    else if (page && page.key) page.key(ev);
  });
}
export { MOD };
export async function signOut() {
  // Come back to this page after whoever is next signs in
  rememberPath();
  forgetFrame();
  // An encrypted household's key and copy leave this browser with you
  try { if (localStorage.getItem("wally.vault") === "1") await (await import("./vault/session.js")).forget(); } catch (e) { /* signing out anyway */ }
  try { await POST("/logout"); } catch (e) { /* signed out anyway */ }
  location.href = "/";
}
export { savePrefs };
