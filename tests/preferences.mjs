// Run through preferences_test.py: the settings window in a private GTK display
// with memory settings.
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';

import TopbarWeatherPreferences from '../extension/prefs.js';

// Every row by the setting it must change.
const ROWS = {
    'weather-after-clock': 'Weather After Clock',
    'show-apparent-temp': 'Show Apparent Temperature',
    'hide-units': 'Hide Units',
    'hide-apparent-decimals': 'Hide decimals in apparent temperature',
    'show-conditions': 'Show Conditions',
};

function equal(actual, expected, message) {
    const [a, b] = [actual, expected].map(value => JSON.stringify(value));
    if (a !== b) throw new Error(`${message}: ${a} instead of ${b}`);
}

function* widgets(root) {
    yield root;
    for (let child = root.get_first_child(); child; child = child.get_next_sibling()) yield* widgets(child);
}

/** Runs the window until the check holds, for 5 seconds at most: a switch changes after its animation. */
function eventually(check) {
    let isLate = false;
    const id = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 5, () => {
        isLate = true;
        return GLib.SOURCE_CONTINUE;
    });
    while (!check() && !isLate) GLib.MainContext.default().iteration(true);
    GLib.source_remove(id);
}

Adw.init();
const extensionDir = Gio.File.new_for_uri(import.meta.url).get_parent().get_parent().get_child('extension');
const source = Gio.SettingsSchemaSource.new_from_directory(
    extensionDir.get_child('schemas').get_path(), Gio.SettingsSchemaSource.get_default(), false);
const settings = new Gio.Settings({
    settings_schema: source.lookup('org.gnome.shell.extensions.topbar-weather', false),
});
settings.set_boolean('hide-units', true);

const preferences = new TopbarWeatherPreferences();
preferences.path = extensionDir.get_path();
preferences.getSettings = () => settings;
const window = new Adw.PreferencesWindow();
preferences.fillPreferencesWindow(window);
window.present();

const rows = [...widgets(window)].filter(widget => widget instanceof Adw.ActionRow);
equal(rows.map(row => row.title).sort(), Object.values(ROWS).sort(), 'rows');
for (const [key, title] of Object.entries(ROWS)) {
    const row = rows.find(candidate => candidate.title === title);
    const toggle = [...widgets(row)].find(widget => widget instanceof Gtk.Switch);
    equal(toggle.active, key === 'hide-units', `${title} shows the setting`);
    const others = () => Object.keys(ROWS).filter(other => other !== key).map(other => settings.get_boolean(other));
    const before = others();
    row.activate();
    eventually(() => settings.get_boolean(key) !== (key === 'hide-units'));
    equal(settings.get_boolean(key), key !== 'hide-units', `${title} changes the setting`);
    equal(others(), before, `${title} changes nothing else`);
    settings.reset(key);
    equal(toggle.active, false, `${title} follows the setting`);
}
window.close();
print('Preferences checks passed');
