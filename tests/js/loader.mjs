// Module hooks: GNOME imports resolve to mocks; extension sources load as ES modules.
const MOCKS = {
    'gi://Clutter': 'clutter.mjs',
    'gi://Gio': 'gio.mjs',
    'gi://GLib': 'glib.mjs',
    'gi://GObject': 'gobject.mjs',
    'gi://GWeather': 'gweather.mjs',
    'gi://GWeather?version=4.0': 'gweather.mjs',
    'gi://Pango': 'pango.mjs',
    'gi://Soup?version=3.0': 'soup.mjs',
    'gi://St': 'st.mjs',
    'resource:///org/gnome/shell/extensions/extension.js': 'extension.mjs',
    'resource:///org/gnome/shell/misc/weather.js': 'weather.mjs',
    'resource:///org/gnome/shell/ui/main.js': 'main.mjs',
};

export function resolve(specifier, context, next) {
    if (specifier.startsWith('gi://') || specifier.startsWith('resource://')) {
        const file = MOCKS[specifier];
        if (!file) throw new Error(`No mock for ${specifier}`);
        return { url: new URL(`./mocks/${file}`, import.meta.url).href, shortCircuit: true };
    }
    return next(specifier, context);
}

export function load(url, context, next) {
    if (url.includes('/extension/') && url.endsWith('.js'))
        return next(url, { ...context, format: 'module' });
    return next(url, context);
}
