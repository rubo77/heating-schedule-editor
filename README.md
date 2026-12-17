# heating-schedule-editor

A tado-style week schedule editor card for Home Assistant
[schedule helpers](https://www.home-assistant.io/integrations/schedule/),
with per-block temperature support.

Built for heating control with
[tado-x-matter-pro](https://github.com/malte-wessel/tado-x-matter-pro),
but works with any schedule helper that stores values in per-block
`data` (core support since Home Assistant 2024.10; the stock helper editor exposes it only as a raw JSON object since 2024.12 - this card gives it a temperature-aware UI).

![type:module](https://img.shields.io/badge/type-module-blue)

## Screenshots

The card editing a room's week schedule in production
(desktop, one tab per room):

![Week schedule editor in the Wohnzimmer room tab](docs/screenshots/real-wohnzimmer-desktop.png)

The heating dashboard it is built for, at wide and compact desktop
widths - the colored tiles reflect each room's schedule state:

![Room overview, wide desktop](docs/screenshots/real-overview-wide.png)

![Room overview, compact width](docs/screenshots/real-overview-compact.png)

And on a phone in portrait:

<img src="docs/screenshots/mobile-portrait-view0.png" width="390" alt="Heating overview, mobile portrait">

## Features

- Everything the user sees is localized, English and German, following the
  Home Assistant language: weekdays, dialogs, validation errors, tooltips
- Week view Monday-Sunday with a 24h bar per day; blocks are colored
  and labeled with their temperature
- Click a block: edit start/end time and temperature, or delete it
- "Add time block" per day adds a new block
- Copy/paste per day, tado-style: copy takes the whole day, paste replaces
  the target day. The clipboard is shared across cards, so a day can be
  copied in one room and pasted into another
- Gaps between blocks render as dimmed eco segments with the room's
  eco temperature; clicking a gap pre-fills the dialog with the gap
  times so you can fill it in one step
- Optional resume-schedule button in the card header (`resume_button`),
  rendered as the stock Home Assistant tile card
- Optional timed manual override row (`climate`); tado-style timer dialog:
  pick a temperature and how long it should hold - fixed durations from
  15 minutes to 12 hours, "next" for until the next plan change, or the
  open-ended position. The room returns to the schedule by itself.
  While a hold runs, the row shows its end time and remaining time
- Pushing a block edge into its neighbour shortens the neighbour
  instead of erroring, tado-style; a block the edit completely covers
  is dropped. Only a block spanning the whole edit still errors
- Blocks can carry a preset instead of a temperature: off, eco,
  comfort or boost (the icons tado-x-matter-pro uses, which resolves
  them semantically - an eco block follows the eco temperature when it
  changes, and off switches the room off for the block). Stepping the
  temperature down at the minimum jumps to off, tado-style; typed
  values outside 5-30 are rejected instead of reaching the schedule
- Writes through the standard `schedule/update` websocket API - the
  integration consuming the schedule does not care who edited it
- Empty temperature field means "use the room comfort temperature"
- Vanilla JS, no build step, works fully offline

## The dashboard strategy: one tab per room, by itself

`heating-rooms-strategy.js` is a Lovelace dashboard strategy that finds every
heating room of
[tado-x-matter-pro](https://github.com/malte-wessel/tado-x-matter-pro) and generates
a tab for it: the schedule editor wired to the room's schedule, thermostat and
controls. Commission a new thermostat over Matter and its tab appears on the
next dashboard load - no YAML per room.

The whole dashboard configuration is:

```yaml
strategy:
  type: custom:heating-rooms
title: Heating
```

| option | required | description |
|---|---|---|
| `domain` | no | integration domain of the room devices, default `tado_x_matter_pro` |
| `overview_title` | no | tab title of the overview start page, default `Overview` |

The dashboard opens on an overview start page, tado-style: quick actions for
all rooms (switch off, resume schedule, heat to the max - wired to the
integration's services) above a grid of room tiles. A tile shows the room's
humidity badge, the current temperature large, its name and icon, and what it
is doing; the background color follows the setpoint on a cold-to-hot scale
like tado's home screen, and switched-off rooms stay grey. Tapping a tile
navigates to the room's tab. The tile texts follow the Home Assistant
language, English and German. The status line names where the target comes
from, in the integration's own mode words: "Schedule: 16°" for a block,
"Eco: 13°" outside blocks or for an eco preset hold, "Komfort" for a comfort
hold, "Boost", "Fenster", "Frostschutz" - and only a true manual setting says
"Set to". A fire icon marks rooms actually calling for heat; off rooms say
"Off" even when the plan itself switched them off, which older versions of
the integration misreported as auto. The humidity badge appears when the room
climate exposes `current_humidity`, which tado-x-matter-pro does from the
mean of its thermostats' humidity sensors. Two transient states are visible
instead of pretending everything is fine: while no temperature has ever
arrived (the mesh warming up after a restart) the tile shows pulsing loading
dots, and when a thermostat has lost contact - tado-x-matter-pro reports it in
the climate's `unavailable_thermostats` attribute - the tile keeps the last
temperature but dims it and flags the lost connection in its status line.

Each tab gets a semantic icon from the room name, German and English keywords:
floor heating a heating coil, pet rooms a paw, bedrooms a bed, living rooms a
sofa, conservatories a greenhouse and so on. Rooms no keyword matches draw
distinct icons from a heating-themed pool, stable across reloads. Same-kind
rooms walk the category variants before anything repeats; true duplicates -
only possible once every candidate is taken - are numbered in their tab titles,
the first one included.

How the wiring works: a room is a device of the integration with model "Room".
The strategy reads the room's schedule entity id from the `schedule` attribute
of the room climate entity, and finds the eco temperature number, the resume
button and the mode sensor by their translation keys. If the schedule helper
does not exist yet, the strategy creates it once (as the admin opening the
dashboard - Home Assistant offers no server-side way to create helpers) and
renames it to the exact entity id the room follows. Until then the room
behaves as with an empty schedule: eco everywhere, nothing heats wrongly.

Rooms without a schedule of their own follow `schedule.<room name>` by
convention; pinning a different helper in the room's settings always wins.

## Installation

1. Copy `heating-schedule-editor.js` to your `www` folder in the HA config.
   For the generated dashboard also copy `heating-rooms-strategy.js` and
   `heating-rooms-overview.js` (or use HACS once/if published there).
2. Add them as Lovelace resources:
   `/local/heating-schedule-editor.js`, `/local/heating-rooms-strategy.js` and
   `/local/heating-rooms-overview.js`
   (type: module). Appending `?v=N` and bumping N on updates avoids browser
   cache trouble.
3. Use it in a dashboard:

```yaml
type: custom:heating-schedule-editor
schedule: schedule.living_room
title: Living room schedule
eco_entity: number.living_room_eco_temperature          # optional
resume_button: button.living_room_resume_schedule       # optional
climate: climate.living_room_heating                    # optional, enables the override row
mode_sensor: sensor.living_room_heating_mode            # optional, default derived from climate
```

## Configuration

| option | required | description |
|---|---|---|
| `schedule` | yes | schedule helper entity to edit |
| `title` | no | card title |
| `eco_entity` | no | number entity holding the room eco temperature, used to label the gap segments |
| `resume_button` | no | button entity pressed when the user clicks "Resume schedule" in the card header (e.g. the per-room resume button of tado-x-matter-pro) |
| `climate` | no | the room climate entity (e.g. `climate.<room>_heating` of tado-x-matter-pro); enables the manual override row and dialog |
| `mode_sensor` | no | sensor exposing the room mode and attributes `target`, `next_change`, `override_until`; defaults to `sensor.<climate object_id>_mode` |
| `override_service` | no | service called to activate the override, as `domain.service`; defaults to `tado_x_matter_pro.set_override`. Any backend accepting `entity_id`, `temperature` and an optional `duration` in seconds (no duration = hold until the next plan change) can be plugged in here |

## How it works

HA schedule helpers support a custom `data` mapping per time block.
The card reads and writes the helper through the websocket API
(`schedule/list` / `schedule/update`), always sending full week arrays
since that is what the API expects. Times are handled as minutes since
midnight; end of day is written as `24:00:00`. The edit dialog uses validated
text inputs because HTML time inputs cannot represent 24:00 (the spec caps
them at 23:59).

## Manual override with a timer

With `climate` configured, the card shows an override row under the
header. It reflects the current state: a running hold with its
temperature, end time and remaining time, or an invitation to set one.
Tapping it opens the timer dialog.

The duration slider is tado-style but sorted by real time: fixed
positions from 15 minutes to 12 hours, then two special ones:

- **next** ends the hold at the next plan change. It is inserted at
  its actual duration, so it appears in temporal order while sliding
  (e.g. between 1h30m and 2h when the plan change is in 1h44m). The
  backend service is called without a duration, which is exactly the
  next-plan-change semantic of tado-x-matter-pro.
- **∞** is the open-ended hold. tado-x-matter-pro has no truly
  infinite override, so the card sends a 7 day duration; since a
  timed override survives schedule changes, it in effect only ends
  when you resume the schedule (or after a week).

Reopening the dialog presets the slider at the active hold: a manual
hold sits on "next" (its exact semantic), a timed hold snaps to the
closest duration position, a hold beyond 12 hours presets the
open-ended position.

Overrides are activated through the `tado_x_matter_pro.set_override`
service by default; `override_service` plugs in any backend with a
compatible service. The schedule editing works without any of this.

## Relationship to nielsfaber's scheduler

The established community answer for scheduling thermostats is
[nielsfaber's scheduler-component + scheduler-card](https://github.com/nielsfaber/scheduler-card).
This card is not a replacement for it and cannot be embedded into it:
the two store schedules in incompatible places (their own scheduler
entities vs. the core schedule helper this card edits) and answer
different questions.

Honest comparison:

- Their scheme editor is the richer *time input* UI: slot boundaries
  drag directly on the bar, sunrise/sunset-relative times, workday
  groups, arbitrary actions per slot. If you want one generic
  scheduler for every device in the house, use theirs.
- This card is the richer *week overview*: all seven days stacked at a
  glance, eco gaps as a visual layer, comfort-temperature inheritance
  for blocks without an explicit temperature. It edits the core
  schedule helper, so the data stays in a standard place any
  integration can consume - tado-x-matter-pro being the one that gives
  it heating semantics today.

For the determined: for *schemes* the two data models are
mathematically identical - nielsfaber stores slot start times and a
slot ends where the next begins, this card stores explicit from/to
blocks tiling the same day. An adapter card could read their schedule
entity attributes, render this week view and write back through their
service. Nobody has built that; the practical gain would be the week
overview on top of their engine.

## License

MIT
