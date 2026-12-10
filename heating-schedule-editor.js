// heating-schedule-editor: tado-style week editor for HA schedule helpers
// with per-block temperature (data.temperature). Vanilla JS, offline capable.
// Config: {
//   schedule: schedule.heizung_wohnzimmer,   // required, the schedule entity
//   title?: "...",                           // optional card title
//   eco_entity?: number.xxx_eco_temperature, // optional, labels the gaps
//   resume_button?: button.xxx_resume_schedule, // optional, shows a resume button
// }
const DAYS = ["monday","tuesday","wednesday","thursday","friday","saturday","sunday"];
const DAY_LABELS = {monday:"Monday",tuesday:"Tuesday",wednesday:"Wednesday",thursday:"Thursday",friday:"Friday",saturday:"Saturday",sunday:"Sunday"};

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
          .resume-btn { display:flex; align-items:center; gap:6px; color: var(--primary-color); cursor:pointer; font-size: 0.85em; border:1px solid var(--primary-color); background:none; padding:4px 10px; border-radius:14px; }
          .resume-btn:hover { background: rgba(var(--rgb-primary-color,3,169,244),0.12); }
          .resume-btn ha-icon { --mdc-icon-size: 16px; }
          .day { margin-bottom: 6px; border-radius: 8px; padding: 6px 8px 8px; background: var(--secondary-background-color, rgba(127,127,127,0.08)); }
          .day-head { display:flex; justify-content:space-between; align-items:center; cursor:pointer; user-select:none; }
          .day-name { font-weight:500; }
          .add-btn { color: var(--primary-color); cursor:pointer; font-size: 0.85em; border:none; background:none; padding:2px 4px; }
          .add-btn:hover { text-decoration: underline; }
          .bar { position:relative; height:26px; margin-top:6px; background: var(--divider-color,#3a3a3a); border-radius:5px; overflow:hidden; }
          .block { position:absolute; top:0; height:100%; cursor:pointer; display:flex; align-items:center; justify-content:center;
                   font-size:0.8em; color:#fff; background:#2e7d82; border-right:1px solid rgba(0,0,0,0.35); box-sizing:border-box; min-width:2px; }
          .block:hover { filter:brightness(1.25); }
          .block.warm { background:#b26a00; }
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
        </style>
        <ha-card><div class="card-head"><div class="card-title"></div><div class="resume-slot"></div></div><div class="week"></div></ha-card>`;
    }
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._loaded) this._load();
    this._renderResume();
  }

  connectedCallback() { if (this._hass && !this._loaded) this._load(); }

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
    if (!this._root) return;
    const slot = this._root.querySelector(".resume-slot");
    if (!slot || slot.childElementCount) return;
    if (!this._config.resume_button) return;
    const st = this._hass && this._hass.states[this._config.resume_button];
    const btn = document.createElement("button");
    btn.className = "resume-btn";
    btn.innerHTML = '<ha-icon icon="mdi:calendar-sync"></ha-icon><span>Resume schedule</span>';
    btn.title = st && st.state !== "unknown"
      ? "Last used: " + st.state
      : "Back to the schedule (ends manual changes)";
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this._hass.callService("button", "press", {entity_id: this._config.resume_button});
    });
    slot.appendChild(btn);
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
      head.innerHTML = '<span class="day-name">' + DAY_LABELS[day] + '</span>';
      const addBtn = document.createElement("button");
      addBtn.className = "add-btn";
      addBtn.textContent = "Add time block";
      addBtn.addEventListener("click", (ev) => { ev.stopPropagation(); this._openDialog(day, null); });
      head.appendChild(addBtn);
      head.addEventListener("click", () => div.classList.toggle("open"));
      div.appendChild(head);

      const bar = document.createElement("div");
      bar.className = "bar";
      for (const b of blocks) {
        const seg = document.createElement("div");
        seg.className = "block" + (b.temperature !== null && b.temperature >= 19 ? " warm" : "");
        seg.style.left = (b.from / 1440 * 100) + "%";
        seg.style.width = ((b.to - b.from) / 1440 * 100) + "%";
        seg.textContent = b.temperature !== null && (b.to - b.from) >= 120 ? String(b.temperature) + "°" : "";
        seg.title = fmtTime(b.from) + " - " + fmtTime(b.to) + (b.temperature !== null ? " | " + b.temperature + "°C" : " | comfort");
        seg.addEventListener("click", () => this._openDialog(day, b));
        bar.appendChild(seg);
      }
      // gaps shown as dimmed eco segments (tado style); clicking one creates a block
      const ecoSt = this._config.eco_entity && this._hass ? this._hass.states[this._config.eco_entity] : null;
      const ecoLbl = ecoSt ? String(parseFloat(ecoSt.state)) + "°" : "Eco";
      const ecoTitle = ecoSt ? "Eco " + parseFloat(ecoSt.state) + "°C (no active block)" : "Eco (no active block)";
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
        g.title = fmtTime(gf) + " - " + fmtTime(gt) + " | " + ecoTitle + " - click to schedule";
        g.addEventListener("click", () => this._openDialog(day, null, {from: gf, to: gt}));
        bar.appendChild(g);
      }
      div.appendChild(bar);

      const list = document.createElement("div");
      list.className = "blocklist";
      for (const b of blocks) {
        const row = document.createElement("div");
        row.className = "bl-row";
        const lbl = document.createElement("span");
        lbl.textContent = fmtTime(b.from) + " - " + fmtTime(b.to);
        const temp = document.createElement("span");
        temp.className = "bl-temp";
        temp.textContent = b.temperature !== null ? String(b.temperature) + "°" : "comfort";
        row.appendChild(lbl); row.appendChild(temp);
        row.addEventListener("click", () => this._openDialog(day, b));
        list.appendChild(row);
      }
      div.appendChild(list);
      week.appendChild(div);
    }
    this._renderResume();
  }

  _openDialog(day, block, prefill) {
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
      </style>
      <div class="dlg">
        <h3>${isNew ? "Add time block" : "Edit time block"} - ${DAY_LABELS[day]}</h3>
        <label>Start</label>
        <input type="time" class="in-from" value="${fmtTime(b.from)}">
        <label>End</label>
        <input type="time" class="in-to" value="${fmtTime(b.to)}">
        <label>Temperature in °C (empty = room comfort temperature)</label>
        <input type="number" class="in-temp" step="0.5" min="5" max="30" placeholder="comfort" value="${b.temperature !== null ? b.temperature : ""}">
        <div class="hint">Note: blocks must not overlap.</div>
        <div class="err"></div>
        <div class="row">
          ${isNew ? "" : '<button class="del">Delete</button>'}
          <button class="cancel">Cancel</button>
          <button class="save">Save</button>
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
    backdrop.querySelector(".save").addEventListener("click", () => {
      const fv = backdrop.querySelector(".in-from").value;
      const tv = backdrop.querySelector(".in-to").value;
      const tempv = backdrop.querySelector(".in-temp").value;
      const err = backdrop.querySelector(".err");
      if (!fv || !tv) { err.textContent = "Please fill in start and end."; return; }
      const fp = fv.split(":").map(Number), tp = tv.split(":").map(Number);
      let from = fp[0]*60 + fp[1], to = tp[0]*60 + tp[1];
      if (to === 0 && from > 0) to = 1440;
      if (from >= to) { err.textContent = "End must be after start (24:00 = end of day)."; return; }
      const nb = {
        from, to,
        temperature: tempv === "" ? null : Math.round(parseFloat(tempv.replace(",","."))*2)/2,
        other: b.other || {},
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
      if (s[i].from >= s[i].to) return "Block " + fmtTime(s[i].from) + " ends before it starts.";
      if (i > 0 && s[i].from < s[i-1].to) return "Blocks overlap at " + fmtTime(s[i].from) + ".";
    }
    return null;
  }

  async _saveBlock(day, oldB, newB, isNew, backdrop, errEl) {
    const blocks = this._blocksOf(day).filter(x => !(x.from === oldB.from && x.to === oldB.to));
    if (isNew || !oldB || (newB.from !== oldB.from || newB.to !== oldB.to || newB.temperature !== oldB.temperature)) {
      if (!(newB.from === oldB.from && newB.to === oldB.to && isNew === false)) blocks.push(newB);
      else blocks.push(newB);
    }
    const invalid = this._validate(blocks);
    if (invalid) { errEl.textContent = invalid; return; }
    await this._write(day, this._serialize(blocks), errEl, backdrop);
  }

  async _deleteBlock(day, b, backdrop) {
    const blocks = this._blocksOf(day).filter(x => !(x.from === b.from && x.to === b.to));
    const errEl = backdrop.querySelector(".err");
    await this._write(day, this._serialize(blocks), errEl, backdrop);
  }

  async _write(day, dayBlocks, errEl, backdrop) {
    const payload = {type:"schedule/update", schedule_id: this._item.id, name: this._item.name};
    for (const d of DAYS) payload[d] = d === day ? dayBlocks : this._serialize(this._blocksOf(d));
    if (this._item.icon) payload.icon = this._item.icon;
    try {
      await this._hass.connection.sendMessagePromise(payload);
      backdrop.remove();
      this._loaded = false;
      await this._load();
    } catch (e) {
      console.error("[HEATING-SCHEDULE] save failed", e);
      errEl.textContent = "Save failed: " + (e.message || e);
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
