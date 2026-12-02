# Popout Weather

Weather for [Omarchy](https://omarchy.org): a bar icon that shows the current
sky and turns red, orange or yellow when a weather alert is active, an
extended forecast popover, and a keyboard-first Weather app with a
precipitation radar and an animated ASCII sky.

Forecasts come from [Open-Meteo](https://open-meteo.com) (no API key); US
alerts come from the National Weather Service; radar from
[RainViewer](https://www.rainviewer.com), drawn over a base map built from
[Natural Earth](https://www.naturalearthdata.com) (public domain). Colors follow the active
Omarchy theme, except alerts and the AQI/UV meters: those use fixed colors,
since several themes repurpose their red.

## Install

```sh
omarchy plugin add https://github.com/aronbohl/popout-weather --enable
```

`omarchy plugin add` clones and validates the plugin, then asks which bar
section to put it in (center by default). If Omarchy's stock weather widget
is also in your bar, turn it off:

```sh
omarchy plugin disable omarchy.weather
```

Popout Weather starts with the stock widget's location if you had set one;
otherwise open the app and press `/` (or "+ add location") to add places.
Update with `omarchy plugin update io.github.aronbohl.popout-weather`.

## Remove

```sh
omarchy plugin remove io.github.aronbohl.popout-weather
rm -rf ~/.cache/popout-weather          # cached forecasts and sent-alert ids
omarchy plugin enable omarchy.weather   # the stock widget, if you want it back
```

Your saved locations and settings live on Popout Weather's bar entry in
`~/.config/omarchy/shell.json`, so removing or disabling the plugin deletes
them. If you added the keybinding below, delete that line from
`~/.config/hypr/bindings.lua` too.

## Requirements and network access

Built for Omarchy 4 (tested on 4.0.4). Everything else it uses ships with
Omarchy: `curl`, a Nerd Font for the glyphs, `hyprctl`,
`omarchy-notification-send` for alert notifications, and `xdg-open` for the
`m` full radar map. No API keys or accounts.

It sends requests only to these services. They carry your saved
locations' coordinates (for radar, the map tiles around them; for place
search, what you type) and nothing else:

| Service | What for | When |
| --- | --- | --- |
| `api.open-meteo.com` | forecasts | every refresh (15 min by default) |
| `air-quality-api.open-meteo.com` | air quality | every refresh |
| `geocoding-api.open-meteo.com` | place search | while you search |
| `api.weather.gov` | alerts | every refresh, US locations only |
| `api.rainviewer.com` | the list of radar frames | every refresh |
| `tilecache.rainviewer.com` | radar images | only once the radar has been on screen |

It writes only to its own entry in `shell.json` (through Omarchy's settings
API) and to `~/.cache/popout-weather/`. It reads the stock widget's
`~/.local/state/omarchy/settings/weather.json` once, for a starting location.

## Bar icon

| State      | Look                                             |
|------------|--------------------------------------------------|
| idle       | current sky (sun, moon, partly, cloud, rain, snow) |
| open       | underline                                        |
| alert      | advisory yellow · watch orange · warning red · emergency pulsing red (fixed colors, not the theme's) |
| offline    | dimmed; cached data stays visible                |

The popover shows current conditions with feels-like, wind, humidity and
today's range, any active alert, the next 24 hours as a temperature graph
(the same one as the app's hourly panel), and the next five days.

Click toggles the popover, right-click cycles saved locations, middle-click
opens the app. Plugins can't add their own key bindings, so to open the
popover from the keyboard, add one to `~/.config/hypr/bindings.lua`:

```lua
o.bind("SUPER + ALT + W", "Popout Weather", "omarchy-shell shell call io.github.aronbohl.popout-weather popover ''")
```

From there, `↵` opens the app.

Popover keys: `←/→` (`h/l`) location · `↑/↓` (`j/k`) alert · `↵` open app ·
`u` units · `r` refresh · `Esc` close.

Watches, warnings and emergencies send one desktop notification per alert
(updates to an alert stay quiet). Emergencies stay until dismissed and break
through Do Not Disturb. The notification names only the alert type, not the
place or its details, because its text is passed to the notifier as command
arguments that other users on the machine can see; open Popout Weather for the rest.

## App

Opens as a regular window from the popover (`↵`, footer, `DETAILS ›`) or by
middle-clicking the icon. To bind the app itself to a key instead, use
`toggle` in place of `popover` above. In a narrow window the location
sidebar tucks away; the header's "locations" button or `/` opens it as a
drawer.

The app shows the selected location's alerts and current conditions, then
¹ hourly (next 24h with a temperature line), ² 10-day (low–high bars on a
shared scale), ³ precipitation radar (the last 2 hours, looping), and tiles for air quality, UV, sunrise/sunset, wind, precipitation,
feels like, humidity, visibility, pressure and the moon.

Behind the hero, an ASCII sky matches the conditions: stars and shooting stars
at night, a pulsing sun, drifting clouds, slanting rain, lightning, snow, and
wind streaks above 35 km/h. `a` (or the header's "sky fx") freezes it on a
still frame, as does turning off Hyprland's animations. It only animates
while the app is the focused window and the sky is in view (animating costs
about 10% of one core).

Keys: `j/k` location · `J/K` reorder · `/` search · `0` expand/collapse alerts · `1-3` focus pane ·
`PgUp/PgDn/Space/Home/End` scroll · `m` full radar map (browser) ·
`p` pause/play radar · `u` units · `a` sky fx · `r` refresh · `x` remove ·
`?` cheatsheet · `q` close (`Esc` only unfocuses a pane). With the radar focused: `←/→` (`h/l`) step frames, `+/−`
zoom. The ▶/❚❚ button on the radar's timeline also pauses it.

The radar shows only past frames: RainViewer's free API no longer offers
forecast frames, serves zoom 7 at most, and has one color scheme. Coastlines,
borders and city names come from `data/basemap.json`, built from Natural Earth
1:50m with `node tools/build-basemap.js <geojson dir> > data/basemap.json`. In the search box, typing filters
saved locations; `↵` with no match (or "+ add location") searches places
online, then `↑/↓` and `↵` add one. Click an alert to read the full NWS text.

## Settings

Stored inline on the plugin's entry in `~/.config/omarchy/shell.json`:

```json
{
  "id": "io.github.aronbohl.popout-weather",
  "locations": [{ "name": "Omaha", "region": "Nebraska, United States",
                  "latitude": 41.25626, "longitude": -95.94043, "countryCode": "US" }],
  "selected": 0,
  "units": "auto",
  "refreshMinutes": 15,
  "scrollSpeed": 250,
  "skyFx": true
}
```

With no `locations`, the first one comes from the stock widget's
`~/.local/state/omarchy/settings/weather.json`. `units` is `auto` (from your
locale), `metric` or `imperial`. `scrollSpeed` (percent, 50–800) multiplies
touchpad scrolling in the app; 250 roughly offsets Omarchy's 0.4 touchpad
`scroll_factor`. Responses are cached in
`~/.cache/popout-weather/`, which is readable only by you.

## IPC

```sh
omarchy-shell shell call io.github.aronbohl.popout-weather toggle ''
omarchy-shell shell call io.github.aronbohl.popout-weather popover ''
omarchy-shell shell call io.github.aronbohl.popout-weather refresh ''
omarchy-shell shell call io.github.aronbohl.popout-weather next ''
```

## Development

To work on it, symlink your local checkout instead of installing. From the
checkout's folder:

```sh
ln -s "$PWD" ~/.config/omarchy/plugins/io.github.aronbohl.popout-weather
omarchy-shell shell rescanPlugins
omarchy plugin enable io.github.aronbohl.popout-weather
```

Checks:

```sh
omarchy plugin validate .
node --test tests/*.test.js
/usr/lib/qt6/bin/qmllint *.qml components/*.qml
```

Tests run against saved API responses in `tests/fixtures/`; they never hit the
network. When the plugin is symlinked into `~/.config/omarchy/plugins/`, the
shell doesn't pick up QML edits to the running widget or the keep-loaded
service; run `omarchy restart shell` after changes. Logs:
`quickshell log -p /usr/share/omarchy/shell -t 100`.

## License

MIT, see [LICENSE](LICENSE), which also carries Omarchy's MIT notice for a small
helper taken from its weather plugin, and SunCalc's BSD-2-Clause notice for the
moon formulas in Astro.js.
