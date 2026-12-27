// heating-rooms-overview: a tado-style home view for the heating rooms.
// One card rendering the whole overview: the quick actions for all rooms on
// top, then a grid of room tiles. A tile shows the room's humidity badge, the
// current temperature large, its name and what it is doing; its background
// color follows the setpoint on a cold-to-hot scale, exactly like tado's
// home screen. Tapping a tile navigates to the room's tab.
//
// Config:
//   type: custom:heating-rooms-overview
//   domain: tado_x_matter_pro    # integration the resume/boost services belong to
//   rooms:
//     - entity: climate.living_room_heating
//       name: Living room
//       icon: mdi:sofa           # optional, falls back to mdi:radiator
//       path: /heating/living_room   # where a tap navigates (optional)

const TEXTS = {
  en: {
    off_all: "Switch off",
    resume_all: "Resume schedule",
    boost_all: "Heat to the max",
    all_rooms: "All rooms",
    off: "Off",
    heating_to: "Heating to",
    set_to: "Set to",
    offline: "Connection lost",
    heating_now: "Currently heating",
    comfort: "Comfort",
    modes: {
      schedule: "Schedule",
      eco: "Eco",
      manual: "Manual",
      timed: "Timed",
      boost: "Boost",
      window: "Window",
      waiting: "Waiting",
      off: "Off",
      frost: "Frost protection",
    },
  },
  de: {
    off_all: "Ausschalten",
    resume_all: "Zeitplan fortsetzen",
    boost_all: "Maximal heizen",
    all_rooms: "Alle Räume",
    off: "Aus",
    heating_to: "Heizt auf",
    set_to: "Eingestellt auf",
    offline: "Verbindung verloren",
    heating_now: "Heizt gerade",
    comfort: "Komfort",
    modes: {
      schedule: "Zeitplan",
      eco: "Eco",
      manual: "Manuell",
      timed: "Befristet",
      boost: "Boost",
      window: "Fenster",
      waiting: "Wartet",
      off: "Aus",
      frost: "Frostschutz",
    },
  },
};

// tado's tile color is the setpoint on a cold-to-hot scale: frost blue-teal,
// comfort green, warm amber, hot red. Off rooms are grey.
// Anchors measured against tado's home screen: 7C teal, 18C green, 20C amber,
// 22C orange. Piecewise linear between them, clamped outside.
const COLOR_ANCHORS = [
  [5, 185],
  [16, 150],
  [18, 140],
  [20, 50],
  [22, 35],
  [24, 20],
  [28, 0],
];

function tileColor(setpoint) {
  if (setpoint === null || setpoint === undefined) return "hsl(0, 0%, 22%)";
  let hue = COLOR_ANCHORS[COLOR_ANCHORS.length - 1][1];
  if (setpoint <= COLOR_ANCHORS[0][0]) {
    hue = COLOR_ANCHORS[0][1];
  } else {
    for (let i = 1; i < COLOR_ANCHORS.length; i += 1) {
      const [t1, h1] = COLOR_ANCHORS[i - 1];
      const [t2, h2] = COLOR_ANCHORS[i];
      if (setpoint <= t2) {
        hue = h1 + ((h2 - h1) * (setpoint - t1)) / (t2 - t1);
        break;
      }
    }
  }
  return `hsl(${hue}, 45%, 30%)`;
}

function fmtTemp(value) {
  if (value === null || value === undefined) return "";
  return String(Math.round(value * 10) / 10).replace(".", ",");
}

// Absolute humidity in g/m³ from temperature and relative humidity (Magnus).
// Typical rooms sit between 5 and 15 g/m³.
function absHumidity(temperature, humidity) {
  if (temperature === null || temperature === undefined) return null;
  if (humidity === null || humidity === undefined) return null;
  const sat = 6.112 * Math.exp((17.62 * temperature) / (243.12 + temperature));
  return (216.7 * sat * (humidity / 100)) / (273.15 + temperature);
}

class HeatingRoomsOverview extends HTMLElement {
  setConfig(config) {
    this._config = config || {};
    this._rooms = (this._config.rooms || []).slice();
    this._domain = this._config.domain || "tado_x_matter_pro";
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  _texts() {
    const lang = (this._hass && this._hass.language) || "en";
    return TEXTS[lang] || TEXTS.en;
  }

  // The status names where the target comes from: the engine's mode, in the
  // integration's own words. Only a manual setting says "set to"; everything else
  // names its source. A fire icon says the room is actually calling for heat.
  _statusLine(stateObj, t) {
    if (!stateObj) return "";
    const attrs = stateObj.attributes;
    const target = attrs.temperature;
    const degree = target !== null && target !== undefined ? ` ${fmtTemp(target)}°` : "";
    const fire =
      attrs.hvac_action === "heating"
        ? `<span class="firewrap" title="${t.heating_now}"><ha-icon class="fire" icon="mdi:fire"></ha-icon></span>`
        : "";
    const mode = attrs.mode;
    const preset = attrs.preset_mode;
    if (stateObj.state === "off" || mode === "off") return `${fire}${t.modes.off}`;
    if (!mode) {
      // a backend older than the mode attribute: the legacy generic lines
      if (attrs.hvac_action === "heating") return `${t.heating_to}${degree}`;
      return `${t.set_to}${degree}`;
    }
    if (mode === "window" || mode === "waiting") return `${fire}${t.modes[mode]}`;
    const held = mode === "manual" || mode === "timed";
    if (held && (!preset || preset === "none")) return `${fire}${t.set_to}${degree}`;
    const key = held ? preset : mode;
    const label = key === "comfort" ? t.comfort : t.modes[key] || t.modes.schedule;
    return `${fire}${label}:${degree}`;
  }

  _render() {
    if (!this._hass || !this._rooms) return;
    const t = this._texts();
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });

    const tiles = this._rooms
      .map((room) => {
        const stateObj = this._hass.states[room.entity];
        if (!stateObj) return "";
        const attrs = stateObj.attributes;
        const isOff = stateObj.state === "off";
        const current = attrs.current_temperature;
        const humidity = attrs.current_humidity;
        const color = tileColor(isOff ? null : attrs.temperature);
        const tempText = fmtTemp(current);
        // Never loaded beats lost contact: while the mesh warms up after a restart the
        // thermostats are unavailable too, and that must not flash a false alarm.
        const offline =
          tempText !== "" &&
          Array.isArray(attrs.unavailable_thermostats) &&
          attrs.unavailable_thermostats.length > 0;
        const tempHtml = tempText
          ? `${tempText}<span class="deg">°</span>`
          : '<div class="loading" aria-hidden="true"><span></span><span></span><span></span></div>';
        const status = offline
          ? `<span class="offline"><ha-icon icon="mdi:signal-off"></ha-icon>${t.offline}</span>`
          : this._statusLine(stateObj, t);
        const icon = room.icon || "mdi:radiator";
        const humBadge =
          humidity !== null && humidity !== undefined
            ? `<span class="hum"><ha-icon icon="mdi:water-percent"></ha-icon>${Math.round(humidity)}%</span>`
            : "";
        const abs = absHumidity(current, humidity);
        const absBadge =
          abs !== null ? `<span class="abshum">${fmtTemp(Math.round(abs * 10) / 10)} g/m³</span>` : "";
        const power = isOff
          ? '<ha-icon class="power" icon="mdi:power"></ha-icon>'
          : "";
        return `
          <div class="tile" data-entity="${room.entity}" style="background:${color}">
            ${humBadge}
            ${absBadge}
            ${power}
            <div class="temp${offline ? " stale" : ""}">${tempHtml}</div>
            <div class="roomname"><ha-icon class="roomicon" icon="${icon}"></ha-icon>${room.name || attrs.friendly_name || room.entity}</div>
            <div class="status">${status}</div>
          </div>`;
      })
      .join("");

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; padding: 16px 0 0 16px; }
        .actions { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-bottom: 14px; }
        .action {
          display: flex; align-items: center; gap: 10px; padding: 12px 14px;
          background: var(--secondary-background-color, #2b2b2b); border-radius: 14px;
          cursor: pointer; color: var(--primary-color, #ff9d5c); border: none; text-align: left;
        }
        .action ha-icon { --mdc-icon-size: 26px; flex: none; }
        .action .alabel { font-size: 14px; font-weight: 500; line-height: 1.2; }
        .action .asub { font-size: 12px; opacity: 0.7; color: var(--primary-text-color, #fff); }
        .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; }
        .tile {
          position: relative; border-radius: 16px; padding: 14px; min-height: 120px;
          cursor: pointer; color: #e8f0ec; overflow: hidden;
        }
        .hum {
          position: absolute; top: 10px; left: 10px; font-size: 12px;
          background: rgba(0, 0, 0, 0.25); border-radius: 10px; padding: 2px 8px;
          display: inline-flex; align-items: center; gap: 3px;
        }
        .hum ha-icon { --mdc-icon-size: 13px; }
        .abshum {
          position: absolute; top: 10px; right: 10px; font-size: 11px; opacity: 0.8;
          background: rgba(0, 0, 0, 0.25); border-radius: 10px; padding: 2px 7px;
        }
        /* below the absolute-humidity badge, not overlapping it */
        .power { position: absolute; top: 36px; right: 14px; --mdc-icon-size: 42px; opacity: 0.35; }
        .temp { font-size: 44px; font-weight: 300; line-height: 1.1; margin-top: 26px; }
        .temp.stale { opacity: 0.55; }
        .loading { display: inline-flex; gap: 9px; align-items: center; height: 48px; }
        .loading span {
          width: 10px; height: 10px; border-radius: 50%;
          background: rgba(255, 255, 255, 0.8);
          animation: tile-pulse 1.2s infinite ease-in-out;
        }
        .loading span:nth-child(2) { animation-delay: 0.2s; }
        .loading span:nth-child(3) { animation-delay: 0.4s; }
        @keyframes tile-pulse {
          0%, 100% { opacity: 0.2; transform: scale(0.75); }
          50% { opacity: 1; transform: scale(1); }
        }
        @media (prefers-reduced-motion: reduce) {
          .loading span { animation: none; opacity: 0.6; }
        }
        .offline { display: inline-flex; align-items: center; gap: 4px; font-weight: 600; }
        .offline ha-icon { --mdc-icon-size: 15px; }
        .firewrap { display: inline-flex; flex: none; cursor: help; }
        .fire { --mdc-icon-size: 15px; }
        .deg { font-size: 22px; vertical-align: super; }
        /* the icon anchors to the first line: centered, it would slide between the
           lines when a long room name wraps (flex-start + half the line-height offset) */
        .roomname { font-size: 15px; font-weight: 500; margin-top: 6px; display: flex; align-items: flex-start; gap: 5px; overflow-wrap: break-word; min-width: 0; }
        .roomicon { --mdc-icon-size: 16px; opacity: 0.8; flex: none; margin-top: -2px; }
        /* align to the first line, not the middle: when the text wraps, a
           centered icon would slide into no man's land between the lines */
        .status {
          display: flex; align-items: flex-start; flex-wrap: wrap; column-gap: 3px;
          font-size: 12.5px; opacity: 0.85; margin-top: 2px;
        }
      </style>
      <div class="actions">
        <button class="action" data-action="off">
          <ha-icon icon="mdi:power"></ha-icon>
          <span><div class="alabel">${t.off_all}</div><div class="asub">${t.all_rooms}</div></span>
        </button>
        <button class="action" data-action="resume">
          <ha-icon icon="mdi:calendar-sync"></ha-icon>
          <span><div class="alabel">${t.resume_all}</div><div class="asub">${t.all_rooms}</div></span>
        </button>
        <button class="action" data-action="boost">
          <ha-icon icon="mdi:rocket-launch"></ha-icon>
          <span><div class="alabel">${t.boost_all}</div><div class="asub">${t.all_rooms}</div></span>
        </button>
      </div>
      <div class="tiles">${tiles}</div>`;

    // A single long word (Fussbodenheizung) cannot wrap at a space; shrinking
    // the font until it fits beats clipping or a mid-word break. Names with
    // spaces wrap onto two lines on purpose and stay full size. Measured per
    // render, so every tile width and zoom level fits itself.
    this.shadowRoot.querySelectorAll(".roomname").forEach((el) => {
      if (el.textContent.trim().includes(" ")) return;
      el.style.whiteSpace = "nowrap";
      let size = 15;
      while (el.scrollWidth > el.clientWidth && size > 10) {
        size -= 0.5;
        el.style.fontSize = `${size}px`;
      }
      el.style.whiteSpace = "";
    });

    this.shadowRoot.querySelectorAll(".tile").forEach((tile) => {
      tile.addEventListener("click", () => {
        const room = this._rooms.find((r) => r.entity === tile.dataset.entity);
        if (room && room.path) {
          // the strategy does not know the dashboard's url path, but the
          // current address does: swap its last segment for the room's tab
          const parts = location.pathname.split("/").filter(Boolean);
          const base = parts.length > 1 ? parts.slice(0, -1).join("/") : parts.join("/");
          history.pushState(null, "", `/${base}/${room.path}`);
          window.dispatchEvent(new Event("location-changed"));
        } else {
          tile.dispatchEvent(
            new CustomEvent("hass-more-info", {
              bubbles: true,
              composed: true,
              detail: { entityId: tile.dataset.entity },
            })
          );
        }
      });
    });

    this.shadowRoot.querySelectorAll(".action").forEach((btn) => {
      btn.addEventListener("click", () => {
        const entities = this._rooms.map((r) => r.entity);
        if (!entities.length) return;
        const action = btn.dataset.action;
        if (action === "off") {
          this._hass.callService("climate", "set_hvac_mode", {
            entity_id: entities,
            hvac_mode: "off",
          });
        } else if (action === "resume") {
          this._hass.callService(this._domain, "resume_schedule", { entity_id: entities });
        } else if (action === "boost") {
          this._hass.callService(this._domain, "boost", { entity_id: entities });
        }
      });
    });
  }
}

customElements.define("heating-rooms-overview", HeatingRoomsOverview);

window.customCards = window.customCards || [];
window.customCards.push({
  type: "heating-rooms-overview",
  name: "Heating rooms overview",
  description: "tado-style home view: quick actions for all rooms and a tile per room.",
});
