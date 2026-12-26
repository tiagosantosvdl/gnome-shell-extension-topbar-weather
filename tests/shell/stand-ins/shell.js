import { Signals } from '../mocks/signals.mjs';

class AppSystem extends Signals {
    lookup_app(id) {
        return id === 'org.gnome.Weather.desktop' ? { app_info: { has_key: () => false } } : null;
    }
}

export const appSystem = new AppSystem();

export default { AppSystem: { get_default: () => appSystem } };
