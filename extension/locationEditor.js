// Inline location editor: a box under the Weather section of the calendar
// popover with a search entry and up to five results.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GWeather from 'gi://GWeather?version=4.0';
import Pango from 'gi://Pango';
import St from 'gi://St';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';

import { setVertical } from './boxes.js';
import { createSession, fetchText } from './locationRequest.js';
import { ATTRIBUTION, SearchHistory, buildSearchUrl, isSearchEndpoint, parseResults } from './locationSearch.js';
import { setLocation, useAutomaticLocation } from './locationStore.js';

const SHELL_WEATHER_SCHEMA = 'org.gnome.shell.weather';
const APP_WEATHER_SCHEMA = 'org.gnome.Weather';
const SEARCH_SECONDS = 20;

const history = new SearchHistory();
const now = () => GLib.get_monotonic_time() / 1000;

function shellSettings() {
    return new Gio.Settings({ schema_id: SHELL_WEATHER_SCHEMA });
}

function appSettings() {
    const schema = Gio.SettingsSchemaSource.get_default().lookup(APP_WEATHER_SCHEMA, true);
    // Reading a key that a schema does not have ends the program.
    return schema?.has_key('locations') ? new Gio.Settings({ settings_schema: schema }) : null;
}

function verticalBox(params) {
    const box = new St.BoxLayout({ x_expand: true, ...params });
    setVertical(box, true);
    return box;
}

export class LocationEditor {
    /**
     * @param {object} weatherItem - The Weather section; the editor goes right
     *   after it in the same container.
     * @param {object} [settings] - The extension's settings. Version 9 loads this
     *   file on demand and passes none: after the upgrade to this version it runs
     *   until the next login.
     */
    constructor(weatherItem, settings = Extension.lookupByURL(import.meta.url).getSettings()) {
        this._settings = settings;
        this._endpoint = settings.get_string('search-url');
        this._session = createSession();
        this._destroyed = false;
        // The search that runs or whose results are shown.
        this._url = null;
        this._cancellable = null;
        this._timerId = 0;
        this.onClosed = null;

        const canSearch = isSearchEndpoint(this._endpoint);
        this._box = verticalBox({ style_class: 'topbar-weather-location-editor' });

        this._entry = new St.Entry({
            hint_text: 'City or place, then press Enter',
            can_focus: true,
            x_expand: true,
            visible: canSearch,
            style_class: 'topbar-weather-location-entry',
        });
        this._entry.clutter_text.connect('activate', () => this._search());
        this._entry.clutter_text.connect('key-press-event', (_actor, event) => {
            if (event.get_key_symbol() !== Clutter.KEY_Escape)
                return Clutter.EVENT_PROPAGATE;
            this.destroy();
            return Clutter.EVENT_STOP;
        });
        this._box.add_child(this._entry);

        this._status = new St.Label({
            text: canSearch ? '' : 'The location search is switched off.',
            style_class: 'topbar-weather-location-status',
        });
        this._box.add_child(this._status);

        this._results = verticalBox();
        this._box.add_child(this._results);

        this._automatic = new St.Button({
            label: 'Use automatic location',
            style_class: 'button topbar-weather-location-automatic',
            can_focus: true,
            x_expand: true,
        });
        this._automatic.connect('clicked', () => {
            useAutomaticLocation(this._settings, shellSettings());
            this.destroy();
        });
        this._box.add_child(this._automatic);

        this._box.add_child(new St.Label({
            text: ATTRIBUTION,
            visible: canSearch,
            style_class: 'topbar-weather-location-attribution',
        }));

        weatherItem.get_parent().insert_child_above(this._box, weatherItem);
    }

    open() {
        const first = this._entry.visible ? this._entry.clutter_text : this._automatic;
        first.grab_key_focus();
    }

    destroy() {
        if (this._destroyed) return;
        this._destroyed = true;
        this._stopSearch();
        this._session.abort();
        this._box.destroy();
        this.onClosed?.();
    }

    _setTimer(milliseconds, callback) {
        this._clearTimer();
        this._timerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, milliseconds, () => {
            this._timerId = 0;
            callback();
            return GLib.SOURCE_REMOVE;
        });
    }

    _clearTimer() {
        if (this._timerId) GLib.source_remove(this._timerId);
        this._timerId = 0;
    }

    _stopSearch() {
        this._clearTimer();
        this._cancellable?.cancel();
        this._cancellable = null;
        this._url = null;
    }

    _search() {
        const url = buildSearchUrl(this._endpoint, this._entry.text);
        // The same search again: the Enter key repeats while it is held.
        if (!url || url === this._url) return;

        this._stopSearch();
        this._url = url;
        this._results.destroy_all_children();

        const known = history.results(url);
        if (known) {
            this._showResults(known);
            return;
        }
        this._status.text = 'Searching...';
        const delay = history.delay(now());
        if (delay) this._setTimer(delay, () => this._request(url));
        else this._request(url);
    }

    async _request(url) {
        const cancellable = new Gio.Cancellable();
        this._cancellable = cancellable;
        let failure = null;
        this._setTimer(SEARCH_SECONDS * 1000, () => {
            failure = 'no answer in time';
            cancellable.cancel();
        });
        history.requestStarted(now());

        let results = null;
        try {
            results = parseResults(await fetchText(this._session, url, cancellable));
            history.remember(url, results);
        } catch (error) {
            failure ??= error.message;
        }
        // Closed, or another search started in the meantime.
        if (this._cancellable !== cancellable) return;

        this._clearTimer();
        this._cancellable = null;
        if (results) {
            this._showResults(results);
        } else {
            this._url = null;
            this._status.text = `Search failed: ${failure}`;
        }
    }

    _showResults(results) {
        this._status.text = results.length
            ? 'Choose a location:'
            : 'No locations found. Try fewer search terms.';
        for (const result of results) this._addResult(result);
    }

    _addResult(result) {
        const label = new St.Label({ text: result.displayName });
        label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        const button = new St.Button({
            style_class: 'button topbar-weather-location-result',
            can_focus: true,
            x_expand: true,
            child: label,
        });
        button.connect('clicked', () => this._choose(result));
        this._results.add_child(button);
    }

    _choose(result) {
        // new_detached takes degrees; serialize() writes the radians and the
        // format GNOME Shell and GNOME Weather read back.
        const location = GWeather.Location.new_detached(
            result.name, null, result.latitude, result.longitude);
        setLocation(this._settings, shellSettings(), appSettings(), location.serialize());
        this.destroy();
    }
}
