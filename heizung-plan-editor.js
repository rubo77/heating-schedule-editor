// Heizung-Plan-Editor: tado-artiger Wocheneditor fuer HA schedule-Helfer
// mit Temperatur pro Zeitblock (data.temperature). Vanilla JS, offline-faehig.
// Config: { schedule: schedule.heizung_wohnzimmer, title?: "..." }
const DAYS = ["monday","tuesday","wednesday","thursday","friday","saturday","sunday"];
const DAY_LABELS = {monday:"Montag",tuesday:"Dienstag",wednesday:"Mittwoch",thursday:"Donnerstag",friday:"Freitag",saturday:"Samstag",sunday:"Sonntag"};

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

class HeizungPlanEditor extends HTMLElement {
  setConfig(config) {
    if (!config.schedule) throw new Error("schedule fehlt in der Card-Config");
    this._config = config;
    if (!this._root) {
      this._root = this.attachShadow({mode:"open"});
      this._root.innerHTML = `
        <style>
          :host { display:block; }
          ha-card { padding: 12px 16px; }
          .card-title { font-size: 1.1em; font-weight: 500; padding: 4px 0 10px; }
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
        <ha-card><div class="card-title"></div><div class="week"></div></ha-card>`;
    }
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._loaded) this._load();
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
      console.error("[HEIZUNG-PLAN] load failed", e);
      this._loaded = false;
    }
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
      addBtn.textContent = "Zeitblock hinzufuegen";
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
        seg.textContent = b.temperature !== null && (b.to - b.from) >= 120 ? String(b.temperature).replace(".",",") + "°" : "";
        seg.title = fmtTime(b.from) + " - " + fmtTime(b.to) + (b.temperature !== null ? " | " + b.temperature + "°C" : " | Komfort");
        seg.addEventListener("click", () => this._openDialog(day, b));
        bar.appendChild(seg);
      }
      // luecken als eco-segmente sichtbar machen (tado-artig), klick = block anlegen
      const ecoSt = this._config.eco_entity && this._hass ? this._hass.states[this._config.eco_entity] : null;
      const ecoLbl = ecoSt ? String(parseFloat(ecoSt.state)).replace(".",",") + "°" : "Eco";
      const ecoTitle = ecoSt ? "Eco " + parseFloat(ecoSt.state) + "°C (kein Block aktiv)" : "Eco (kein Block aktiv)";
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
        g.title = fmtTime(gf) + " - " + fmtTime(gt) + " | " + ecoTitle + " - klicken zum Belegen";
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
        temp.textContent = b.temperature !== null ? String(b.temperature).replace(".",",") + "°" : "Komfort";
        row.appendChild(lbl); row.appendChild(temp);
        row.addEventListener("click", () => this._openDialog(day, b));
        list.appendChild(row);
      }
      div.appendChild(list);
      week.appendChild(div);
    }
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
        <h3>${isNew ? "Zeitblock hinzufuegen" : "Zeitblock bearbeiten"} - ${DAY_LABELS[day]}</h3>
        <label>Start</label>
        <input type="time" class="in-from" value="${fmtTime(b.from)}">
        <label>Ende</label>
        <input type="time" class="in-to" value="${fmtTime(b.to)}">
        <label>Temperatur in °C (leer = Raum-Komforttemperatur)</label>
        <input type="number" class="in-temp" step="0.5" min="5" max="30" placeholder="Komfort" value="${b.temperature !== null ? b.temperature : ""}">
        <div class="hint">Hinweis: Bloecke duerfen sich nicht ueberlappen.</div>
        <div class="err"></div>
        <div class="row">
          ${isNew ? "" : '<button class="del">Loeschen</button>'}
          <button class="cancel">Abbrechen</button>
          <button class="save">Speichern</button>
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
      if (!fv || !tv) { err.textContent = "Start und Ende bitte ausfuellen."; return; }
      const fp = fv.split(":").map(Number), tp = tv.split(":").map(Number);
      let from = fp[0]*60 + fp[1], to = tp[0]*60 + tp[1];
      if (to === 0 && from > 0) to = 1440;
      if (from >= to) { err.textContent = "Ende muss nach dem Start liegen (24:00 = Tagesende)."; return; }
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
      if (s[i].from >= s[i].to) return "Block " + fmtTime(s[i].from) + " hat Ende vor Start.";
      if (i > 0 && s[i].from < s[i-1].to) return "Bloecke ueberlappen sich um " + fmtTime(s[i].from) + ".";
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
      console.error("[HEIZUNG-PLAN] save failed", e);
      errEl.textContent = "Speichern fehlgeschlagen: " + (e.message || e);
    }
  }

  getCardSize() { return 7; }
}

customElements.define("heizung-plan-editor", HeizungPlanEditor);
window.customCards = window.customCards || [];
window.customCards.push({
  type: "heizung-plan-editor",
  name: "Heizung Plan-Editor",
  description: "tado-artiger Wocheneditor fuer schedule-Helfer mit Temperatur pro Zeitblock",
});
