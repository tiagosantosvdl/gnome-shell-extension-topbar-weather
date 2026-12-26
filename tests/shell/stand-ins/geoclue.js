// The location service: finds this computer in Paris.
import GLib from 'gi://GLib';

export const geoclue = { started: 0 };

class Simple {
    location = { latitude: 48.85, longitude: 2.35 };

    // GNOME Shell makes a promise of it.
    static new(_id, _level, _cancellable, callback) {
        geoclue.started++;
        GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            callback(null, null);
            return GLib.SOURCE_REMOVE;
        });
    }

    static new_finish() {
        return new Simple();
    }

    get_client() {
        return {};
    }

    connect() {
        return 1;
    }

    disconnect() {}
}

export default { AccuracyLevel: { CITY: 4 }, Simple };
