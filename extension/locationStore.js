// The chosen location, where GNOME Shell and GNOME Weather read it.
//
// GNOME Shell's weather client reads `org.gnome.shell.weather` (`locations`, only
// its first entry, and `automatic-location`). While GNOME Weather runs, the Shell
// copies that app's state into those keys: its `org.gnome.Weather` `locations`,
// which is therefore written as well when its schema is installed, and an
// automatic location that the app always reports as on. The setting
// `manual-location` of the extension remembers that the user chose a place.
import GLib from 'gi://GLib';

// As many as GNOME Weather keeps.
const MAX_LOCATIONS = 10;
const MAX_WRITES = 20;
const WRITE_PERIOD_SECONDS = 60;

function withFirst(settings, serialized) {
    const others = settings.get_value('locations').deepUnpack().filter(entry => !entry.equal(serialized));
    return new GLib.Variant('av', [serialized, ...others].slice(0, MAX_LOCATIONS));
}

/**
 * @param {object} own - The extension's settings.
 * @param {object} shell - Settings `org.gnome.shell.weather`.
 * @param {object|null} app - Settings `org.gnome.Weather`.
 * @param {object} serialized - GWeather.Location.serialize() of the new
 *   location: it goes first and replaces an identical entry.
 */
export function setLocation(own, shell, app, serialized) {
    for (const settings of [shell, app])
        settings?.set_value('locations', withFirst(settings, serialized));
    own.set_boolean('manual-location', true);
    shell.set_boolean('automatic-location', false);
}

export function useAutomaticLocation(own, shell) {
    own.set_boolean('manual-location', false);
    shell.set_boolean('automatic-location', true);
}

/**
 * Keeps the place that the user chose: switches the automatic location off again
 * after GNOME Weather switched it on. A place chosen in GNOME Weather is the first
 * of `locations` then, and is used. When the last place was removed there, the
 * automatic location takes over.
 */
export class ChosenLocation {
    #own;
    #shell;
    #changedIds;
    #since = -Infinity;
    #writes = 0;

    constructor(own, shell) {
        this.#own = own;
        this.#shell = shell;
        this.#changedIds = ['automatic-location', 'locations'].map(
            key => shell.connect(`changed::${key}`, () => this.keep()));
    }

    destroy() {
        this.#changedIds.forEach(id => this.#shell.disconnect(id));
    }

    keep() {
        if (!this.#own.get_boolean('manual-location')) return;
        const isEmpty = this.#shell.get_value('locations').n_children() === 0;
        if (!isEmpty && !this.#shell.get_boolean('automatic-location')) return;
        if (!this.#mayWrite()) return;
        if (isEmpty) useAutomaticLocation(this.#own, this.#shell);
        else this.#shell.set_boolean('automatic-location', false);
    }

    // When a change cannot be saved, for example on a full disk, dconf takes it
    // back and reports that as a change, without an end.
    #mayWrite() {
        const now = GLib.get_monotonic_time() / 1e6;
        if (now - this.#since > WRITE_PERIOD_SECONDS) [this.#since, this.#writes] = [now, 0];
        return ++this.#writes <= MAX_WRITES;
    }
}
