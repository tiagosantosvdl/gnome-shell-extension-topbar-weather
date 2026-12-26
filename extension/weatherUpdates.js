// Keeps the data of GNOME Shell's weather client recent; the client itself only
// loads it for a new location and when the calendar opens.
import GLib from 'gi://GLib';

const CHECK_SECONDS = 60;
// With the next check still under the 10 minutes after which the client shows
// "Loading…" in an open calendar.
const INTERVAL_MINUTES = 9;

export class WeatherUpdates {
    #client;
    #changedId;
    #timerId;
    #since = 0;
    #failures = 0;
    #wait = INTERVAL_MINUTES;

    constructor(client) {
        this.#client = client;
        this.#changedId = client.connect('changed', () => this.#onChanged());
        // Timers stand still during suspend, hence a check of the clock every
        // minute instead of one timer for the whole interval.
        this.#timerId = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, CHECK_SECONDS, () => {
            this.#check();
            return GLib.SOURCE_CONTINUE;
        });
        this.#update();
    }

    destroy() {
        GLib.source_remove(this.#timerId);
        this.#client.disconnect(this.#changedId);
    }

    #check() {
        const minutes = (GLib.get_real_time() - this.#since) / 60e6;
        // It counts from the answer, which comes some seconds after the check that
        // asked for it: half a minute early is on time. Less than 0: the clock was
        // set back.
        if (minutes + 0.5 >= this.#wait || minutes < 0) this.#update();
    }

    #update() {
        this.#since = GLib.get_real_time();
        try {
            this.#client.update();
        } catch (error) {
            // It would end the timer, or at the start leave it behind.
            console.error(`Topbar Weather: ${error}`);
        }
    }

    #onChanged() {
        if (this.#client.loading) return;
        this.#since = GLib.get_real_time();
        // Without data: again after 1, 2, 4 and 8 minutes, then as usual.
        this.#failures = this.#client.info.is_valid() ? 0 : this.#failures + 1;
        this.#wait = this.#failures ? Math.min(2 ** (this.#failures - 1), INTERVAL_MINUTES) : INTERVAL_MINUTES;
    }
}
