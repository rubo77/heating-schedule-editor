// heating-rooms-strategy: a Lovelace dashboard strategy that generates one
// view per heating room, wired to the heating-schedule-editor card.
//
// Rooms are the room devices of tado-x-matter-pro (or any integration whose
// per-room devices carry a climate plus the known translation keys). A new
// thermostat commissioned over Matter shows up here by itself: the backend
// provisions its room, this strategy adds its tab.
//
// Usage - the whole dashboard config is:
//
//   strategy:
//     type: custom:heating-rooms
//   title: Heating
//
// Options (all optional, inside the strategy key):
//   domain: tado_x_matter_pro   # integration domain the room devices belong to
//   title: Heating              # view title fallback is never needed; rooms name themselves
//
// If a room's schedule helper does not exist yet (the room follows
// schedule.<room name> by convention), the strategy creates it once, as the
// admin who opens the dashboard: server-side Home Assistant offers no way to
// create helpers, the websocket API is the only path. Until it exists the
// room behaves as with an empty schedule (eco everywhere), so nothing heats
// wrongly in between.

const DEFAULT_DOMAIN = "tado_x_matter_pro";

// translation keys of the room device's entities, as the integration sets them
const KEY_CLIMATE_COMFORT = "comfort_temperature";
const KEY_NUMBER_ECO = "eco_temperature";
const KEY_BUTTON_RESUME = "resume";
const KEY_SENSOR_MODE = "mode";

// Creations in flight: generate() runs again on every registry change, and two
// overlapping runs must not create the same helper twice.
const creating = new Set();

// Tab icons by room name, German and English keywords. Each rule lists its
// icons in preference order; the variants exist so that two rooms of the same
// kind still get distinguishable icons before true duplicates happen.
const ICON_RULES = [
  [/fussboden|fußboden|\bfb\b|floor/, ["mdi:heating-coil"]],
  [
    /hamster|haustier|\bpet|hund|dog|katze|\bcat|meerschwein|guinea|maus|mouse|ratte|\brat|vogel|bird|kaninchen|rabbit|hase|bunny|schildkr|turtle|fisch|fish|nager|rodent|\btier/,
    ["mdi:paw", "mdi:paw-outline", "mdi:dog", "mdi:cat", "mdi:rabbit", "mdi:dog-side", "mdi:rodent"],
  ],
  [/schlaf|bed/, ["mdi:bed", "mdi:bed-double", "mdi:bed-single", "mdi:bed-king", "mdi:bed-queen", "mdi:bed-outline", "mdi:bed-empty"]],
  [/wohn|living|lounge|sofa/, ["mdi:sofa", "mdi:sofa-single", "mdi:sofa-outline"]],
  [/wintergarten|greenhouse|conservatory|gewachshaus|gewächshaus/, ["mdi:greenhouse", "mdi:flower", "mdi:flower-outline"]],
  [/bad|bath|dusch|shower|\bwc\b|toilet/, ["mdi:shower", "mdi:bathtub", "mdi:shower-head", "mdi:toilet"]],
  [/k[uü]ch|kuech|koch|kitchen/, ["mdi:silverware-fork-knife", "mdi:stove", "mdi:pot-steam", "mdi:fridge"]],
  [/kind|kid|child|baby/, ["mdi:teddy-bear", "mdi:human-child", "mdi:baby-carriage"]],
  [/arbeit|office|b[uü]ro|buero|study/, ["mdi:desk", "mdi:office-building", "mdi:laptop", "mdi:chair-rolling"]],
  [/garage/, ["mdi:garage", "mdi:garage-open"]],
  [/dach|attic|loft/, ["mdi:home-roof"]],
  [/keller|basement|cellar/, ["mdi:stairs-down", "mdi:stairs", "mdi:stairs-up"]],
  [/fitness|gym/, ["mdi:dumbbell"]],
  [/biblio|b[uü]cher|buecher|library/, ["mdi:bookshelf"]],
  [/pool|schwimm/, ["mdi:pool"]],
  [/tv|fernseh|media/, ["mdi:television"]],
  [/flur|hallway|corridor|diele/, ["mdi:door-closed"]],
  [/ankleide|wardrobe|kleider/, ["mdi:wardrobe", "mdi:wardrobe-outline"]],
];

// heating-themed fallback icons for rooms no rule matches; the hash-based
// walking below keeps their assignment stable across reloads
const ICON_POOL = [
  "mdi:radiator",
  "mdi:heat-pump",
  "mdi:heat-pump-outline",
  "mdi:heat-wave",
  "mdi:water-boiler",
  "mdi:thermometer-lines",
  "mdi:thermostat",
  "mdi:hvac",
  "mdi:fireplace",
  "mdi:fire",
  "mdi:thermometer",
  "mdi:water-pump",
  "mdi:fan",
];

function hashString(text) {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}

// Assign each room an icon: the first unused icon of its matching rule, else a
// fallback icon nothing else uses. Duplicates only happen once every candidate
// is taken; the assignment is stable because the walk starts at a hash of the
// device id instead of a random position.
function assignIcons(rooms) {
  const used = new Map(); // icon -> count
  for (const room of rooms) {
    const lower = room.title.toLowerCase();
    const rule = ICON_RULES.find(([re]) => re.test(lower));
    // rule icons in preference order first, then the fallback pool rotated by
    // a hash of the device id - stable across reloads, spread across the pool
    const start = hashString(room.device.id) % ICON_POOL.length;
    const poolOrdered = ICON_POOL.slice(start).concat(ICON_POOL.slice(0, start));
    const candidates = (rule ? rule[1] : []).concat(poolOrdered);
    const icon = candidates.find((cand) => !used.has(cand)) || candidates[0];
    used.set(icon, (used.get(icon) || 0) + 1);
    room.icon = icon;
  }
  // number duplicated icons in their tab titles, the first one included -
  // Lovelace cannot badge tab icons, so the number rides in the title
  for (const room of rooms) {
    if ((used.get(room.icon) || 0) < 2) continue;
    const same = rooms.filter((r) => r.icon === room.icon);
    room.displayTitle = `${room.title} ${same.indexOf(room) + 1}`;
  }
}

function slugifyPath(text) {
  // url-safe path segment; collisions are deduplicated by the caller
  const slug = String(text || "")
    .normalize("NFKD")
    .replace(/ß/g, "ss")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return slug || "room";
}

function deviceIsRoom(device, domain) {
  const ids = device.identifiers || [];
  return ids.some((pair) => pair[0] === domain) && device.model === "Room";
}

function roomEntities(hass, device) {
  return Object.values(hass.entities || {}).filter((e) => e.device_id === device.id);
}

function byKey(entities, key) {
  return entities.find((e) => e.translation_key === key);
}

function roomTitle(hass, device) {
  // the room's own name first - two rooms can share one area (a floor
  // heating and a radiator room both live in the living room), so the area
  // name is only the last resort before a generic label
  const area = device.area_id && hass.areas ? hass.areas[device.area_id] : null;
  return (
    device.name_by_user ||
    device.name ||
    (area && area.name) ||
    "Room"
  );
}

async function ensureSchedule(hass, entityId, name) {
  // Create the missing schedule helper and rename it to the exact entity id
  // the room follows. Both calls need admin; failures are non-fatal: the room
  // simply keeps following an empty plan.
  if (!entityId || creating.has(entityId) || !hass.user || !hass.user.is_admin) return;
  creating.add(entityId);
  try {
    const item = await hass.callWS({
      type: "schedule/create",
      name,
      icon: "mdi:thermostat-lines",
    });
    const createdId = `schedule.${item.id}`;
    if (createdId !== entityId) {
      try {
        await hass.callWS({
          type: "config/entity_registry/update",
          entity_id: createdId,
          new_entity_id: entityId,
        });
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn("heating-rooms: schedule created but not renamed", createdId, entityId, err);
      }
    }
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn("heating-rooms: could not create schedule", entityId, err);
  } finally {
    creating.delete(entityId);
  }
}

function entitiesCard(entities, climateEntityId) {
  // Everything the room device offers, minus the climate (its own card) and
  // buttons (the resume button sits in the editor's header).
  const rows = entities
    .filter((e) => e.entity_id !== climateEntityId && !e.entity_id.startsWith("button."))
    .filter((e) => /^(sensor|binary_sensor|number|switch|select)\./.test(e.entity_id))
    .map((e) => e.entity_id)
    .sort();
  if (!rows.length) return null;
  return { type: "entities", title: "Controls", entities: rows.map((entity) => ({ entity })) };
}

function roomRecord(hass, device) {
  const entities = roomEntities(hass, device);
  const climate = entities.find((e) => e.entity_id.startsWith("climate."));
  if (!climate) return null;
  const state = hass.states[climate.entity_id];
  // the room climate carries the room title - the device registry does not
  // (its name is the translated device type, and two rooms can share an area)
  const title =
    (state && state.attributes && state.attributes.room) || roomTitle(hass, device);
  return { device, entities, climate, state, title, displayTitle: title, icon: null };
}

async function buildView(hass, room, usedPaths) {
  const { entities, climate, state, title } = room;
  const scheduleId = state && state.attributes ? state.attributes.schedule : null;
  const scheduleExists = scheduleId && hass.states[scheduleId];

  if (scheduleId && !scheduleExists) {
    // fire and forget: the registry change after creation regenerates the dashboard
    ensureSchedule(hass, scheduleId, title);
  }

  const eco = byKey(entities, KEY_NUMBER_ECO);
  const resume = byKey(entities, KEY_BUTTON_RESUME);
  const mode = byKey(entities, KEY_SENSOR_MODE);

  // Without a resolvable schedule the editor card cannot render (it requires
  // one) - show why instead. Happens only with a backend older than the
  // schedule attribute; a current backend always tells the room's schedule.
  const editor = scheduleId
    ? {
        type: "custom:heating-schedule-editor",
        title: `${title} schedule`,
        schedule: scheduleId,
        climate: climate.entity_id,
      }
    : {
        type: "markdown",
        content:
          `**${title}**: no schedule is known for this room yet. ` +
          "It appears once the integration exposes it on the room climate entity.",
      };
  if (scheduleId) {
    if (eco) editor.eco_entity = eco.entity_id;
    if (resume) editor.resume_button = resume.entity_id;
    if (mode) editor.mode_sensor = mode.entity_id;
  }

  const cards = [
    { type: "thermostat", entity: climate.entity_id, name: title },
  ];
  const entCard = entitiesCard(entities, climate.entity_id);
  if (entCard) cards.push(entCard);

  let path = slugifyPath(title);
  for (let i = 2; usedPaths.has(path); i += 1) path = `${slugifyPath(title)}_${i}`;
  usedPaths.add(path);

  return {
    // the tab shows icon and title side by side; the display title carries
    // the duplicate number when two rooms ended up with the same icon
    title: room.displayTitle,
    path,
    icon: room.icon,
    show_icon_and_title: true,
    type: "sections",
    sections: [
      { type: "grid", cards: [editor] },
      { type: "grid", cards },
    ],
  };
}

function overviewView(hass, rooms, roomViews, config) {
  // The start page of the dashboard: quick actions for all rooms plus one
  // tile per room, tado-style. Tiles navigate to the room tabs; the card
  // derives the dashboard path from the current URL, so nothing here needs
  // to know it.
  const tiles = rooms.map((room) => {
    const view = roomViews.find((v) => v.__room === room);
    return {
      entity: room.climate.entity_id,
      name: room.title,
      icon: room.icon,
      path: view ? view.path : null,
    };
  });
  return {
    title: (config && config.overview_title) || "Overview",
    path: slugifyPath((config && config.overview_title) || "overview"),
    icon: "mdi:home-thermometer",
    show_icon_and_title: true,
    // a panel view stretches its one card over the full width - the tile
    // grid inside does its own layout, the sections columns would squeeze it
    type: "panel",
    cards: [
      {
        type: "custom:heating-rooms-overview",
        domain: (config && config.domain) || DEFAULT_DOMAIN,
        rooms: tiles,
      },
    ],
  };
}

function emptyView(domain) {
  return {
    title: "Heating",
    path: "heating",
    type: "sections",
    sections: [
      {
        type: "grid",
        cards: [
          {
            type: "markdown",
            content:
              "No heating rooms yet. Once a thermostat is commissioned over Matter, " +
              `${domain} provisions its room and it appears here as a tab.`,
          },
        ],
      },
    ],
  };
}

// Responsive tab titles: Lovelace shows the title next to the icon whenever
// a view opts into show_icon_and_title - statically, with no regard for the
// width. This watcher measures the tab group and hides the titles when they
// no longer fit, which is always the case on mobile. The room name remains
// on the icon's title tooltip either way (stock hui-root behavior).
const TABSTYLE_ID = "heating-rooms-tabfit-style";
let tabFitStarted = false;

function startTabFit() {
  if (tabFitStarted) return;
  tabFitStarted = true;
  const findTabGroup = () => {
    const walk = (root) => {
      for (const el of root.querySelectorAll("*")) {
        if (el.tagName === "HA-TAB-GROUP") return el;
        if (el.shadowRoot) {
          const r = walk(el.shadowRoot);
          if (r) return r;
        }
      }
      return null;
    };
    return walk(document.body);
  };
  const check = () => {
    const group = findTabGroup();
    if (!group) return;
    // the tabs live in hui-root's shadow tree, so the hiding style must too
    const root = group.getRootNode();
    if (root && root.host && !root.querySelector("#" + TABSTYLE_ID)) {
      const st = document.createElement("style");
      st.id = TABSTYLE_ID;
      // font-size zero swallows the slotted title text node; the svg icon
      // keeps its pixel size. outer styles beat the component's :host rules.
      st.textContent =
        ".tabfit-compact ha-tab-group-tab.icon-and-title { font-size: 0 !important; }";
      root.appendChild(st);
    }
    // measure with the titles visible: removing and re-adding the class in
    // the same frame forces synchronous layout without a paint in between
    group.classList.remove("tabfit-compact");
    const tabs = [...group.querySelectorAll("ha-tab-group-tab")].filter(
      (t) => !t.classList.contains("hide-tab")
    );
    const need = tabs.reduce((w, t) => w + t.offsetWidth, 0);
    if (need > group.clientWidth - 8) group.classList.add("tabfit-compact");
  };
  window.addEventListener("resize", check);
  // polling covers the dashboard opening and the shadow tree appearing;
  // cheap because it is a handful of width reads
  setInterval(check, 1200);
  check();
}

startTabFit();

class HeatingRoomsDashboardStrategy extends HTMLElement {
  static get registryDependencies() {
    return ["entities", "devices", "areas"];
  }

  static shouldRegenerate(_config, oldHass, newHass) {
    if (
      ["entities", "devices", "areas"].some((key) => oldHass[key] !== newHass[key])
    ) {
      return true;
    }
    // the schedule attribute of a room climate appears after the backend
    // reloads, without any registry change - and a freshly created schedule
    // entity is a state change only
    for (const entityId of Object.keys(newHass.states)) {
      if (!entityId.startsWith("climate.")) continue;
      const before = oldHass.states[entityId];
      const after = newHass.states[entityId];
      if (!before || !after) continue;
      const a = before.attributes && before.attributes.schedule;
      const b = after.attributes && after.attributes.schedule;
      if (a !== b) return true;
      const ra = before.attributes && before.attributes.room;
      const rb = after.attributes && after.attributes.room;
      if (ra !== rb) return true;
    }
    return false;
  }

  static async generate(config, hass) {
    const domain = (config && config.domain) || DEFAULT_DOMAIN;
    const devices = Object.values(hass.devices || {}).filter((d) => deviceIsRoom(d, domain));
    if (!devices.length) {
      return { views: [emptyView(domain)] };
    }
    devices.sort((a, b) => roomTitle(hass, a).localeCompare(roomTitle(hass, b)));
    const rooms = devices.map((d) => roomRecord(hass, d)).filter(Boolean);
    if (!rooms.length) return { views: [emptyView(domain)] };
    rooms.sort((a, b) => a.title.localeCompare(b.title));
    assignIcons(rooms);
    const usedPaths = new Set([slugifyPath((config && config.overview_title) || "overview")]);
    const roomViews = [];
    for (const room of rooms) {
      // eslint-disable-next-line no-await-in-loop
      const view = await buildView(hass, room, usedPaths);
      if (view) {
        view.__room = room;
        roomViews.push(view);
      }
    }
    if (!roomViews.length) return { views: [emptyView(domain)] };
    const overview = overviewView(hass, rooms, roomViews, config);
    for (const view of roomViews) delete view.__room;
    return { views: [overview, ...roomViews] };
  }
}

customElements.define("ll-strategy-dashboard-heating-rooms", HeatingRoomsDashboardStrategy);
