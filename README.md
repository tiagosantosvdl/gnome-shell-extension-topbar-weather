# Topbar Weather (modified version)

[![GNOME 46–51](https://img.shields.io/badge/GNOME-46--51-blue.svg)](extension/metadata.json)
[![License: GPL v3 or later](https://img.shields.io/badge/License-GPLv3%2B-blue.svg)](LICENSE)

A modified version of [Topbar Weather](https://github.com/albersonmiranda/topbar-weather), a GNOME Shell extension that
shows the weather and the temperature next to the clock.

![Topbar Weather](img/image.png)

This repository is a published copy. It takes no issues or contributions.

## What is different

- You can choose the location in the calendar: the pencil button beside the location name searches OpenStreetMap.
- A chosen place stays when GNOME Weather runs and location services are on.
- After an update that failed, the weather is hidden and tried again after 1, 2, 4 and 8 minutes.
- After a suspend, old weather is updated within a minute.
- It uses the weather client of the calendar, so unlocking the screen does not start another one.
- Changing a setting updates the text at once.

## Installation

Download the package and `SHA256SUMS` from the
[latest release](https://github.com/tiagosantosvdl/gnome-shell-extension-topbar-weather/releases/latest), and check it with
`sha256sum --check --ignore-missing SHA256SUMS`.

- **Debian and Ubuntu:** `sudo apt install ./gnome-shell-extension-topbar-weather-tiagosantosvdl_<version>_all.deb`
- **Other distributions:** install GNOME Weather, then run
  `gnome-extensions install gnome-shell-extension-topbar-weather-tiagosantosvdl_<version>.zip`

This version uses the settings of the original Topbar Weather, so disable the original first. Log out and back in, then run:

```sh
gnome-extensions disable topbar-weather@datamares.netlify.app
gnome-extensions enable topbar-weather@tiagosantosvdl.github.io
```

## Use

The weather and the location are those of GNOME's calendar. The settings place the weather before or after the clock and
choose what it shows: apparent temperature, unit, decimals, and the conditions in words.

```sh
gnome-extensions prefs topbar-weather@tiagosantosvdl.github.io
```

### Location search

The text is sent to `nominatim.openstreetmap.org`, and only when you press Enter. That server is run by the OpenStreetMap
Foundation under a [usage policy](https://operations.osmfoundation.org/policies/nominatim/); the extension limits its
requests for it. The setting `search-url` holds the address of the server. For heavy use, enter your own Nominatim server.
An empty value switches the search off:

```sh
gsettings --schemadir /usr/share/gnome-shell/extensions/topbar-weather@tiagosantosvdl.github.io/schemas \
  set org.gnome.shell.extensions.topbar-weather search-url ''
```

When the extension was installed from the `.zip`, the folder is
`~/.local/share/gnome-shell/extensions/topbar-weather@tiagosantosvdl.github.io/schemas`.

## Build from source

On Debian and Ubuntu:

```sh
sudo apt install git libglib2.0-bin make python3 dpkg-dev
git clone https://github.com/tiagosantosvdl/gnome-shell-extension-topbar-weather.git
cd gnome-shell-extension-topbar-weather
make release
```

The packages are written to `dist/`. `make install` installs the extension for your user only.

## Credits and license

Topbar Weather is by [Alberson Miranda and contributors](https://github.com/albersonmiranda/topbar-weather) and is based
on [Weather O'Clock](https://github.com/CleoMenezesJr/weather-oclock).

Licensed under [GPL-3.0-or-later](LICENSE). [NOTICE](NOTICE) lists the authors, the changes and the licenses of the parts.
