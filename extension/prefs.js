import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

// Switches in prefs.ui by the setting they change.
const SWITCHES = {
    'weather-after-clock': 'WeatherAfterClock',
    'show-apparent-temp': 'ShowApparentTemp',
    'hide-units': 'HideUnits',
    'hide-apparent-decimals': 'HideApparentDecimals',
    'show-conditions': 'ShowConditions',
};

export default class TopbarWeatherPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        // The bindings live as long as the settings object.
        window._settings = this.getSettings();
        window.set_default_size(360, 500);

        const builder = new Gtk.Builder();
        builder.add_from_file(`${this.path}/prefs.ui`);
        for (const [key, id] of Object.entries(SWITCHES))
            window._settings.bind(key, builder.get_object(id), 'active', Gio.SettingsBindFlags.DEFAULT);
        window.add(builder.get_object('MainWidget'));
    }
}
