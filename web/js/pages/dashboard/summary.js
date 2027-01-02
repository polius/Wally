/* Summary: how this month is going, where it's heading, then the details.
   Two columns on wide screens that fill independently: the month on the left (Spending,
   Categories, Recent, Coming up), the context on the right (the recap when one is ready, Worth noticing,
   The household, Cashflow, Kept each month, Kept this year). On a phone the same cards stack in reading order (see
   dashboard.css). Spending is every expense, bills (what a recurring rule made) included.
   Clicks are handled in dashboard.js from data-* attributes. */
import {
  state, t, tn, esc, TODAY, START, ds, dim, ym, ymAdd, span, addD, f, fk, pct, num, F, dlab, monthName, monthIn, monthYear,
  totals, amt, tile, cat, pname, couple, icon, relDay, av, T, UNTAGGED, cc, bigMoney, fWhole } from "../../core.js";
import { chart, enlarge, niceMax, el, txt, hover, row, showTip, hideTip, empty } from "../../ui.js";
import { occurrences, ruleAmt, isIncome, ruleHist, nextOf } from "../../sched.js";
import { view, prevOf } from "./range.js";
import { largestOverrun } from "../../budget.js";
import { cashflow, cashflowTitle, drawCashflow } from "./cashflow.js";
import { heroMonthly, heroCats, monthsOf, monLabel, paceData, paceLabel, eDayItems, eByCat, BY_CAT, BY_TAG, anyTags } from "./hero.js";

const $ = (id) => document.getElementById(id);

/* ---------- small helpers ---------- */
/* The big amount, cents smaller, counting to its new value when the period changes */
const still = matchMedia("(prefers-reduced-motion: reduce)");
function countTo(node, to) {
  const from = typeof node._v === "number" ? node._v : null;
  node._v = to;
  if (from === null || Math.round(from * 100) === Math.round(to * 100) || still.matches) { node.innerHTML = bigMoney(to); return; }
  const t0 = performance.now();
  const step = (now) => {
    if (node._v !== to) return;
    const k = Math.min(1, (now - t0) / 400), e = 1 - Math.pow(1 - k, 3);
    node.innerHTML = bigMoney(from + (to - from) * e);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
/* "↓ 45 € less than October at this point": the arrow and amount green when it is good news, red when it isn't */
function changeLine(diff, goodWhenUp, what) {
  if (Math.abs(diff) < 0.005) return '<span class="s-ch">' + esc(t("The same as {what}", { what })) + "</span>";
  const up = diff > 0, good = up === goodWhenUp;
  return '<span class="s-ch"><b class="' + (good ? "dn-good" : "up-bad") + '">' + (up ? "↑ " : "↓ ") + esc(f(Math.abs(diff))) + "</b> " +
    esc(up ? t("more than {what}", { what }) : t("less than {what}", { what })) + "</span>";
}
/* What the period is compared with, as it reads at the end of a sentence */
function againstWhat(r, p) {
  if (r.month) return r.current ? t("{month} at this point", { month: monthIn(+p.start.slice(5, 7)) }) : monthIn(+p.start.slice(5, 7));
  return p.label;
}
/* A card: a title, something on its right, and its body */
const sec = (id, title, right) => '<section class="s-sec" data-w="' + id + '"><div class="s-sh"><h4>' + title + "</h4>" + (right || "") + '</div><div class="s-body" id="s-' + id + '"></div></section>';
const expand = (act) => '<button type="button" class="s-expand" data-act="' + act + '" aria-label="' + esc(t("Enlarge")) + '" title="' + esc(t("Enlarge")) + '">' + icon("maximize") + "</button>";
const seeAll = (href) => '<a class="w-link s-all" href="' + href + '" data-link>' + t("See all") + "</a>";
/* attrs null: a row with nowhere to go */
const rowHtml = (attrs, lead, name, sub, amount, cls, under) => (attrs === null ? '<div class="s-row">' : '<button type="button" class="s-row" ' + attrs + ">") + lead + '<span class="s-nm"><span>' + esc(name) + "</span>" +
  (sub ? "<small>" + esc(sub) + "</small>" : "") + '</span><span class="s-am amt' + (cls ? " " + cls : "") + '">' + esc(amount) + (under || "") + "</span>" + (attrs === null ? "</div>" : "</button>");
/* Biggest first, with what has no tags after every tag */
const largest = (o) => (a, b) => (a === UNTAGGED) - (b === UNTAGGED) || o[b] - o[a];
/* The period in a card's corner: "this month", "October", "2026" */
function periodWord(r) { return r.month ? (r.current ? t("this month") : monthName(+r.start.slice(5, 7))) : r.title; }

/* ---------- markup ---------- */
export function summaryHtml() {
  return '<div class="s-grid">' +
    '<div class="s-col s-left">' +
      '<section class="s-sec s-hero" data-w="hero" aria-labelledby="s-eye"><div class="s-body">' +
        '<div class="s-heroh"><div><div class="s-eye" id="s-eye"></div><div class="s-big amt" id="s-big"></div></div>' +
          '<div class="w-seg sm s-view" id="s-view" role="group" aria-label="' + esc(t("Chart")) + '" hidden></div></div>' +
        '<div class="s-lines" id="s-lines"></div>' +
        '<div class="cv s-chart" id="c-hero"></div><div id="s-heroempty" hidden></div>' +
      "</div></section>" +
      sec("cats", t("Categories")) +
      sec("tags", t("Tags")) +
      sec("recent", t("Recent"), seeAll("/transactions")) +
      sec("upcoming", t("Coming up"), seeAll("/recurring")) +
    "</div>" +
    '<div class="s-col s-right">' +
      '<div class="s-recapw" id="s-recapw"></div>' +
      sec("notice", t("Worth noticing")) +
      sec("people", t("The household"), '<span class="s-note" id="s-peoplenote"></span>') +
      sec("cashflow", t("Cashflow"), expand("cashflow-big")) +
      sec("kept", t("Kept each month"), '<span class="s-shr"><span class="s-note" id="s-avg"></span>' + expand("kept-big") + "</span>") +
      sec("year", t("Kept this year"), expand("year-big")) +
    "</div></div>";
}

export function renderSummary(r) {
  renderHero(r);
  renderSplit(r, "cats", BY_CAT);
  renderSplit(r, "tags", BY_TAG);
  renderUpcoming();
  renderRecent(r);
  renderRecap(r);
  renderNotice(r);
  renderCashflow(r);
  renderPeople(r);
  renderKept(r);
  renderYear(r);
}
const show = (id, on) => { const n = document.querySelector('.s-sec[data-w="' + id + '"]'); if (n) n.hidden = !on; };

/* ---------- Spending: the number, against last month ---------- */
function renderHero(r) {
  const tt = totals(r.start, r.end), p = prevOf(r), d = paceData(r), ci = d.cur.length - 1, tagged = anyTags();
  if (view.hv === "tags" && !tagged) view.hv = "pace";
  $("s-eye").textContent = t("Spending");
  countTo($("s-big"), d.cur[ci] || 0);
  const none = !tt.n;
  $("s-heroempty").hidden = !none;
  $("c-hero").hidden = none;
  const viewSeg = $("s-view");
  viewSeg.hidden = r.daily || none;
  if (!r.daily) {
    const pill = (v, l) => '<button type="button" data-hv="' + v + '" aria-pressed="' + (view.hv === v) + '">' + l + "</button>";
    const scrolled = viewSeg.scrollLeft; // picking a pill that was scrolled to keeps it in view
    viewSeg.innerHTML = pill("pace", t("Spending")) + pill("ivs", t("Income vs spending")) + pill("cats", t("By category")) + (tagged ? pill("tags", t("By tag")) : "");
    viewSeg.scrollLeft = scrolled;
  }
  if (none) {
    $("s-lines").innerHTML = "";
    $("s-heroempty").innerHTML = empty("overview", esc(r.current ? t("Nothing in {range} yet", { range: r.noun }) : t("Nothing recorded in {range}", { range: r.noun })),
      t("Add the first expense, or import a CSV from your bank."),
      '<div class="d-emptyb"><a class="w-btn ghost" href="/settings/import" data-link>' + t("Import") + '</a><button type="button" class="w-btn primary" data-open-add>' + t("Add expense") + "</button></div>");
    return;
  }
  $("s-lines").innerHTML = d.cmp ? changeLine(d.cur[ci] - d.cmp[ci], false, againstWhat(r, p)) : "";

  if (!r.daily && view.hv !== "pace") {
    const months = monthsOf(r);
    if (view.hv === "cats" || view.hv === "tags") {
      const by = view.hv === "tags" ? BY_TAG : BY_CAT, tot = by.sum(r.start, r.end), keys = Object.keys(tot).sort(largest(tot));
      months.forEach((x) => { x.cats = by.sum(x.a, x.b); });
      chart("c-hero", (w) => (w < 560 ? 200 : 260), (svg, w, h) => heroCats(svg, w, h, months, keys, by),
        () => by.chartLabel(r.noun) + ": " + keys.slice(0, 5).map((k) => by.name(k) + " " + f(tot[k])).join(", "));
    } else {
      chart("c-hero", (w) => (w < 560 ? 200 : 260), (svg, w, h) => heroMonthly(svg, w, h, months),
        () => t("Income and spending by month in {range}", { range: r.noun }) + ": " + months.map((x) => monthYear(x.y, x.m) + " " + f(x.inc) + " / " + f(x.exp)).join(", "));
    }
    return;
  }
  const xlab = paceLabel(r, d.len);
  const label = () => t("Spending: {amount} by {date}", { amount: f(d.cur[ci]), date: dlab(r.end) }) + (d.cmp ? ". " + t("{name}: {amount}", { name: d.cmpName, amount: f(d.cmp[d.cmp.length - 1]) }) : "");
  chart("c-hero", (w) => (w < 480 ? 120 : Math.min(200, Math.round((w * 150) / 560))), (svg, w, h) => pace(svg, w, h, { r, d, xlab }), label);
}

/* A day under the running totals: its date and what was spent, then the biggest few and the rest as one line, so they add up */
const DAY_ROWS = 4;
function dayList(day, total, items) {
  const rest = items.slice(DAY_ROWS);
  return '<div class="w-tipday">' + row(esc(day), f(total)) + items.slice(0, DAY_ROWS).map((x) => row(esc(x.n), f(x.v), cc(x.c))).join("") +
    (rest.length ? row(esc(tn(rest.length, "And {n} more", "And {n} more")), f(rest.reduce((s, x) => s + x.v, 0))) : "") + "</div>";
}

/* This period as a line from the first day to today, the one before it dashed across the whole
   period with its total at the end, and no axes but the first and last days */
function pace(svg, w, h, o) {
  const { r, d } = o, len = d.len, ci = d.cur.length - 1;
  const m = { l: 6, r: 6, t: 22, b: 22 };
  const all = d.cur.concat(d.cmp || []);
  const ymax = Math.max(...all, 1) * 1.04;
  const X = (i) => m.l + (len > 1 ? i / (len - 1) : 0.5) * (w - m.l - m.r), Y = (v) => h - m.b - (v / ymax) * (h - m.t - m.b);
  const defs = el("defs", {}, svg), g = el("linearGradient", { id: "s-hgrad", x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  el("stop", { offset: 0, "stop-color": "var(--w-accent)", "stop-opacity": 0.2 }, g);
  el("stop", { offset: 1, "stop-color": "var(--w-accent)", "stop-opacity": 0.02 }, g);
  el("line", { x1: m.l, x2: w - m.r, y1: h - m.b, y2: h - m.b, class: "base" }, svg);
  const path = (arr) => arr.map((v, j) => (j ? "L" : "M") + X(j).toFixed(1) + " " + Y(v).toFixed(1)).join("");
  const line = path(d.cur);
  if (d.cmp) el("path", { d: path(d.cmp), fill: "none", stroke: "var(--w-ink3)", "stroke-width": 1.6, "stroke-dasharray": "4 4", "stroke-linejoin": "round" }, svg);
  if (ci > 0) {
    el("path", { d: line + "L" + X(ci) + " " + Y(0) + "L" + X(0) + " " + Y(0) + "Z", fill: "url(#s-hgrad)" }, svg);
    el("path", { d: line, fill: "none", stroke: "var(--w-accent)", "stroke-width": 2.5, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
  }
  el("circle", { cx: X(ci), cy: Y(d.cur[ci]), r: 4.5, fill: "var(--w-accent)", stroke: "var(--s-card)", "stroke-width": 2 }, svg);
  // The x axis: the first day and the last one
  txt(svg, X(0) - 4, h - 4, o.xlab(0, true), "ax", "start");
  txt(svg, X(len - 1) + 4, h - 4, o.xlab(len - 1, true), "ax", "end");
  // The comparison's total, at the end of its line
  if (d.cmp) {
    const v = d.cmp[d.cmp.length - 1], y = Math.max(12, Y(v) - 10);
    txt(svg, X(len - 1), y, t("{name} {amount}", { name: d.cmpName, amount: f(v) }), "lb2", "end");
  }
  // Crosshair and tooltip; a mouse click on a day opens its transactions
  const cross = el("line", { y1: m.t, y2: h - m.b, stroke: "var(--w-ink3)", "stroke-width": 1, opacity: 0 }, svg);
  const d1 = el("circle", { r: 4.5, fill: "var(--s-card)", stroke: "var(--w-accent)", "stroke-width": 2.5, opacity: 0 }, svg);
  const d2 = el("circle", { r: 4, fill: "var(--s-card)", stroke: "var(--w-ink3)", "stroke-width": 2, opacity: 0 }, svg);
  const hit = el("rect", { x: m.l, y: 0, width: w - m.l - m.r, height: h, fill: "transparent" }, svg);
  const at = (ev) => { const b = svg.getBoundingClientRect(); return Math.max(0, Math.min(len - 1, Math.round(((ev.clientX - b.left - m.l) / (w - m.l - m.r)) * (len - 1)))); };
  const dayItems = eDayItems(r.start, d.cur.length);
  let mouse = true;
  const move = (ev) => {
    const i = at(ev);
    mouse = ev.pointerType === "mouse";
    const cv = i <= ci ? d.cur[i] : null, cmpv = d.cmp ? d.cmp[i] : null;
    cross.setAttribute("x1", X(i)); cross.setAttribute("x2", X(i)); cross.setAttribute("opacity", 1);
    if (cv != null) { d1.setAttribute("cx", X(i)); d1.setAttribute("cy", Y(cv)); d1.setAttribute("opacity", 1); } else d1.setAttribute("opacity", 0);
    if (cmpv != null) { d2.setAttribute("cx", X(i)); d2.setAttribute("cy", Y(cmpv)); d2.setAttribute("opacity", 1); } else d2.setAttribute("opacity", 0);
    let html = "<b>" + esc(o.xlab(i, true, true)) + "</b>";
    if (cv != null) html += row(esc(d.curName), f(cv), "var(--w-accent)");
    if (cmpv != null) html += row(esc(d.cmpName), f(cmpv), "var(--w-ink3)");
    const spent = i <= ci ? d.cur[i] - (i ? d.cur[i - 1] : 0) : 0;
    if (i <= ci) html += dayList(dlab(addD(r.start, i)), spent, dayItems[i]) + (mouse && spent > 0 ? '<small class="w-tiphint">' + t("Click to see its transactions") + "</small>" : "");
    hit.style.cursor = mouse && spent > 0 ? "pointer" : "";
    showTip(html, ev);
  };
  hit.addEventListener("click", (ev) => {
    const i = at(ev);
    if (mouse && i <= ci && d.cur[i] - (i ? d.cur[i - 1] : 0) > 0) { hideTip(); hit.dispatchEvent(new CustomEvent("s-day", { bubbles: true, detail: addD(r.start, i) })); }
  });
  const clear = () => { cross.setAttribute("opacity", 0); d1.setAttribute("opacity", 0); d2.setAttribute("opacity", 0); hideTip(); };
  let later = 0;
  hit.addEventListener("pointermove", (ev) => { clearTimeout(later); move(ev); });
  hit.addEventListener("pointerdown", (ev) => { clearTimeout(later); move(ev); });
  hit.addEventListener("pointerleave", (ev) => { clearTimeout(later); if (ev.pointerType === "mouse") clear(); else later = setTimeout(clear, 3000); });
}

/* ---------- Categories and Tags: all spending, bills included, each against the period before by the same date ---------- */
const listOpen = { cats: false, tags: false };
export function toggleList(id) { listOpen[id] = !listOpen[id]; }
function renderSplit(r, id, by) {
  const p = prevOf(r), cur = by.sum(r.start, r.end), prev = p.ok ? by.sum(p.start, p.end) : null;
  const spent = Object.keys(cur).filter((k) => cur[k] > 0).sort(largest(cur));
  // Early in a month a short list: what was spent, then what had been spent by now last time
  const quiet = prev ? Object.keys(prev).filter((k) => prev[k] > 0 && !(cur[k] > 0)).sort(largest(prev)) : [];
  const keys = spent.length ? spent.concat(spent.length < 3 ? quiet.slice(0, 3 - spent.length) : []).sort((a, b) => (a === UNTAGGED) - (b === UNTAGGED)) : [];
  // Nothing to show, or only what has no tags
  const any = keys.some((k) => k !== UNTAGGED);
  show(id, any);
  if (!any) return;
  const top = 6, shown = listOpen[id] ? keys : keys.slice(0, top);
  const pm = p.ok && r.month ? monthName(+p.start.slice(5, 7)) : p.ok && r.mode === "year" ? p.start.slice(0, 4) : "";
  // Beyond a month (a year, all time, a range), each category's share of the spending first: "18 % of spending · 2025: 1,234 €"
  const tot = spent.reduce((s, k) => s + cur[k], 0), share = !r.month && id === "cats" && tot > 0;
  const note = (k) => [share && cur[k] > 0 ? t("{pct} of spending", { pct: cur[k] / tot < 0.005 ? "<" + pct(0.01) : pct(cur[k] / tot) }) : "", prevNote(k)].filter(Boolean).join(" · ");
  const prevNote = (k) => !prev ? "" : r.month && r.current ? t("{month} by now: {amount}", { month: pm, amount: f(prev[k] || 0) })
    : pm ? t("{period}: {amount}", { period: pm, amount: f(prev[k] || 0) }) : t("Before: {amount}", { amount: f(prev[k] || 0) });
  // How much it moved against the same period before, as Recurring shows a price change: up in red, down in green.
  // Nothing when there was nothing before, or when it rounds to 0 %.
  const change = (k) => {
    const a = cur[k] || 0, b = prev ? prev[k] || 0 : 0;
    if (!b || !a) return "";
    const x = (a - b) / b;
    if (Math.abs(x) < 0.005) return "";
    const up = x > 0, label = (up ? t("went up") : t("went down")) + " " + pct(Math.abs(x));
    return '<small class="s-chg ' + (up ? "up-bad" : "dn-good") + '" aria-label="' + esc(label) + '">' + (up ? "↑ " : "↓ ") + esc(pct(Math.abs(x))) + "</small>";
  };
  // One bar with every group's share of the spending, in its own color, biggest first
  const bar = tot > 0 ? '<div class="s-stack" role="img" aria-label="' + esc(spent.slice(0, 5).map((k) => by.name(k) + " " + pct(cur[k] / tot)).join(", ")) + '">' +
    spent.map((k) => '<i style="flex:' + cur[k].toFixed(2) + ";background:" + by.color(k) + '" data-k="' + esc(k) + '"></i>').join("") + "</div>" : "";
  $("s-" + id).innerHTML = bar + shown.map((k) => rowHtml(by.go(k), by.tile(k), by.name(k), note(k), f(cur[k] || 0), "", change(k))).join("") +
    (keys.length > top ? '<button type="button" class="s-more w-link" data-act="' + id + '-all" aria-expanded="' + listOpen[id] + '">' + (listOpen[id] ? t("Show less") : t("Show all")) + "</button>" : "");
  $("s-" + id).querySelectorAll(".s-stack i").forEach((n) => hover(n, () => row(esc(by.name(n.dataset.k)), f(cur[n.dataset.k]) + " · " + pct(cur[n.dataset.k] / tot), by.color(n.dataset.k))));
}

/* ---------- Coming up: the next three, however far away ---------- */
function renderUpcoming() {
  const occ = occurrences(addD(TODAY, 1), addD(TODAY, 62)).filter((x) => ruleAmt(x.r) > 0).slice(0, 3);
  const box = $("s-upcoming");
  if (!occ.length) {
    box.innerHTML = state.rules.length ? '<p class="s-none">' + t("Nothing scheduled in the next two months.") + "</p>"
      : '<div class="s-none">' + t("Rent, salaries and subscriptions can repeat on their own.") + ' <button type="button" class="w-link" data-new-rule>' + t("Add a repeating expense") + "</button></div>";
    return;
  }
  box.innerHTML = occ.map((x) => {
    const v = ruleAmt(x.r), inc = isIncome(x.r);
    return rowHtml('data-go-rule="' + esc(x.r.id) + '"', tile(x.r.c), x.r.n || x.r.c, relDay(x.d) + " · " + pname(x.r.p), (inc ? "+" : "") + f(v), inc ? "pos" : "");
  }).join("");
}

/* ---------- Recent: the last four in the period ---------- */
function renderRecent(r) {
  const list = [];
  for (const x of state.tx) { if (x.d > r.end) continue; if (x.d < r.start) break; if (amt(x) > 0) list.push(x); if (list.length >= 4) break; }
  show("recent", list.length > 0);
  $("s-recent").innerHTML = list.map((x) => {
    const inc = x.type === "income", v = amt(x);
    const sub = [relDay(x.d), couple() ? pname(x.p) : x.c].concat(x.tags.slice(0, 2)).join(" · ");
    return rowHtml('data-go-id="' + esc(x.id) + '"', tile(x.c), x.n || x.c, sub, (inc ? "+" : "") + f(v), inc ? "pos" : "");
  }).join("");
}

/* ---------- the month's recap: only once there is one to read ---------- */
function renderRecap(r) {
  const w = $("s-recapw");
  // A year (so far, while it runs) and all time open their own review; a custom range has none
  if (r.mode === "year" || r.mode === "all") {
    const tt = totals(r.start, r.end), y = r.start.slice(0, 4), all = r.mode === "all";
    if (!tt.n) { w.innerHTML = ""; return; }
    const title = all ? t("Your all-time recap") : r.current ? t("Your {year} so far", { year: y }) : t("Your {year} recap", { year: y });
    const sub = tt.net >= 0 ? (r.current ? t("You've kept {amount} so far. A few things worth knowing.", { amount: f(tt.net) }) : t("You kept {amount}. A few things worth knowing.", { amount: f(tt.net) }))
      : r.current ? t("You've overspent {amount} so far. A few things worth knowing.", { amount: f(-tt.net) }) : t("You overspent {amount}. A few things worth knowing.", { amount: f(-tt.net) });
    w.innerHTML = '<a class="s-recap" href="/review?' + (all ? "all" : "y=" + y) + '" data-link><span class="s-recapi">' + icon("history") + "</span><span><b>" + esc(title) + "</b><small>" + esc(sub) + "</small></span>" + icon("right", "s-chev") + "</a>";
    return;
  }
  if (!r.month || r.start < START.slice(0, 8) + "01") { w.innerHTML = ""; return; }
  const [y, m] = ym(r.start), end = ds(y, m, dim(y, m));
  const tt = end < TODAY ? totals(r.start, end) : null;
  if (!tt || !tt.n) { w.innerHTML = ""; return; }
  w.innerHTML = '<a class="s-recap" href="/review?m=' + r.start.slice(0, 7) + '" data-link><span class="s-recapi">' + icon("history") + "</span><span><b>" +
    esc(t("Your {month} recap", { month: monthIn(m) })) + "</b><small>" +
    esc(tt.net >= 0 ? t("You kept {amount}. A few things worth knowing.", { amount: f(tt.net) }) : t("You overspent {amount}. A few things worth knowing.", { amount: f(-tt.net) })) +
    "</small></span>" + icon("right", "s-chev") + "</a>";
}

/* ---------- Worth noticing: one to three lines, only when something is true ----------
   A bill whose next charge costs more or less than the last one, a price that changed in the last month,
   a yearly bill due within six weeks, a category well above what it usually is by now. */
function notices(r) {
  const out = [], seen = new Set(), soon = addD(TODAY, 42), month = addD(TODAY, -31);
  if (r.current) {
    state.rules.filter((x) => !x.paused && !x.varies && x.type !== "income" && ruleAmt(x) > 0).forEach((x) => {
      const key = x.n.trim().toLowerCase();
      if (seen.has(key)) return;
      const next = nextOf(x), h = ruleHist(x), last = h[h.length - 1];
      if (next && next <= soon && last && Math.abs(last.a - x.a) > 0.005) {
        seen.add(key);
        const up = x.a > last.a, by = Math.abs(x.a - last.a);
        out.push({ rid: x.id, ico: "trend", cls: up ? "bad" : "good", w: 3, title: up ? t("{name} goes up {amount}", { name: x.n, amount: f(by) }) : t("{name} goes down {amount}", { name: x.n, amount: f(by) }),
          sub: t("From {from} to {to} on {date}.", { from: f(last.a), to: f(x.a), date: dlab(next) }) });
        return;
      }
      for (let i = h.length - 1; i > 0; i--) {
        if (h[i].d < month) break;
        if (Math.abs(h[i].a - h[i - 1].a) > 0.005) {
          seen.add(key);
          const up = h[i].a > h[i - 1].a;
          out.push({ rid: x.id, ico: "trend", cls: up ? "bad" : "good", w: 2, title: up ? t("{name} went up {amount}", { name: x.n, amount: f(Math.abs(h[i].a - h[i - 1].a)) }) : t("{name} went down {amount}", { name: x.n, amount: f(Math.abs(h[i].a - h[i - 1].a)) }),
            sub: t("From {from} to {to} on {date}.", { from: f(h[i - 1].a), to: f(h[i].a), date: dlab(h[i].d) }) });
          return;
        }
      }
      if (x.freq === "yearly" && next && next <= soon) {
        seen.add(key);
        out.push({ rid: x.id, ico: "cal", cls: "", w: 1, title: t("{name} is due on {date}", { name: x.n, date: dlab(next) }), sub: t("A yearly bill: {amount}.", { amount: f(ruleAmt(x)) }) });
      }
    });
  }
  // A category well above usual: after the first week, against the last three months by the same day
  // A limit gone over, the largest overrun only: it outranks everything else here, and opens Budget
  if (r.month && r.current) {
    const fg = largestOverrun();
    if (fg) {
      const daysLeft = fg.days - 1;
      out.push({ cat: fg.b.category, budget: true, w: 4, title: t("{category} is {amount} over its limit", { category: cat(fg.b.category).n, amount: f(-fg.left) }),
        sub: (fg.due > 0.004 ? t("{spent} of {limit}, with {due} in bills still due.", { spent: f(fg.spent), limit: f(fg.limit), due: f(fg.due) }) : t("{spent} of {limit}.", { spent: f(fg.spent), limit: f(fg.limit) })) +
          (daysLeft > 0 ? " " + tn(daysLeft, "{n} day to go.", "{n} days to go.") : "") });
    }
  }
  if (r.month && r.current && +TODAY.slice(8) >= 8) {
    const [y, m] = ym(r.start), day = +TODAY.slice(8), cur = eByCat(r.start, r.end, undefined, false), usual = {};
    [1, 2, 3].forEach((k) => { const q = ymAdd(y, m, -k), a = ds(q[0], q[1], 1); if (a < START) return; const b = ds(q[0], q[1], Math.min(day, dim(q[0], q[1]))), o = eByCat(a, b, undefined, false); Object.keys(o).forEach((c) => { usual[c] = (usual[c] || 0) + o[c] / 3; }); });
    Object.keys(cur).forEach((c) => {
      const u = usual[c] || 0;
      if (u > 0 && cur[c] >= u * 1.5 && cur[c] - u >= 40) out.push({ cat: c, w: 2, title: t("{category} is well above usual", { category: c }), sub: t("{amount} so far; usually about {usual} by now.", { amount: f(cur[c]), usual: f(u) }) });
    });
  }
  return out.sort((a, b) => b.w - a.w).slice(0, 3);
}
function renderNotice(r) {
  const list = notices(r);
  show("notice", list.length > 0);
  // Every line opens what it is about: a category its transactions this month, a bill its rule in Recurring
  $("s-notice").innerHTML = list.map((x) => '<button type="button" class="s-notice" ' + (x.budget ? 'data-go-budget="' + esc(x.cat) + '">' + tile(x.cat) : x.cat ? BY_CAT.go(x.cat) + ">" + tile(x.cat) : 'data-go-rule="' + esc(x.rid) + '"><span class="w-ico s-nico ' + x.cls + '">' + icon(x.ico) + "</span>") +
    '<span class="s-nm"><span>' + esc(x.title) + "</span><small>" + esc(x.sub) + "</small></span></button>").join("");
}

/* ---------- Cashflow: where the money came from and where it went (see cashflow.js) ---------- */
function renderCashflow(r) {
  const d = cashflow(r);
  show("cashflow", d.total > 0);
  if (!d.total) return;
  document.querySelector('.s-sec[data-w="cashflow"] h4').innerHTML = cashflowTitle(r);
  $("s-cashflow").innerHTML = '<div class="cv s-cfc" id="c-cashflow"></div>';
  drawCashflow("c-cashflow", d, r);
}

/* ---------- The household: what each person spent, their own plus their share of shared costs ---------- */
function renderPeople(r) {
  show("people", couple());
  if (!couple()) return;
  $("s-peoplenote").textContent = periodWord(r);
  const rows = state.people.map((pp) => {
    const k = String(pp.id);
    let own = 0, share = 0;
    for (const x of state.tx) {
      if (x.d < r.start || x.d > r.end || x.type !== "expense") continue;
      if (x.p === k) own += x.a; else if (x.p === null) share += amt(x, k);
    }
    const parts = [];
    if (own >= 0.005) parts.push(t("{amount} own", { amount: f(own) }));
    if (share >= 0.005) parts.push(t("{amount} share of shared costs", { amount: f(share) }));
    return '<button type="button" class="s-person" data-go-person="' + esc(k) + '">' + av(k, "lg") + '<span class="s-nm"><span>' + esc(pp.name) + "</span><small>" +
      esc(parts.length ? parts.join(" · ") : r.current ? t("Nothing yet this month") : t("Nothing in this period")) + '</small></span><span class="s-am amt">' + esc(f(own + share)) + "</span></button>";
  });
  // Who paid the shared costs, when one person paid them all
  const shared = state.tx.filter((x) => x.d >= r.start && x.d <= r.end && x.type === "expense" && x.p === null);
  let foot = "";
  if (shared.length) {
    const payers = new Set(shared.map((x) => x.by));
    if (payers.size === 1 && [...payers][0] !== null) {
      const who = pname([...payers][0]);
      foot = shared.length === 1
        ? (state.people.length === 2 ? t("{name} paid {item} for both.", { name: who, item: shared[0].n || shared[0].c }) : t("{name} paid {item} for everyone.", { name: who, item: shared[0].n || shared[0].c }))
        : tn(shared.length, "{name} paid the shared cost.", "{name} paid all {n} shared costs.", { name: who });
    }
  }
  $("s-people").innerHTML = rows.join("") + (foot ? '<p class="s-foot">' + esc(foot) + "</p>" : "");
}

/* Calls on(true) while a chart's month is pointed at, focused or tapped, as long as its tooltip shows */
function whileOver(node, on) {
  node.addEventListener("mouseenter", () => on(true));
  node.addEventListener("mouseleave", () => on(false));
  node.addEventListener("focus", () => on(true));
  node.addEventListener("blur", () => on(false));
  node.addEventListener("touchstart", () => { on(true); setTimeout(() => on(false), 2500); }, { passive: true });
}

/* ---------- Kept each month: the number and twelve bars ---------- */
function keptData(r) {
  const tt = totals(r.start, r.end);
  const [ey, em] = ym(r.end), [sy, sm] = ym(r.start), months = [];
  const n = Math.max(12, (ey - sy) * 12 + em - sm + 1);
  for (let i = n - 1; i >= 0; i--) {
    const [y, mo] = ymAdd(ey, em, -i), a = ds(y, mo, 1);
    if (a < START.slice(0, 8) + "01") continue;
    const end = ds(y, mo, dim(y, mo)), x = totals(a, end < TODAY ? end : TODAY);
    months.push({ y, m: mo, a, net: x.net, inc: x.inc, exp: x.exp, partial: end > TODAY, on: end >= r.start && a <= r.end });
  }
  const done = months.filter((x) => !x.partial), avg = done.length ? done.reduce((s0, x) => s0 + x.net, 0) / done.length : null;
  return { months, avg, long: n > 12, net: tt.net, soFar: r.current, fc: r.month && r.current ? forecast(tt.net) : null };
}
/* Where this month is heading: kept so far, plus the repeating income and bills still to come (from tomorrow:
   the server's engine has already recorded today's), plus the usual income added by hand that hasn't come in yet,
   less the usual everyday spending for the days left. Everyday is every expense no rule made.
   "Usual" is the middle one of up to the last three whole months (a daily rate for spending), so one unusual month,
   a holiday or a bonus, doesn't move it. None before a whole month has been recorded, or on the month's last day. */
const median = (list) => { const o = list.slice().sort((x, y) => x - y), h = o.length >> 1; return o.length % 2 ? o[h] : (o[h - 1] + o[h]) / 2; };
function byHand(type, a, b) { let v = 0; for (const x of state.tx) if (x.type === type && !x.rid && x.d >= a && x.d <= b) v += amt(x); return v; }
function forecast(net) {
  const [y, m] = ym(TODAY), first = ds(y, m, 1), end = ds(y, m, dim(y, m)), days = span(TODAY, end) - 1, used = [];
  if (days < 1) return null;
  for (let k = 3; k >= 1; k--) { const q = ymAdd(y, m, -k); if (ds(q[0], q[1], 1) >= START) used.push(q); }
  if (!used.length) return null;
  const whole = used.map(([qy, qm]) => [ds(qy, qm, 1), ds(qy, qm, dim(qy, qm)), dim(qy, qm)]);
  const everyday = median(whole.map(([a, b, n]) => byHand("expense", a, b) / n)) * days;
  const usualIn = Math.max(0, median(whole.map(([a, b]) => byHand("income", a, b))) - byHand("income", first, TODAY));
  const occ = occurrences(addD(TODAY, 1), end).filter((x) => ruleAmt(x.r) > 0);
  const sumOf = (list) => list.reduce((s0, x) => s0 + ruleAmt(x.r), 0);
  const bills = occ.filter((x) => !isIncome(x.r)), income = occ.filter((x) => isIncome(x.r));
  const out = sumOf(bills), inn = sumOf(income);
  return { end, used, everyday, usualIn, bills: bills.length, out, incomes: income.length, inn, v: net + inn + usualIn - out - everyday };
}
function keptHead(d) {
  const over = d.net < 0;
  return '<div class="s-keptn"><b class="amt' + (over ? " up-bad" : "") + '">' + bigMoney(Math.abs(d.net)) + "</b>" +
    (over ? '<span class="up-bad">' + esc(d.soFar ? t("overspent so far") : t("overspent")) + "</span>" : d.soFar ? "<span>" + esc(t("so far")) + "</span>" : "") + "</div>" + fcLine(d);
}
/* "≈ 1,450.00 € by Nov 30" under the month's figure, or "On track to overspend ≈ 300.00 € by Nov 30". Kept this year
   keeps its "on track for", which its own sentence needs.
   Quiet, in the line's own grey: only overspending is coloured, red, because that one is a warning */
const onTrack = (v) => '<b' + (v < 0 ? ' class="up-bad"' : "") + '>≈ ' + esc(f(Math.abs(v))) + "</b>";
function fcLine(d) {
  if (!d.fc) return "";
  const v = d.fc.v, args = { amount: onTrack(v), date: esc(dlab(d.fc.end)) };
  return '<p class="s-yearsub s-fc" tabindex="0">' + (v < 0 ? t("On track to overspend {amount} by {date}", args) : t("{amount} by {date}", args)) + "</p>";
}
/* Pointing at it shows how it adds up: what is known first (kept so far, the repeating income and bills to come)
   with its total when anything is still to come, then the estimates, each marked ≈, and where the month is heading */
function fcTip(d) {
  const c = d.fc, first = c.used[0], last = c.used[c.used.length - 1];
  const money = (v, about) => (about ? "≈ " : "") + (v < 0 ? "−" : v > 0 ? "+" : "") + f(Math.abs(v));
  const total = (label, v, about) => '<div class="r d-sum"><span>' + esc(label) + "</span><b>" + esc((about ? "≈ " : "") + (v < 0 ? "−" : "") + f(Math.abs(v))) + "</b></div>";
  const known = d.net + c.inn - c.out;
  const basis = c.used.length > 1 ? t("≈ Based on a typical month from {from} to {to}", { from: monthIn(first[1]), to: monthIn(last[1]) })
    : t("≈ Based on {month}", { month: monthIn(first[1]) });
  return '<b class="s-fctip">' + esc(t("How it adds up")) + "</b>" +
    row(esc(d.net >= 0 ? t("Kept so far") : t("Overspent so far")), esc((d.net < 0 ? "−" : "") + f(Math.abs(d.net)))) +
    (c.incomes ? row(esc(t("Income still to come") + " (" + num(c.incomes) + ")"), esc(money(c.inn)), "var(--w-good)") : "") +
    (c.bills ? row(esc(t("Bills still to come") + " (" + num(c.bills) + ")"), esc(money(-c.out))) : "") +
    (c.incomes || c.bills ? total(c.bills ? t("Left after bills") : t("Left after income to come"), known) : "") +
    (c.usualIn >= 0.005 ? row(esc(t("Usual income not in yet")), esc(money(c.usualIn, true)), "var(--w-good)") : "") +
    row(esc(t("Everyday spending to come")), esc(money(-c.everyday, true))) +
    total(c.v < 0 ? t("On track to overspend") : t("On track for"), Math.abs(c.v), true) +
    '<small class="w-tiphint">' + esc(basis) + "</small>";
}
/* Pointing or focusing shows the sum as any tooltip does. A finger keeps it open to be read, until the next tap
   elsewhere or a scroll, rather than the usual two and a half seconds: the mouse events a tap also sends are
   ignored, and the tap's click shows it again after any other tooltip has hidden on them. Screen readers hear
   it from a hidden copy. */
let fcIds = 0;
function tipFc(root, d) {
  const n = root.querySelector(".s-fc");
  if (!n) return;
  const html = () => fcTip(d), show = (ev) => showTip(html(), ev), id = "s-fcsum" + (++fcIds);
  n.setAttribute("aria-describedby", id);
  n.insertAdjacentHTML("afterend", '<span class="w-sr" id="' + id + '"></span>');
  const said = html().replace(/^<b[^>]*>(.*?)<\/b>/, "$1. ").replace(/<\/span><b>/g, "</span>: <b>").replace(/<\/(div|small)>/g, ". ");
  root.querySelector("#" + id).textContent = n.textContent + ". " + new DOMParser().parseFromString(said, "text/html").body.textContent;
  let pinned = false;
  const unpin = (ev) => {
    if (ev.type === "touchstart" && n.contains(ev.target)) return;
    pinned = false;
    hideTip();
    removeEventListener("touchstart", unpin, true);
    removeEventListener("scroll", unpin, true);
  };
  n.addEventListener("pointermove", (ev) => { if (ev.pointerType !== "touch") show(ev); });
  n.addEventListener("pointerleave", (ev) => { if (ev.pointerType !== "touch") hideTip(); });
  n.addEventListener("focus", (ev) => { if (!pinned) show(ev); });
  n.addEventListener("blur", () => { if (!pinned) hideTip(); });
  n.addEventListener("touchstart", () => {
    showTip(html(), { target: n });
    if (pinned) return;
    pinned = true;
    setTimeout(() => { addEventListener("touchstart", unpin, { capture: true, passive: true }); addEventListener("scroll", unpin, { capture: true, passive: true }); });
  }, { passive: true });
  n.addEventListener("click", () => { if (pinned) showTip(html(), { target: n }); });
}
const keptLabel = (d) => t("Kept each month") + ": " + d.months.map((x) => monthYear(x.y, x.m) + " " + f(x.net)).join(", ");
function drawKept(svg, w, h, d, big) {
  const { months, long } = d, mg = { l: 0, r: 0, t: big ? 24 : 4, b: big ? 28 : 20 };
  const P = Math.max(...months.map((x) => Math.max(x.net, 0)), 1), N = Math.max(...months.map((x) => Math.max(-x.net, 0)), 0);
  const k = (h - mg.t - mg.b - (big && N ? 18 : 0)) / (P + N), z = mg.t + P * k, bw = (w - mg.l - mg.r) / Math.max(months.length, 1), gap = Math.min(big ? 18 : 8, bw * 0.28), bar = Math.max(3, bw - gap);
  const bars = [];
  months.forEach((x, i) => {
    const v = x.net, hh = Math.max(1, Math.abs(v) * k), x0 = mg.l + bw * i + gap / 2, rr = Math.min(big ? 6 : 4, hh / 2, bar / 2);
    const path = v >= 0 ? "M" + x0 + " " + z + "V" + (z - hh + rr) + "q0 " + -rr + " " + rr + " " + -rr + "h" + (bar - 2 * rr) + "q" + rr + " 0 " + rr + " " + rr + "V" + z + "Z"
      : "M" + x0 + " " + z + "V" + (z + hh - rr) + "q0 " + rr + " " + rr + " " + rr + "h" + (bar - 2 * rr) + "q" + rr + " 0 " + rr + " " + -rr + "V" + z + "Z";
    bars[i] = el("path", { d: path, class: "s-kb" + (v < 0 ? " bad" : x.on ? " on" : ""), fill: v < 0 ? "var(--w-bad)" : x.on ? "var(--s-kept)" : "var(--w-fill2)", "fill-opacity": v < 0 && !x.on ? 0.5 : 1 }, svg);
  });
  // The average of the whole months, across every column, dashed like the comparison line in Spending
  if (d.avg !== null) el("line", { x1: mg.l, x2: w - mg.r, y1: z - d.avg * k, y2: z - d.avg * k, stroke: "var(--w-ink3)", "stroke-opacity": 0.55, "stroke-width": 1, "stroke-dasharray": "3 4" }, svg);
  const vals = [];
  months.forEach((x, i) => {
    const v = x.net, hh = Math.max(1, Math.abs(v) * k), x0 = mg.l + bw * i + gap / 2;
    if (big && bw >= 44) vals.push(txt(svg, x0 + bar / 2, v >= 0 ? z - hh - 7 : z + hh + 15, f(v), (x.on ? "lb" : "lbs") + " halo", "middle"));
    if (!long) txt(svg, x0 + bar / 2, h - 4, big && bw >= 30 ? F.mon[x.m - 1] : F.mon[x.m - 1].charAt(0).toLocaleUpperCase(), x.on ? "lb" : "ax", "middle");
    else if (i === 0 || x.m === 1) txt(svg, x0 + bar / 2, h - 4, monLabel(x.y, x.m, true, true), "ax", i === 0 ? "start" : "middle");
    const hit = el("rect", { x: mg.l + bw * i, y: 0, width: bw, height: h, fill: "transparent", tabindex: "0", role: "img", "aria-label": monthYear(x.y, x.m), class: "s-khit" }, svg);
    whileOver(hit, (on) => bars[i].classList.toggle("hov", on));
    hover(hit, "<b>" + esc(monthYear(x.y, x.m)) + (x.partial ? ", " + esc(t("so far")) : "") + "</b>" + row(t("Came in"), f(x.inc), "var(--w-good)") + row(t("Went out"), f(x.exp)) +
      row((v >= 0 ? t("Kept") : t("Overspent")) + (v >= 0 && x.inc > 0 ? " · " + pct(v / x.inc) : ""), f(Math.abs(v))));
  });
  // Every amount over its bar, or none: a value wider than its column would run into the next one
  if (vals.some((n) => n.getComputedTextLength() > bw - 6)) vals.forEach((n) => n.remove());
}
function renderKept(r) {
  const d = keptData(r);
  $("s-avg").innerHTML = d.avg === null ? "" : '<i class="s-dash"></i><span class="s-dk">' + esc(t("Average {amount}", { amount: f(d.avg) })) + '</span><span class="s-ph">' + esc(t("Avg {amount}", { amount: f(d.avg) })) + "</span>";
  $("s-kept").innerHTML = keptHead(d) + '<div class="cv s-keptc" id="c-kept"></div>';
  tipFc($("s-kept"), d);
  chart("c-kept", (w) => (w < 360 ? 104 : 112), (svg, w, h) => drawKept(svg, w, h, d, false), () => keptLabel(d));
}
export function openKept(r) {
  const d = keptData(r);
  enlarge({
    title: esc(t("Kept each month")),
    head: '<div class="s-bighead">' + keptHead(d) + (d.avg === null ? "" : '<span class="s-note"><i class="s-dash"></i>' + esc(t("Average {amount}", { amount: f(d.avg) })) + "</span>") + "</div>",
    h: () => Math.max(300, Math.min(innerHeight - 240, 520)),
    draw: (svg, w, h) => drawKept(svg, w, h, d, true),
    label: () => keptLabel(d),
    open: (root) => tipFc(root, d),
  });
}

/* ---------- Kept this year: kept since January, and where it is heading by December 31 ----------
   The line is the running total at each month's end (this month so far). The dotted part ends this month where
   its forecast says, then assumes the rest of the year goes like the last three whole months. */
function yearData(r) {
  const y = +r.end.slice(0, 4), now = +TODAY.slice(0, 4), cur = y === now, last = cur ? +TODAY.slice(5, 7) : 12, months = [];
  for (let mo = 1; mo <= last; mo++) {
    const a = ds(y, mo, 1), end = ds(y, mo, dim(y, mo));
    if (end < START) { months.push({ m: mo, net: 0, none: true }); continue; }
    months.push({ m: mo, net: totals(a, end < TODAY ? end : TODAY).net });
  }
  if (months.every((x) => x.none)) return null;
  let acc = 0;
  months.forEach((x) => { acc += x.net; x.acc = acc; });
  const kept = acc;
  // The last three whole months set the pace for the rest of the year
  const whole = [];
  for (let k = 1; k <= 3; k++) { const q = ymAdd(+TODAY.slice(0, 4), +TODAY.slice(5, 7), -k); if (ds(q[0], q[1], 1) >= START) whole.push(totals(ds(q[0], q[1], 1), ds(q[0], q[1], dim(q[0], q[1]))).net); }
  const avg = whole.length ? whole.reduce((a, b) => a + b, 0) / whole.length : null;
  const proj = [];
  if (cur && avg !== null && last < 12) {
    // This month ends where its own forecast says (see Kept each month), or at least at the pace when there is none
    const fc = forecast(months[last - 1].net), base = kept - months[last - 1].net + (fc ? fc.v : Math.max(months[last - 1].net, avg));
    proj.push(base);
    for (let mo = last + 1; mo <= 12; mo++) proj.push(proj[proj.length - 1] + avg);
  }
  return { y, cur, months, proj, kept, end: proj.length ? proj[proj.length - 1] : null };
}
const yearTitle = (d) => (d.cur ? t("Kept this year") : t("Kept in {year}", { year: d.y }));
function yearHead(d) {
  const over = d.kept < 0;
  return '<div class="s-keptn"><b class="amt' + (over ? " up-bad" : "") + '">' + (over ? "−" : "") + bigMoney(Math.abs(d.kept)) + "</b></div>" +
    '<p class="s-yearsub">' + (over ? esc(t("overspent since January")) : esc(t("kept since January"))) +
    (d.end !== null ? " · " + (d.end < 0 ? t("on track to overspend {amount} by {date}", { amount: onTrack(d.end), date: esc(dlab(d.y + "-12-31")) })
      : t("on track for {amount} by {date}", { amount: onTrack(d.end), date: esc(dlab(d.y + "-12-31")) })) : "") + "</p>";
}
const yearLabel = (d) => yearTitle(d) + ": " + f(d.kept) + (d.end !== null ? ". " + t("Projected: {amount}", { amount: f(d.end) }) : "");
function drawYear(svg, w, h, d, big) {
  const { y, cur, months, proj } = d, mg = { l: big ? 62 : 0, r: big ? 14 : 0, t: big ? 14 : 8, b: big ? 28 : 20 }, slots = 12, col = (w - mg.l - mg.r) / slots;
  const vals = months.map((x) => x.acc).concat(proj, [0]), hi = Math.max(...vals), lo = Math.min(...vals), sp = hi - lo || 1;
  const X = (i) => mg.l + (i + 0.5) * col, Y = (v) => mg.t + (h - mg.t - mg.b) * (1 - (v - lo) / sp);
  const defs = el("defs", {}, svg), g = el("linearGradient", { id: "s-ygrad", x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  el("stop", { offset: 0, "stop-color": "var(--w-good)", "stop-opacity": 0.2 }, g);
  el("stop", { offset: 1, "stop-color": "var(--w-good)", "stop-opacity": 0.04 }, g);
  if (big) {
    const step = niceMax(Math.max(Math.abs(hi), Math.abs(lo), 1)) / 4;
    for (let v = Math.ceil(lo / step) * step; v <= hi + step * 0.001; v += step) {
      el("line", { x1: mg.l, x2: w - mg.r, y1: Y(v), y2: Y(v), class: "grid" }, svg);
      txt(svg, mg.l - 10, Y(v) + 4, fWhole(v), "ax", "end");
    }
  } else if (lo < 0) el("line", { x1: mg.l, x2: w - mg.r, y1: Y(0), y2: Y(0), class: "grid" }, svg);
  const ci = months.length - 1;
  let line = "";
  months.forEach((x, i) => { line += (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(x.acc).toFixed(1); });
  el("path", { d: line + "L" + X(ci) + " " + Y(Math.max(lo, 0)) + "L" + X(0) + " " + Y(Math.max(lo, 0)) + "Z", fill: "url(#s-ygrad)" }, svg);
  el("path", { d: line, fill: "none", stroke: "var(--w-good)", "stroke-width": big ? 2.5 : 2, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
  if (proj.length) {
    let pd = "M" + X(ci).toFixed(1) + " " + Y(months[ci].acc).toFixed(1);
    proj.forEach((v, j) => { pd += "L" + X(ci + j).toFixed(1) + " " + Y(v).toFixed(1); });
    el("path", { d: pd, fill: "none", stroke: "var(--w-good)", "stroke-width": 2, "stroke-dasharray": "2 4", "stroke-linecap": "round" }, svg);
  }
  if (big) months.forEach((x, i) => el("circle", { cx: X(i), cy: Y(x.acc), r: 4, fill: "var(--w-good)", stroke: "var(--w-raised)", "stroke-width": 2 }, svg));
  // Jan, Apr, Jul, Oct, Dec and this month in bold, each centred under its month; every month when there is room
  const marks = new Set(big ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] : [0, 3, 6, 9, 11]);
  if (cur) marks.add(ci);
  for (let i = 0; i < slots; i++) if (marks.has(i) && (!big || col >= 30 || i === ci || (i % 3 === 0 && Math.abs(i - ci) > 1))) txt(svg, X(i), h - 4, F.mon[i], cur && i === ci ? "lb s-axb" : "ax", "middle");
  // A line through the month pointed at
  const cross = el("line", { class: "s-cross", y1: mg.t, y2: h - mg.b, stroke: "var(--w-ink3)", "stroke-width": 1, opacity: 0 }, svg);
  let shown = -1;
  months.forEach((x, i) => {
    const hit = el("rect", { x: X(i) - col / 2, y: 0, width: col, height: h, fill: "transparent" }, svg);
    whileOver(hit, (on) => {
      if (on) { shown = i; cross.setAttribute("x1", X(i)); cross.setAttribute("x2", X(i)); cross.setAttribute("opacity", 1); }
      else if (shown === i) cross.setAttribute("opacity", 0);
    });
    hover(hit, () => "<b>" + esc(monthYear(y, x.m)) + (cur && i === ci ? ", " + esc(t("so far")) : "") + "</b>" + row(t("Kept"), f(x.net), "var(--w-good)") + row(t("Since January"), f(x.acc)));
  });
}
function renderYear(r) {
  const d = yearData(r);
  show("year", !!d);
  if (!d) return;
  document.querySelector('.s-sec[data-w="year"] h4').textContent = yearTitle(d);
  $("s-year").innerHTML = yearHead(d) + '<div class="cv s-yearc" id="c-year"></div>';
  chart("c-year", () => 108, (svg, w, h) => drawYear(svg, w, h, d, false), () => yearLabel(d));
}
export function openYear(r) {
  const d = yearData(r);
  if (!d) return;
  enlarge({
    title: esc(yearTitle(d)),
    head: '<div class="s-bighead s-bighead-y">' + yearHead(d) + "</div>",
    h: () => Math.max(300, Math.min(innerHeight - 260, 520)),
    draw: (svg, w, h) => drawYear(svg, w, h, d, true),
    label: () => yearLabel(d),
  });
}

/* ---------- the period menu under the title: six shortcuts ---------- */
export function periodMenu() {
  const now = ym(TODAY), lm = ymAdd(now[0], now[1], -1), ly = now[0] - 1;
  const isMonth = (q) => view.mode === "month" && view.ym[0] === q[0] && view.ym[1] === q[1];
  const item = (v, l, on, dis) => '<button type="button" role="menuitemradio" data-pm="' + v + '" aria-checked="' + on + '"' + (dis ? " disabled" : "") + "><span>" + esc(l) + "</span></button>";
  return item("this", t("This month"), isMonth(now)) +
    item("last", t("Last month"), isMonth(lm), ds(lm[0], lm[1], dim(lm[0], lm[1])) < START) +
    item("year", t("This year"), view.mode === "year" && view.y === now[0]) +
    item("lastyear", t("Last year"), view.mode === "year" && view.y === ly, ly + "-12-31" < START) +
    item("all", t("All time"), view.mode === "all") +
    '<div class="w-menusep" role="separator"></div>' +
    item("custom", t("Custom range…"), view.mode === "custom");
}
