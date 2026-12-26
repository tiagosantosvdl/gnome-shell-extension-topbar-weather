import Gio from 'gi://Gio';

const source = Gio.SettingsSchemaSource.new_from_directory(
    Gio.File.new_for_uri(import.meta.url).get_parent().get_parent().resolve_relative_path('extension/schemas').get_path(),
    Gio.SettingsSchemaSource.get_default(), false);

export const settings = new Gio.Settings({
    settings_schema: source.lookup('org.gnome.shell.extensions.topbar-weather', false),
});

export class Extension {
    static lookupByURL(url) {
        return url.includes('/extension/') ? new Extension() : null;
    }

    getSettings() {
        return settings;
    }
}
