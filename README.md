# Climate Rooms Card

A Home Assistant dashboard card with one row per room: temperature and humidity now and over the last 24 hours, and what
the heating is doing.

<img src="images/rooms-dark.png" alt="Climate Rooms Card, dark theme: six rooms with temperature and humidity curves, two of them heating" width="440">

<details><summary>Light theme</summary>

<img src="images/rooms-light.png" alt="Climate Rooms Card in a light theme" width="440">
</details>

<sub>The previews use made-up data.</sub>

- Works without configuration: it shows every area with a temperature sensor or a thermostat.
- Says whether a room is heating, even for radiator thermostats that don't report it (many have no `hvac_action`).
- An unavailable thermostat or sensor is shown as offline or as a dash, never as if all were well.
- The header counts the heating rooms and shows the averages.
- A click on a room runs an action of your choice, for example opens a pop-up or a view.
- Visual editor for every option. English and German texts built in, other languages use English.
- One JavaScript file, no build step.

<!-- ha-marketplace:exclude-start -->
## Installation

[![Open your Home Assistant instance and open a repository in the Marketplace.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Cataclysm&repository=climate-rooms-card&category=plugin)

### Marketplace (Home Assistant 2026.11 and later)

1. Click the button above, or go to **Settings** → **Marketplace** → **Add from link**, enter
   `Cataclysm/climate-rooms-card` and select **Add**.
2. Install **Climate Rooms Card**.
3. For the curves, add and install `Cataclysm/spark-graph-card` the same way.
4. Reload the browser.

The Marketplace adds the dashboard resources for you. On older Home Assistant versions with HACS, add the repositories
under HACS → ⋮ → **Custom repositories** with type **Dashboard**.

### Manual

1. Copy `climate-rooms-card.js` to `/config/www/climate-rooms-card.js`.
2. Settings → Dashboards → ⋮ → **Resources** → add `/local/climate-rooms-card.js` as **JavaScript module**.
3. Reload the browser.
<!-- ha-marketplace:exclude-end -->

### Curves and colours

The curves and the colours of the numbers come from [Spark Graph Card](https://github.com/Cataclysm/spark-graph-card).
Without it the card works too, but shows only the current values.

## Configuration

```yaml
type: custom:climate-rooms-card
```

Without `rooms` the card lists your areas. Pick the temperature and humidity sensor of an area under **Settings** →
**Areas** → the area → ✏️; thermostats are found by the area they are in.

To choose the rooms and their order, or to change something:

```yaml
type: custom:climate-rooms-card
rooms:
  - living_room                       # an area id: everything comes from the area
  - area: kitchen
    name: Kitchen and dining
    tap_action:
      action: navigate
      navigation_path: "#kitchen"
  - name: Cellar                      # no area: name the entities
    temperature: sensor.cellar_temperature
    humidity: sensor.cellar_humidity
  - name: Hall
    temperature: sensor.hall_temperature
    climate: climate.hall_group
    heating:                          # a group that doesn't report heating itself
      - climate.hall_front
      - climate.hall_back
```

| Option | Default | Description |
| --- | --- | --- |
| `rooms` | all areas with a temperature sensor or thermostat | The rooms, see below. |
| `graphs` | `true` | The curves (needs Spark Graph Card). |
| `hours_to_show` | `24` | Hours the curves cover (1 to 168). |
| `graph_height` | `30` | Height of the curves in pixels (20 to 200). |
| `title` | "Room climate" | Header text. `false` hides the title and the icon. |
| `icon` | `mdi:home-thermometer-outline` | Header icon. |
| `tap_action` | `more-info` | [Action](https://www.home-assistant.io/dashboards/actions/) for rooms that have none of their own. |

Each room needs `area`, `temperature` or `climate`:

| Option | Default | Description |
| --- | --- | --- |
| `area` | | The area id. Fills in everything that is not set below. |
| `name`, `icon` | the area's name, a thermometer | |
| `temperature`, `humidity` | the area's sensors | Without a sensor, the thermostat's own reading is shown. |
| `climate` | the area's thermostat | `false` for none. |
| `heating` | the thermostat, or all thermostats of the area | Where the card sees that the room heats: thermostats, a valve or pump that is `on`, or a valve opening above 0. |
| `tap_action` | `more-info` | What a click on the room does; `none` for nothing. A click on a curve opens the sensor. |

## When is a room heating?

- If the thermostat reports `hvac_action`, that decides.
- If not, the room heats while the thermostat's current temperature is more than 0.2° below the target.
- "Target reached" is shown only when the thermostat knows its temperature and is not below the target.

Cooling works the same way, in the modes `cool` and `heat_cool`.

## In a box

Inside a `custom:dash-stack` of [Dash Pop-up](https://github.com/Cataclysm/dash-popup) (1.2.0 or later) the box shows the
header, so this card and others can share one frame.

## Theme variables

| Variable | Default |
| --- | --- |
| `--climate-rooms-heat-color` | `--state-climate-heat-color` |
| `--climate-rooms-cool-color` | `--state-climate-cool-color` |

## Development

```sh
npm install
npm test
```

The tests run the card in [jsdom](https://github.com/jsdom/jsdom) with a fake Home Assistant.

`tests/test-design.mjs` checks the design rules these cards share with the other Cataclysm cards: one type scale, colours from
the theme with a default, clickable things that light up under the pointer, nothing nudged into place by pixels.

## Licence

[MIT](LICENSE)
