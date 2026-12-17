// heating-schedule-editor: tado-style week editor for HA schedule helpers
// with per-block temperature (data.temperature). Vanilla JS, offline capable.
// Config: {
//   schedule: schedule.heizung_wohnzimmer,   // required, the schedule entity
//   title?: "...",                           // optional card title
//   eco_entity?: number.xxx_eco_temperature, // optional, labels the gaps
//   resume_button?: button.xxx_resume_schedule, // optional, shows a resume button
//   climate?: climate.xxx_heating,          // optional, enables the timed manual override row
//   mode_sensor?: sensor.xxx_mode,          // optional, default: sensor.<climate object_id>_mode
//   override_service?: "domain.service",    // optional, default tado_x_matter_pro.set_override
// }
//
// Backend contract of the override feature (anything implementing this can
// be driven through override_service + mode_sensor): a service accepting
// entity_id, temperature and an optional duration in seconds (no duration
// means: hold until the next plan change), and a mode sensor exposing the
// attributes target, next_change and override_until.
const DAYS = ["monday","tuesday","wednesday","thursday","friday","saturday","sunday"];
// all user-facing strings, English and German; the card follows hass.language
const TEXTS = {
  en: {
    days: {monday:"Monday",tuesday:"Tuesday",wednesday:"Wednesday",thursday:"Thursday",friday:"Friday",saturday:"Saturday",sunday:"Sunday"},
    presets: {off:"off",eco:"eco",comfort:"comfort",boost:"boost"},
    add_block: "Add time block",
    edit_block: "Edit time block",
    copy_day: "Copy this day",
    paste_all_title: "Apply the copied day to all days",
    paste_title: "Paste the copied day here (replaces this day)",
    confirm_paste_all: "Apply to all days?",
    eco_gap_title: (deg) => deg ? `Eco ${deg}\u00b0C (no active block)` : "Eco (no active block)",
    click_to_schedule: "click to schedule",
    manual_until: (temp, hhmm) => `Manual ${temp}\u00b0 until ${hhmm}`,
    left_tap_change: (rem) => `${rem} left - tap to change`,
    manual_temp_x: (temp) => `Manual ${temp}\u00b0`,
    until_next_change: (hhmm) => `until the next plan change at ${hhmm} - tap for a timer`,
    tap_for_timer: "tap for a timer",
    manual_temperature: "Manual temperature",
    override_sub: "override the plan for a limited time",
    temperature_label: "Temperature in \u00b0C",
    override_hint: "After this time the room returns to the schedule by itself.",
    cancel: "Cancel",
    activate: "Activate",
    save: "Save",
    delete: "Delete",
    until_resume: "until you resume the schedule",
    next_in: (dur) => `next ${dur}`,
    until_next_change_at: (hhmm) => `until the next plan change at ${hhmm}`,
    until_next_change_bare: "until the next plan change",
    until_hhmm: (hhmm) => `until ${hhmm}`,
    temp_between: (lo, hi) => `Temperature must be between ${lo} and ${hi}.`,
    failed: "Failed: ",
    start: "Start",
    end_label: "End (24:00 = end of day)",
    temp_input_label: "Temperature in \u00b0C (empty = comfort, 0 = off)",
    comfort_placeholder: "comfort",
    edge_hint: "Pushing an edge into a neighbour shortens it.",
    fill_start_end: "Please fill in start and end.",
    use_hhmm: "Use hh:mm - end may be 24:00 for end of day.",
    end_after_start: "End must be after start (24:00 = end of day).",
    temp_zero_or_between: (lo, hi) => `Temperature must be 0 (off) or between ${lo} and ${hi}.`,
    block_ends_before: (t) => `Block ${t} ends before it starts.`,
    blocks_overlap: (t) => `Blocks overlap at ${t}.`,
    save_failed: "Save failed: ",
  },
  de: {
    days: {monday:"Montag",tuesday:"Dienstag",wednesday:"Mittwoch",thursday:"Donnerstag",friday:"Freitag",saturday:"Samstag",sunday:"Sonntag"},
    presets: {off:"aus",eco:"eco",comfort:"komfort",boost:"boost"},
    add_block: "Zeitblock hinzuf\u00fcgen",
    edit_block: "Zeitblock bearbeiten",
    copy_day: "Diesen Tag kopieren",
    paste_all_title: "Kopierten Tag auf alle Tage anwenden",
    paste_title: "Kopierten Tag hier einf\u00fcgen (ersetzt diesen Tag)",
    confirm_paste_all: "F\u00fcr alle Tage \u00fcbernehmen?",
    eco_gap_title: (deg) => deg ? `Eco ${deg}\u00b0C (kein aktiver Block)` : "Eco (kein aktiver Block)",
    click_to_schedule: "klicken zum Planen",
    manual_until: (temp, hhmm) => `Manuell ${temp}\u00b0 bis ${hhmm}`,
    left_tap_change: (rem) => `noch ${rem} - tippen zum \u00c4ndern`,
    manual_temp_x: (temp) => `Manuell ${temp}\u00b0`,
    until_next_change: (hhmm) => `bis zur n\u00e4chsten Plan\u00e4nderung um ${hhmm} - tippen f\u00fcr Timer`,
    tap_for_timer: "tippen f\u00fcr Timer",
    manual_temperature: "Manuelle Temperatur",
    override_sub: "Plan f\u00fcr begrenzte Zeit \u00fcbersteuern",
    temperature_label: "Temperatur in \u00b0C",
    override_hint: "Nach dieser Zeit kehrt der Raum von selbst zum Zeitplan zur\u00fcck.",
    cancel: "Abbrechen",
    activate: "Aktivieren",
    save: "Speichern",
    delete: "L\u00f6schen",
    until_resume: "bis du den Zeitplan fortsetzt",
    next_in: (dur) => `Wechsel in ${dur}`,
    until_next_change_at: (hhmm) => `bis zur n\u00e4chsten Plan\u00e4nderung um ${hhmm}`,
    until_next_change_bare: "bis zur n\u00e4chsten Plan\u00e4nderung",
    until_hhmm: (hhmm) => `bis ${hhmm}`,
    temp_between: (lo, hi) => `Temperatur muss zwischen ${lo} und ${hi} liegen.`,
    failed: "Fehler: ",
    start: "Start",
    end_label: "Ende (24:00 = Tagesende)",
    temp_input_label: "Temperatur in \u00b0C (leer = Komfort, 0 = aus)",
    comfort_placeholder: "Komfort",
    edge_hint: "Eine Kante in den Nachbarn schieben k\u00fcrzt diesen.",
    fill_start_end: "Bitte Start und Ende ausf\u00fcllen.",
    use_hhmm: "hh:mm verwenden - Ende darf 24:00 f\u00fcr Tagesende sein.",
    end_after_start: "Ende muss nach dem Start liegen (24:00 = Tagesende).",
    temp_zero_or_between: (lo, hi) => `Temperatur muss 0 (aus) oder zwischen ${lo} und ${hi} liegen.`,
    block_ends_before: (t) => `Block ${t} endet vor seinem Start.`,
    blocks_overlap: (t) => `Bl\u00f6cke \u00fcberschneiden sich um ${t}.`,
    save_failed: "Speichern fehlgeschlagen: ",
  },
};
// label helpers take the language because they run outside the card too
function langOf(hass) {
  return TEXTS[(hass && hass.language)] ? hass.language : "en";
}
// tado X thermostats physically cover 5..30 °C; min/max attributes on a
// number input do not stop typed values, so the dialogs validate explicitly
const TEMP_MIN = 5, TEMP_MAX = 30;
// a block temperature of 0 means "off" (tado style): stepping down at the
// minimum lands there, and txmp reads it as the room being off for the block
const TEMP_OFF = 0;

function tempLabel(t, presets) {
  if (t === null) return presets.comfort;
  if (t === TEMP_OFF) return presets.off;
  return String(t) + "°";
}

// a block's semantic target rides in data.preset (off, eco, comfort, boost);
// a temperature of 0 is the legacy spelling of off
const PRESETS = ["off", "eco", "comfort", "boost"];

function blockPreset(b) {
  const p = b.other && b.other.preset;
  if (PRESETS.includes(p)) return p;
  return b.temperature === TEMP_OFF ? "off" : null;
}

function blockLabel(b, presets) {
  const p = blockPreset(b);
  if (p) return presets[p];
  return tempLabel(b.temperature, presets);
}

function toMin(hhmmss) {
  const p = String(hhmmss).split(":").map(Number);
  return p[0] * 60 + (p[1] || 0);
}
function toHMS(min) {
  if (min >= 1440) return "24:00:00";
  const h = Math.floor(min / 60), m = min % 60;
  return String(h).padStart(2,"0") + ":" + String(m).padStart(2,"0") + ":00";
}
function fmtTime(min) {
  if (min >= 1440) return "24:00";
  return String(Math.floor(min/60)).padStart(2,"0") + ":" + String(min%60).padStart(2,"0");
}

// HTML time inputs cannot represent 24:00 (the spec caps them at 23:59 and
// browsers empty or clamp the field), so the dialog uses plain text inputs
// parsed here. End of day is written as 24:00, allowed for the end only.
function parseTimeInput(str, isEnd) {
  const m = String(str || "").trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (mm > 59) return null;
  if (h === 24 && mm === 0 && isEnd) return 1440;
  if (h > 23) return null;
  return h * 60 + mm;
}

// copied day blocks, shared across card instances so a day can be copied
// in one room and pasted in another
let dayClipboard = null;

const COPY_SVG = '<svg viewBox="0 0 24 24"><path d="M19,21H8V7H19M19,5H8A2,2 0 0,0 6,7V21A2,2 0 0,0 8,23H19A2,2 0 0,0 21,21V7A2,2 0 0,0 19,5M16,1H4A2,2 0 0,0 2,3V17H4V3H16V1Z"/></svg>';
const PASTE_SVG = '<svg viewBox="0 0 24 24"><path d="M19,20H5V4H7V7H17V4H19M12,2A1,1 0 0,1 13,3A1,1 0 0,1 12,4A1,1 0 0,1 11,3A1,1 0 0,1 12,2M19,2H14.82C14.4,0.84 13.3,0 12,0C10.7,0 9.6,0.84 9.18,2H5A2,2 0 0,0 3,4V20A2,2 0 0,0 5,22H19A2,2 0 0,0 21,20V4A2,2 0 0,0 19,2Z"/></svg>';
const PASTE_ALL_SVG = '<svg viewBox="0 0 24 24"><path d="M19,19V8H5V19H19M16,1H18V3H19A2,2 0 0,1 21,5V19A2,2 0 0,1 19,21H5C3.89,21 3,20.1 3,19V5C3,3.89 3.89,3 5,3H6V1H8V3H16V1M7,10H9V12H7V10M15,10H17V12H15V10M11,14H13V16H11V14M15,14H17V16H15V14Z"/></svg>';

function copyBlocks(blocks) {
  return blocks.map((b) => ({
    from: b.from,
    to: b.to,
    temperature: b.temperature,
    other: JSON.parse(JSON.stringify(b.other || {})),
  }));
}

class HeatingScheduleEditor extends HTMLElement {
  setConfig(config) {
    if (!config.schedule) throw new Error("schedule is missing in the card config");
    this._config = config;
    if (!this._root) {
      this._root = this.attachShadow({mode:"open"});
      this._root.innerHTML = `
        <style>
          :host { display:block; }
          ha-card { padding: 12px 16px; }
          .card-head { display:flex; justify-content:space-between; align-items:center; padding: 4px 0 10px; }
          .card-title { font-size: 1.1em; font-weight: 500; }
          .resume-slot { width: 230px; flex-shrink: 1; min-width: 150px; }
          .resume-slot:empty { display: none; }
          .day { margin-bottom: 6px; border-radius: 8px; padding: 6px 8px 8px; background: var(--secondary-background-color, rgba(127,127,127,0.08)); }
          .day-head { display:flex; justify-content:space-between; align-items:center; cursor:pointer; user-select:none; }
          .day-name { font-weight:500; }
          .add-btn { color: var(--primary-color); cursor:pointer; font-size: 0.85em; border:none; background:none; padding:2px 4px; }
          .add-btn:hover { text-decoration: underline; }
          .copypaste { display:flex; gap:4px; margin-top:3px; }
          .cp-btn { width:24px; height:24px; padding:3px; border:none; background:transparent; cursor:pointer; opacity:0.55; border-radius:5px; color:var(--primary-text-color,#fff); }
          .cp-btn:hover { opacity:1; background:rgba(128,128,128,0.25); }
          .cp-btn.flash-ok { color:#69c36a; opacity:1; }
          .cp-btn.flash-err { color:#ff6b6b; opacity:1; }
          .cp-btn svg { width:100%; height:100%; display:block; fill:currentColor; }
          .bar { position:relative; height:26px; margin-top:6px; background: var(--divider-color,#3a3a3a); border-radius:5px; overflow:hidden; }
          .block { position:absolute; top:0; height:100%; cursor:pointer; display:flex; align-items:center; justify-content:center;
                   font-size:0.8em; color:#fff; background:#2e7d82; border-right:1px solid rgba(0,0,0,0.35); box-sizing:border-box; min-width:2px; }
          .block:hover { filter:brightness(1.25); }
          .block.warm { background:#b26a00; }
          .block.off { background:rgba(110,125,135,0.55); }
          .block.eco { background:#235a5e; }
          .block.boost { background:#c23a00; }
          .gap { position:absolute; top:0; height:100%; cursor:pointer; background:rgba(128,128,128,0.22); display:flex; align-items:center; justify-content:center; font-size:0.75em; color:rgba(255,255,255,0.45); box-sizing:border-box; }
          .gap:hover { background:rgba(128,128,128,0.4); color:rgba(255,255,255,0.8); }
          .blocklist { margin-top:6px; display:none; }
          .day.open .blocklist { display:block; }
          .bl-row { display:flex; justify-content:space-between; align-items:center; padding:4px 6px; margin-top:4px; border-radius:5px; background:rgba(0,0,0,0.18); cursor:pointer; font-size:0.9em; }
          .bl-row:hover { background:rgba(0,0,0,0.3); }
          .bl-temp { opacity:0.85; }
          .dlg-backdrop { position:fixed; inset:0; background:rgba(0,0,0,0.5); z-index:1000; display:flex; align-items:center; justify-content:center; }
          .dlg { background:var(--card-background-color,#1c1c1c); color:var(--primary-text-color,#fff); border-radius:12px; padding:20px; width:300px; box-shadow:0 8px 30px rgba(0,0,0,0.5); }
          .dlg h3 { margin:0 0 14px; font-size:1.05em; }
          .dlg label { display:block; font-size:0.85em; opacity:0.8; margin:10px 0 3px; }
          .dlg input { width:100%; box-sizing:border-box; padding:7px 8px; border-radius:6px; border:1px solid var(--divider-color,#444); background:var(--secondary-background-color,#2a2a2a); color:inherit; font-size:1em; }
          .dlg .row { display:flex; gap:10px; margin-top:18px; }
          .dlg button { flex:1; padding:9px 0; border-radius:7px; border:none; cursor:pointer; font-size:0.95em; }
          .dlg .save { background:var(--primary-color,#03a9f4); color:#fff; }
          .dlg .cancel { background:transparent; color:inherit; border:1px solid var(--divider-color,#555)!important; }
          .dlg .del { background:#8c2424; color:#fff; flex:0.7; }
          .err { color:#ff6b6b; font-size:0.85em; margin-top:8px; min-height:1em; }
          .hint { font-size:0.8em; opacity:0.6; margin-top:2px; }
          .ovr-row { display:flex; align-items:center; gap:8px; padding:6px 8px; margin-bottom:8px; border-radius:8px;
                     background:var(--secondary-background-color,rgba(127,127,127,0.08)); cursor:pointer; font-size:0.9em; }
          .ovr-row:hover { filter:brightness(1.15); }
          .ovr-row:empty { display:none; }
          .ovr-icon { flex:0 0 auto; opacity:0.8; }
          .ovr-text { flex:1; }
          .ovr-sub { opacity:0.65; font-size:0.85em; }
          .ovr-edit { flex:0 0 auto; opacity:0.7; }
          .ovr-slider { width:100%; margin-top:6px; }
          .ovr-dur { text-align:center; font-size:1.15em; margin-top:8px; }
          .ovr-dur-sub { text-align:center; font-size:0.85em; opacity:0.65; margin-top:2px; min-height:1.2em; }
        </style>
        <ha-card><div class="card-head"><div class="card-title"></div><div class="resume-slot"></div></div><div class="ovr-row"></div><div class="week"></div></ha-card>`;
    }
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._loaded) this._load();
    this._renderResume();
    this._renderOverride();
  }

  connectedCallback() { if (this._hass && !this._loaded) this._load(); }

  _t() {
    return TEXTS[langOf(this._hass)];
  }

  async _load() {
    if (!this._hass) return;
    try {
      const items = await this._hass.connection.sendMessagePromise({type:"schedule/list"});
      const slug = this._config.schedule.replace("schedule.","");
      this._item = items.find(i => "schedule." + i.id === this._config.schedule || i.id === slug);
      this._loaded = true;
      this._render();
    } catch (e) {
      console.error("[HEATING-SCHEDULE] load failed", e);
      this._loaded = false;
    }
  }

  _renderResume() {
    if (!this._root || !this._config.resume_button) return;
    if (this._resumeEl) { this._resumeEl.hass = this._hass; return; }
    if (this._resumeLoading) return;
    this._resumeLoading = true;
    // native HA tile card via the official custom-card helper API - same
    // component the generated area views use, so look, state display and
    // press behavior are exactly the stock ones.
    window.loadCardHelpers().then((helpers) => {
      const el = helpers.createCardElement({type: "tile", entity: this._config.resume_button});
      el.hass = this._hass;
      this._root.querySelector(".resume-slot").appendChild(el);
      this._resumeEl = el;
    }).catch((e) => {
      console.error("[HEATING-SCHEDULE] resume tile creation failed", e);
    }).finally(() => {
      this._resumeLoading = false;
    });
  }

  _blocksOf(day) {
    if (!this._item) return [];
    return (this._item[day] || []).map(b => {
      const data = b.data || {};
      const { temperature, ...other } = data;
      return {
        from: toMin(b.from), to: toMin(b.to),
        temperature: typeof temperature === "number" ? temperature : null,
        other,
      };
    }).sort((a,b) => a.from - b.from);
  }

  _render() {
    if (!this._root) return;
    const t = this._t();
    const title = this._config.title || "";
    this._root.querySelector(".card-title").textContent = title;
    const week = this._root.querySelector(".week");
    week.innerHTML = "";
    for (const day of DAYS) {
      const blocks = this._blocksOf(day);
      const div = document.createElement("div");
      div.className = "day" + (blocks.length ? " open" : "");
      const head = document.createElement("div");
      head.className = "day-head";
      head.innerHTML = '<span class="day-name">' + t.days[day] + '</span>';
      const addBtn = document.createElement("button");
      addBtn.className = "add-btn";
      addBtn.textContent = t.add_block;
      addBtn.addEventListener("click", (ev) => { ev.stopPropagation(); this._openDialog(day, null); });
      head.appendChild(addBtn);
      head.addEventListener("click", () => div.classList.toggle("open"));
      div.appendChild(head);

      const bar = document.createElement("div");
      bar.className = "bar";
      for (const b of blocks) {
        const seg = document.createElement("div");
        const pr = blockPreset(b);
        seg.className = "block" + (pr === "off" ? " off" : pr === "eco" ? " eco" : pr === "boost" ? " boost" : b.temperature !== null && b.temperature >= 19 ? " warm" : "");
        seg.style.left = (b.from / 1440 * 100) + "%";
        seg.style.width = ((b.to - b.from) / 1440 * 100) + "%";
        seg.textContent = (b.temperature !== null || pr) && (b.to - b.from) >= 120 ? blockLabel(b, t.presets) : "";
        seg.title = fmtTime(b.from) + " - " + fmtTime(b.to) + " | " + (pr ? t.presets[pr] : b.temperature !== null && b.temperature !== TEMP_OFF ? b.temperature + "°C" : tempLabel(b.temperature, t.presets));
        seg.addEventListener("click", () => this._openDialog(day, b));
        bar.appendChild(seg);
      }
      // gaps shown as dimmed eco segments (tado style); clicking one creates a block
      const ecoSt = this._config.eco_entity && this._hass ? this._hass.states[this._config.eco_entity] : null;
      const ecoLbl = ecoSt ? String(parseFloat(ecoSt.state)) + "°" : "Eco";
      const ecoTitle = t.eco_gap_title(ecoSt ? parseFloat(ecoSt.state) : null);
      const gaps = [];
      let cursor = 0;
      for (const b of blocks) {
        if (b.from > cursor) gaps.push([cursor, b.from]);
        cursor = Math.max(cursor, b.to);
      }
      if (cursor < 1440) gaps.push([cursor, 1440]);
      for (const [gf, gt] of gaps) {
        const g = document.createElement("div");
        g.className = "gap";
        g.style.left = (gf / 1440 * 100) + "%";
        g.style.width = ((gt - gf) / 1440 * 100) + "%";
        g.textContent = (gt - gf) >= 150 ? ecoLbl : "";
        g.title = fmtTime(gf) + " - " + fmtTime(gt) + " | " + ecoTitle + " - " + t.click_to_schedule;
        g.addEventListener("click", () => this._openDialog(day, null, {from: gf, to: gt}));
        bar.appendChild(g);
      }
      div.appendChild(bar);

      // tado-style copy/paste: copy takes the whole day, paste replaces the
      // whole target day. The clipboard is shared across cards, so a day can
      // travel between rooms.
      const cpRow = document.createElement("div");
      cpRow.className = "copypaste";
      const copyBtn = document.createElement("button");
      copyBtn.className = "cp-btn";
      copyBtn.innerHTML = COPY_SVG;
      copyBtn.title = t.copy_day;
      copyBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        dayClipboard = { day, blocks: copyBlocks(blocks) };
        copyBtn.classList.add("flash-ok");
        setTimeout(() => copyBtn.classList.remove("flash-ok"), 1200);
        morph();
      });
      // on the copied day itself pasting is pointless, so its paste button
      // morphs into paste-all instead: write the copied blocks onto every
      // day. decided at click time and re-morphed live on copy, because a
      // copy does not re-render the card
      const pasteBtn = document.createElement("button");
      pasteBtn.className = "cp-btn";
      const morph = () => {
        const src = dayClipboard && dayClipboard.day === day;
        pasteBtn.innerHTML = src ? PASTE_ALL_SVG : PASTE_SVG;
        pasteBtn.title = src
          ? t.paste_all_title
          : t.paste_title;
      };
      morph();
      pasteBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (!dayClipboard) {
          pasteBtn.classList.add("flash-err");
          setTimeout(() => pasteBtn.classList.remove("flash-err"), 1200);
          return;
        }
        if (dayClipboard.day === day) {
          if (!window.confirm(t.confirm_paste_all)) return;
          pasteBtn.classList.add("flash-ok");
          this._pasteAllDays();
          return;
        }
        pasteBtn.classList.add("flash-ok");
        this._pasteDay(day);
      });
      cpRow.appendChild(copyBtn);
      cpRow.appendChild(pasteBtn);
      div.appendChild(cpRow);

      const list = document.createElement("div");
      list.className = "blocklist";
      for (const b of blocks) {
        const row = document.createElement("div");
        row.className = "bl-row";
        const lbl = document.createElement("span");
        lbl.textContent = fmtTime(b.from) + " - " + fmtTime(b.to);
        const temp = document.createElement("span");
        temp.className = "bl-temp";
        temp.textContent = blockLabel(b, t.presets);
        row.appendChild(lbl); row.appendChild(temp);
        row.addEventListener("click", () => this._openDialog(day, b));
        list.appendChild(row);
      }
      div.appendChild(list);
      week.appendChild(div);
    }
    this._renderResume();
  }

  _modeSensorId() {
    if (this._config.mode_sensor) return this._config.mode_sensor;
    if (!this._config.climate) return null;
    return "sensor." + this._config.climate.replace("climate.", "") + "_mode";
  }

  _renderOverride() {
    const row = this._root && this._root.querySelector(".ovr-row");
    if (!row) return;
    const t = this._t();
    if (!this._config.climate || !this._hass) { row.innerHTML = ""; return; }
    const modeId = this._modeSensorId();
    const mode = modeId ? this._hass.states[modeId] : null;
    const clim = this._hass.states[this._config.climate];
    // attribute names are the backend contract documented in the header
    const temp = (mode && mode.attributes.target) || (clim && clim.attributes.temperature);
    const state = mode ? mode.state : "";
    let main, sub;
    if (state === "timed" && mode.attributes.override_until) {
      const end = new Date(mode.attributes.override_until);
      const hhmm = String(end.getHours()).padStart(2,"0") + ":" + String(end.getMinutes()).padStart(2,"0");
      const mins = Math.max(0, Math.round((end.getTime() - Date.now()) / 60000));
      const rem = mins >= 60 ? Math.floor(mins/60) + "h " + (mins%60) + "m" : mins + "m";
      main = t.manual_until(temp, hhmm);
      sub = t.left_tap_change(rem);
    } else if (state === "manual") {
      const nc = mode.attributes.next_change ? new Date(mode.attributes.next_change) : null;
      const hhmm = nc ? String(nc.getHours()).padStart(2,"0") + ":" + String(nc.getMinutes()).padStart(2,"0") : "";
      main = t.manual_temp_x(temp);
      sub = hhmm ? t.until_next_change(hhmm) : t.tap_for_timer;
    } else {
      main = t.manual_temperature;
      sub = t.override_sub;
    }
    row.innerHTML = '<span class="ovr-icon">\u23f1</span><span class="ovr-text">' + main +
      '<div class="ovr-sub">' + sub + '</div></span><span class="ovr-edit">\u270e</span>';
    if (!row._ovrWired) {
      row._ovrWired = true;
      row.addEventListener("click", () => this._openOverrideDialog());
    }
  }

  _openOverrideDialog() {
    if (!this._hass || !this._config.climate) return;
    const t = this._t();
    // duration positions like the tado timer slider. "next" ends the hold at
    // the next plan change (no duration is sent), -1 is the open-ended hold:
    // sent as 7 days because the backend has no infinity, and a timed override
    // survives plan changes, so it only ends on resume. The "next" position is
    // inserted at its real duration, so sliding passes it in temporal order.
    const modeId = this._modeSensorId();
    const mode = modeId ? this._hass.states[modeId] : null;
    const clim = this._hass.states[this._config.climate];
    const curTemp = (mode && mode.attributes.target) || (clim && clim.attributes.temperature) || 20;
    let ncMin = null;
    if (mode && mode.attributes.next_change) {
      ncMin = Math.max(1, Math.round((new Date(mode.attributes.next_change).getTime() - Date.now()) / 60000));
    }
    const STEPS = [];
    let inserted = false;
    for (const m of [15, 30, 60, 90, 120, 180, 240, 360, 480, 720]) {
      if (!inserted && ncMin !== null && ncMin <= m) { STEPS.push("next"); inserted = true; }
      STEPS.push(m);
    }
    if (!inserted && ncMin !== null) STEPS.push("next");
    STEPS.push(-1);
    // preset the slider at the currently active override: a manual hold sits
    // on "next" (that is exactly its semantic), a timed one snaps to the
    // closest duration, anything longer than the longest duration is the
    // open-ended hold. Without an active override the middle is the default.
    const durOf = (s) => (s === "next" ? ncMin : s);
    let presetIdx;
    if (mode && mode.state === "timed" && mode.attributes.override_until) {
      const remMin = Math.round((new Date(mode.attributes.override_until).getTime() - Date.now()) / 60000);
      if (remMin > 780) {
        presetIdx = STEPS.length - 1;
      } else {
        let best = Infinity;
        presetIdx = 0;
        STEPS.forEach((s, i) => {
          if (s === -1) return;
          const d = Math.abs(durOf(s) - remMin);
          if (d < best) { best = d; presetIdx = i; }
        });
      }
    } else if (mode && mode.state === "manual") {
      presetIdx = STEPS.indexOf("next");
      if (presetIdx === -1) presetIdx = STEPS.indexOf(90);
    } else {
      presetIdx = STEPS.indexOf(90);
    }
    const fmtDur = (mins) => {
      if (mins === -1) return "\u221e";
      if (mins === "next") return "next";  // detailed rendering in paint() below
      if (mins < 60) return mins + "m";
      const h = Math.floor(mins / 60), m = mins % 60;
      return m ? h + "h " + m + "m" : h + "h";
    };
    const backdrop = document.createElement("div");
    backdrop.className = "dlg-backdrop";
    document.body.appendChild(backdrop);
    backdrop.innerHTML = `
      <style>
        .dlg-backdrop { position:fixed; inset:0; background:rgba(0,0,0,0.5); z-index:9999; display:flex; align-items:center; justify-content:center; }
        .dlg { background:var(--card-background-color,#1c1c1c); color:var(--primary-text-color,#fff); border-radius:12px; padding:20px; width:320px; box-shadow:0 8px 30px rgba(0,0,0,0.5); font-family:var(--ha-font-family-body,Roboto,sans-serif); }
        .dlg h3 { margin:0 0 14px; font-size:1.05em; }
        .dlg label { display:block; font-size:0.85em; opacity:0.8; margin:10px 0 3px; }
        .dlg input[type=number] { width:100%; box-sizing:border-box; padding:7px 8px; border-radius:6px; border:1px solid var(--divider-color,#444); background:var(--secondary-background-color,#2a2a2a); color:inherit; font-size:1em; }
        .dlg .row { display:flex; gap:10px; margin-top:18px; }
        .dlg button { flex:1; padding:9px 0; border-radius:7px; border:none; cursor:pointer; font-size:0.95em; }
        .dlg .save { background:var(--primary-color,#03a9f4); color:#fff; }
        .dlg .cancel { background:transparent; color:inherit; border:1px solid var(--divider-color,#555); }
        .err { color:#ff6b6b; font-size:0.85em; margin-top:8px; min-height:1em; }
        .hint { font-size:0.8em; opacity:0.6; margin-top:2px; }
        .ovr-slider { width:100%; margin-top:6px; }
        .ovr-dur { text-align:center; font-size:1.15em; margin-top:10px; }
        .ovr-dur-sub { text-align:center; font-size:0.85em; opacity:0.65; margin-top:2px; min-height:1.2em; }
      </style>
      <div class="dlg">
        <h3>${t.manual_temperature}</h3>
        <label>${t.temperature_label}</label>
        <input type="number" class="ovr-temp" step="0.5" min="${TEMP_MIN}" max="${TEMP_MAX}" value="${curTemp}">
        <div class="ovr-dur"></div>
        <div class="ovr-dur-sub"></div>
        <input type="range" class="ovr-slider" min="0" max="${STEPS.length - 1}" step="1" value="${presetIdx}">
        <div class="hint">${t.override_hint}</div>
        <div class="err"></div>
        <div class="row">
          <button class="cancel">${t.cancel}</button>
          <button class="save">${t.activate}</button>
        </div>
      </div>`;
    const slider = backdrop.querySelector(".ovr-slider");
    const durEl = backdrop.querySelector(".ovr-dur");
    const subEl = backdrop.querySelector(".ovr-dur-sub");
    const paint = () => {
      const mins = STEPS[Number(slider.value)];
      durEl.textContent = fmtDur(mins);
      if (mins === -1) {
        subEl.textContent = t.until_resume;
      } else if (mins === "next") {
        const nc = mode && mode.attributes.next_change ? new Date(mode.attributes.next_change) : null;
        const hm = nc ? String(nc.getHours()).padStart(2,"0") + ":" + String(nc.getMinutes()).padStart(2,"0") : "";
        const ndur = ncMin !== null && ncMin >= 60
          ? Math.floor(ncMin / 60) + "h" + (ncMin % 60 ? " " + (ncMin % 60) + "m" : "")
          : (ncMin !== null ? ncMin + "m" : "");
        durEl.textContent = t.next_in(ndur);
        subEl.textContent = nc ? t.until_next_change_at(hm) : t.until_next_change_bare;
      } else {
        const end = new Date(Date.now() + mins * 60000);
        const hhmm = String(end.getHours()).padStart(2,"0") + ":" + String(end.getMinutes()).padStart(2,"0");
        subEl.textContent = t.until_hhmm(hhmm);
      }
    };
    slider.addEventListener("input", paint);
    paint();
    const onKey = (ev) => {
      if (ev.key !== "Escape") return;
      if (!backdrop.isConnected) { document.removeEventListener("keydown", onKey, true); return; }
      ev.stopPropagation();
      ev.preventDefault();
      backdrop.remove();
      document.removeEventListener("keydown", onKey, true);
    };
    document.addEventListener("keydown", onKey, true);
    backdrop.querySelector(".cancel").addEventListener("click", () => backdrop.remove());
    backdrop.addEventListener("click", (ev) => { if (ev.target === backdrop) backdrop.remove(); });
    backdrop.querySelector(".save").addEventListener("click", async () => {
      const err = backdrop.querySelector(".err");
      const temp = parseFloat(backdrop.querySelector(".ovr-temp").value);
      if (!(temp >= TEMP_MIN && temp <= TEMP_MAX)) { err.textContent = t.temp_between(TEMP_MIN, TEMP_MAX); return; }
      const mins = STEPS[Number(slider.value)];
      const data = {
        entity_id: this._config.climate,
        temperature: temp,
      };
      if (mins === -1) data.duration = 7 * 24 * 3600;
      else if (mins !== "next") data.duration = mins * 60;
      try {
        const svc = (this._config.override_service || "tado_x_matter_pro.set_override").split(".");
        await this._hass.callService(svc[0], svc[1], data);
        backdrop.remove();
      } catch (e) {
        err.textContent = t.failed + (e && e.message ? e.message : e);
      }
    });
  }

  _openDialog(day, block, prefill) {
    const t = this._t();
    const isNew = !block;
    const b = block || Object.assign({from: 600, to: 720, temperature: null, other: {}}, prefill || {});
    const backdrop = document.createElement("div");
    backdrop.className = "dlg-backdrop";
    backdrop.innerHTML = `
      <style>
        .dlg-backdrop { position:fixed; inset:0; background:rgba(0,0,0,0.5); z-index:9999; display:flex; align-items:center; justify-content:center; }
        .dlg { background:var(--card-background-color,#1c1c1c); color:var(--primary-text-color,#fff); border-radius:12px; padding:20px; width:300px; box-shadow:0 8px 30px rgba(0,0,0,0.5); font-family:var(--ha-font-family-body,Roboto,sans-serif); }
        .dlg h3 { margin:0 0 14px; font-size:1.05em; }
        .dlg label { display:block; font-size:0.85em; opacity:0.8; margin:10px 0 3px; }
        .dlg input { width:100%; box-sizing:border-box; padding:7px 8px; border-radius:6px; border:1px solid var(--divider-color,#444); background:var(--secondary-background-color,#2a2a2a); color:inherit; font-size:1em; }
        .dlg .row { display:flex; gap:10px; margin-top:18px; }
        .dlg button { flex:1; padding:9px 0; border-radius:7px; border:none; cursor:pointer; font-size:0.95em; }
        .dlg .save { background:var(--primary-color,#03a9f4); color:#fff; }
        .dlg .cancel { background:transparent; color:inherit; border:1px solid var(--divider-color,#555); }
        .dlg .del { background:#8c2424; color:#fff; flex:0.7; }
        .err { color:#ff6b6b; font-size:0.85em; margin-top:8px; min-height:1em; }
        .hint { font-size:0.8em; opacity:0.6; margin-top:2px; }
        .preset-row { display:flex; gap:6px; margin-top:8px; }
        .preset-btn { flex:1; display:flex; flex-direction:column; align-items:center; gap:1px; padding:6px 2px 4px; border-radius:7px; border:1px solid var(--divider-color,#555); background:transparent; color:inherit; cursor:pointer; font-size:0.72em; }
        .preset-btn:hover { filter:brightness(1.3); }
        .preset-btn.active { background:var(--primary-color,#03a9f4); color:#fff; border-color:transparent; }
        .preset-btn ha-icon { --mdc-icon-size:18px; }
      </style>
      <div class="dlg">
        <h3>${isNew ? t.add_block : t.edit_block} - ${t.days[day]}</h3>
        <label>${t.start}</label>
        <input type="text" inputmode="decimal" maxlength="5" class="in-from" value="${fmtTime(b.from)}">
        <label>${t.end_label}</label>
        <input type="text" inputmode="decimal" maxlength="5" class="in-to" value="${fmtTime(b.to)}">
        <label>${t.temp_input_label}</label>
        <input type="number" class="in-temp" step="0.5" min="${TEMP_OFF}" max="${TEMP_MAX}" placeholder="${t.comfort_placeholder}" value="${b.temperature !== null && b.temperature !== TEMP_OFF ? b.temperature : ""}">
        <div class="preset-row">
          <button type="button" class="preset-btn" data-preset="off"><ha-icon icon="mdi:power"></ha-icon>${t.presets.off}</button>
          <button type="button" class="preset-btn" data-preset="eco"><ha-icon icon="mdi:leaf"></ha-icon>${t.presets.eco}</button>
          <button type="button" class="preset-btn" data-preset="comfort"><ha-icon icon="mdi:sofa"></ha-icon>${t.presets.comfort}</button>
          <button type="button" class="preset-btn" data-preset="boost"><ha-icon icon="mdi:rocket-launch"></ha-icon>${t.presets.boost}</button>
        </div>
        <div class="hint">${t.edge_hint}</div>
        <div class="err"></div>
        <div class="row">
          ${isNew ? "" : '<button class="del">' + t.delete + '</button>'}
          <button class="cancel">${t.cancel}</button>
          <button class="save">${t.save}</button>
        </div>
      </div>`;
    const onKey = (ev) => {
      if (ev.key !== "Escape") return;
      if (!backdrop.isConnected) { document.removeEventListener("keydown", onKey, true); return; }
      ev.stopPropagation();
      ev.preventDefault();
      backdrop.remove();
      document.removeEventListener("keydown", onKey, true);
    };
    document.addEventListener("keydown", onKey, true);
    backdrop.querySelector(".cancel").addEventListener("click", () => backdrop.remove());
    backdrop.addEventListener("click", (ev) => { if (ev.target === backdrop) backdrop.remove(); });
    if (!isNew) backdrop.querySelector(".del").addEventListener("click", () => this._deleteBlock(day, b, backdrop));
    // tado-style off: stepping down at the minimum jumps to 0 (off), stepping
    // up from off jumps back to the minimum. Only exact half-degree steps
    // snap, typed values are left alone for the save-time validation.
    const tempIn = backdrop.querySelector(".in-temp");
    let lastTemp = tempIn.value === "" ? null : parseFloat(tempIn.value);
    tempIn.addEventListener("input", () => {
      presetBtns.forEach(x => x.classList.remove("active"));
      let v = parseFloat(tempIn.value);
      if (tempIn.value !== "" && !Number.isNaN(v) && lastTemp !== null
          && v > TEMP_OFF && v < TEMP_MIN && Math.abs(Math.abs(v - lastTemp) - 0.5) < 1e-9) {
        tempIn.value = v < lastTemp ? String(TEMP_OFF) : String(TEMP_MIN);
        v = parseFloat(tempIn.value);
      }
      lastTemp = tempIn.value === "" || Number.isNaN(v) ? null : v;
    });
    // the preset buttons are an alternative to the input: clicking one clears
    // the field, typing in the field clears the choice (see the listener above)
    const presetBtns = [...backdrop.querySelectorAll(".preset-btn")];
    const initialPreset = PRESETS.includes(b.other && b.other.preset) ? b.other.preset
      : b.temperature === TEMP_OFF ? "off" : null;
    if (initialPreset) {
      const btn = presetBtns.find(x => x.dataset.preset === initialPreset);
      if (btn) btn.classList.add("active");
    }
    presetBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const was = btn.classList.contains("active");
        presetBtns.forEach(x => x.classList.remove("active"));
        if (!was) {
          btn.classList.add("active");
          tempIn.value = "";
          lastTemp = null;
        }
      });
    });
    backdrop.querySelector(".save").addEventListener("click", () => {
      const fv = backdrop.querySelector(".in-from").value;
      const tv = backdrop.querySelector(".in-to").value;
      const tempv = backdrop.querySelector(".in-temp").value;
      const err = backdrop.querySelector(".err");
      if (!fv || !tv) { err.textContent = t.fill_start_end; return; }
      const from = parseTimeInput(fv, false);
      let to = parseTimeInput(tv, true);
      if (from === null || to === null) { err.textContent = t.use_hhmm; return; }
      if (to === 0 && from > 0) to = 1440;
      if (from >= to) { err.textContent = t.end_after_start; return; }
      const presetBtn = backdrop.querySelector(".preset-btn.active");
      const preset = presetBtn ? presetBtn.dataset.preset : null;
      let temperature = null;
      if (!preset && tempv !== "") {
        temperature = Math.round(parseFloat(tempv.replace(",","."))*2)/2;
        if (!(temperature === TEMP_OFF || (temperature >= TEMP_MIN && temperature <= TEMP_MAX))) {
          err.textContent = t.temp_zero_or_between(TEMP_MIN, TEMP_MAX);
          return;
        }
      }
      const other = Object.assign({}, b.other);
      if (preset) other.preset = preset;
      else delete other.preset;
      if (!preset && temperature === TEMP_OFF) {  // a typed or stepped zero spells off
        temperature = null;
        other.preset = "off";
      }
      const nb = {
        from, to,
        temperature,
        other,
      };
      this._saveBlock(day, b, nb, isNew, backdrop, err);
    });
    document.body.appendChild(backdrop);
  }

  _serialize(blocks) {
    return blocks
      .slice().sort((a,b) => a.from - b.from)
      .map(b => {
        const o = {from: toHMS(b.from), to: toHMS(b.to)};
        const data = Object.assign({}, b.other || {});
        if (b.temperature !== null && !Number.isNaN(b.temperature)) data.temperature = b.temperature;
        if (Object.keys(data).length) o.data = data;
        return o;
      });
  }

  _validate(blocks) {
    const s = blocks.slice().sort((a,b) => a.from - b.from);
    for (let i = 0; i < s.length; i++) {
      if (s[i].from >= s[i].to) return this._t().block_ends_before(fmtTime(s[i].from));
      if (i > 0 && s[i].from < s[i-1].to) return this._t().blocks_overlap(fmtTime(s[i].from));
    }
    return null;
  }

  async _saveBlock(day, oldB, newB, isNew, backdrop, errEl) {
    const blocks = this._blocksOf(day).filter(x => !(x.from === oldB.from && x.to === oldB.to));
    // tado-style: an edge pushed into its neighbour shortens that neighbour
    // instead of erroring, and a block the edit completely covers is dropped.
    // Only a block spanning the whole edited block cannot yield; that one
    // still errors in the validation below. Trims only ever shrink blocks,
    // so they cannot create overlaps of their own.
    const drop = [];
    for (const o of blocks) {
      if (o.from < newB.from && o.to > newB.to) continue;
      if (o.from >= newB.from && o.to <= newB.to) { drop.push(o); continue; }
      if (o.from < newB.from && o.to > newB.from) o.to = newB.from;
      else if (o.from < newB.to && o.to > newB.to) o.from = newB.to;
    }
    const kept = blocks.filter(o => !drop.includes(o));
    kept.push(newB);
    const invalid = this._validate(kept);
    if (invalid) { errEl.textContent = invalid; return; }
    await this._write(day, this._serialize(kept), errEl, backdrop);
  }

  async _deleteBlock(day, b, backdrop) {
    const blocks = this._blocksOf(day).filter(x => !(x.from === b.from && x.to === b.to));
    const errEl = backdrop.querySelector(".err");
    await this._write(day, this._serialize(blocks), errEl, backdrop);
  }

  async _pasteDay(day) {
    // paste replaces the whole day, so the copied blocks cannot overlap
    // anything; their own validity was proven when they were copied
    await this._write(day, this._serialize(copyBlocks(dayClipboard.blocks)), null, null);
  }

  async _pasteAllDays() {
    const payload = {type:"schedule/update", schedule_id: this._item.id, name: this._item.name};
    for (const d of DAYS) payload[d] = this._serialize(copyBlocks(dayClipboard.blocks));
    if (this._item.icon) payload.icon = this._item.icon;
    try {
      await this._hass.connection.sendMessagePromise(payload);
      this._loaded = false;
      await this._load();
    } catch (e) {
      console.error("[HEATING-SCHEDULE] paste-all failed", e);
    }
  }

  async _write(day, dayBlocks, errEl, backdrop) {
    const payload = {type:"schedule/update", schedule_id: this._item.id, name: this._item.name};
    for (const d of DAYS) payload[d] = d === day ? dayBlocks : this._serialize(this._blocksOf(d));
    if (this._item.icon) payload.icon = this._item.icon;
    try {
      await this._hass.connection.sendMessagePromise(payload);
      if (backdrop) backdrop.remove();
      this._loaded = false;
      await this._load();
    } catch (e) {
      console.error("[HEATING-SCHEDULE] save failed", e);
      if (errEl) errEl.textContent = this._t().save_failed + (e.message || e);
    }
  }

  getCardSize() { return 7; }
}

customElements.define("heating-schedule-editor", HeatingScheduleEditor);
window.customCards = window.customCards || [];
window.customCards.push({
  type: "heating-schedule-editor",
  name: "Heating Schedule Editor",
  description: "tado-style week editor for schedule helpers with per-block temperature",
});
