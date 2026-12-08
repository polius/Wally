/* Settings › Appearance: the theme and the period Wally opens on. Week and time zone live in
   Language & Region, the version at the foot of the list of panes. */
import { t, state } from "../../core.js";
import { pickTheme, theme, savePrefs } from "../../shell.js";
import { gl, gr, paint, segK as seg } from "./common.js";
import { setAction } from "../settings.js";

let box = null;

export function mount(el) {
  box = el;
  box.addEventListener("click", onClick);
  render();
}
export function update() { if (box) render(); }
export function unmount() { box = null; }

function period() {
  const p = state.prefs && state.prefs.defaultPeriod;
  return p === "year" || p === "all" ? p : "month";
}

function render() {
  setAction("");
  paint(box, gl([
    gr({ k: t("Theme"), right: seg("ap-theme", [["auto", t("Auto")], ["light", t("Light")], ["dark", t("Dark")]], theme(), t("Theme"), "w-segm") }),
    gr({ k: t("Default period"), sub: t("The period Summary and Transactions open on."), cls: "w-gperiod",
      right: seg("ap-period", [["month", t("This month")], ["year", t("This year")], ["all", t("All time")]], period(), t("Default period"), "w-segm") }),
  ]));
}

async function onClick(ev) {
  const themeBtn = ev.target.closest("#ap-theme [data-v]");
  if (themeBtn) { pickTheme(themeBtn.dataset.v); render(); return; }
  const periodBtn = ev.target.closest("#ap-period [data-v]");
  if (!periodBtn) return;
  await savePrefs({ defaultPeriod: periodBtn.dataset.v });
  // Summary keeps the range it was left on during a session: a new default applies from now on
  (await import("../dashboard/range.js")).resetToDefault();
  render();
}
