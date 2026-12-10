# heating-schedule-editor

A tado-style week schedule editor card for Home Assistant
[schedule helpers](https://www.home-assistant.io/integrations/schedule/),
with per-block temperature support.

Built for heating control with
[tado-x-matter-pro](https://github.com/malte-wessel/tado-x-matter-pro),
but works with any schedule helper that stores values in per-block
`data` (Home Assistant 2025.11+).

![type:module](https://img.shields.io/badge/type-module-blue)

## Features

- Week view Monday-Sunday with a 24h bar per day; blocks are colored
  and labeled with their temperature
- Click a block: edit start/end time and temperature, or delete it
- "Add time block" per day adds a new block
- Gaps between blocks render as dimmed eco segments with the room's
  eco temperature; clicking a gap pre-fills the dialog with the gap
  times so you can fill it in one step
- Optional resume-schedule button in the card header (`resume_button`)
- Overlap validation, writes through the standard
  `schedule/update` websocket API - the integration consuming the
  schedule does not care who edited it
- Empty temperature field means "use the room comfort temperature"
- Vanilla JS, no build step, works fully offline

## Installation

1. Copy `heating-schedule-editor.js` to your `www` folder in the HA config
   (or use HACS once/if published there).
2. Add it as a Lovelace resource:
   `/local/heating-schedule-editor.js` (type: module). Appending `?v=N`
   and bumping N on updates avoids browser cache trouble.
3. Use it in a dashboard:

```yaml
type: custom:heating-schedule-editor
schedule: schedule.living_room
title: Living room schedule
eco_entity: number.living_room_eco_temperature          # optional
resume_button: button.living_room_resume_schedule       # optional
```

## Configuration

| option | required | description |
|---|---|---|
| `schedule` | yes | schedule helper entity to edit |
| `title` | no | card title |
| `eco_entity` | no | number entity holding the room eco temperature, used to label the gap segments |
| `resume_button` | no | button entity pressed when the user clicks "Resume schedule" in the card header (e.g. the per-room resume button of tado-x-matter-pro) |

## How it works

HA schedule helpers support a custom `data` mapping per time block.
The card reads and writes the helper through the websocket API
(`schedule/list` / `schedule/update`), always sending full week arrays
since that is what the API expects. Times are handled as minutes since
midnight; end of day is written as `24:00:00`.

## License

MIT
