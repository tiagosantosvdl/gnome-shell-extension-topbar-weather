import GLib from './glib.mjs';
import { FakeSettings } from './settings.mjs';

const DASH_TO_PANEL = 'org.gnome.shell.extensions.dash-to-panel';
const SHELL_WEATHER = 'org.gnome.shell.weather';

// Dash to Panel's settings as seen through its schema directory, and GNOME
// Shell's own weather settings.
export const dashToPanelSettings = new FakeSettings({});
export const shellWeatherSettings = new FakeSettings({});

export function resetGio() {
    for (const [settings, values] of [
        [dashToPanelSettings, { 'status-icon-padding': -1, 'panel-positions': '{}' }],
        [shellWeatherSettings, { 'automatic-location': false, 'locations': new GLib.Variant('av', ['a place']) }],
    ]) {
        settings.values = values;
        settings._handlers = new Map();
    }
}
resetGio();

const schemaSource = {
    lookup: id => (id === DASH_TO_PANEL ? { has_key: key => key in dashToPanelSettings.values } : null),
};

class Settings {
    constructor({ settings_schema: schema, schema_id: id }) {
        if (schema) return dashToPanelSettings;
        if (id === SHELL_WEATHER) return shellWeatherSettings;
        throw new Error(`No schema ${id}`);
    }
}

export default {
    _promisify() {},
    InputStream: class {},
    Settings,
    SettingsSchemaSource: {
        get_default: () => ({ lookup: () => null }),
        new_from_directory: () => schemaSource,
    },
};
