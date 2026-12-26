import { Signals } from '../mocks/signals.mjs';

export const infos = [];

// Like GWeather.Info: an update empties the data and ends with the signal
// "updated", also when nothing came; finish() is the answer.
export class FakeInfo extends Signals {
    constructor() {
        super();
        this.location = null;
        this.temp = null;
        this.isPending = false;
        this.requests = 0;
        infos.push(this);
    }

    // Handlers of connect() run before those of connect_after().
    connect_after(name, callback) {
        return this.connect(`after:${name}`, callback);
    }

    set_location(location) {
        this.location = location;
        this.temp = null;
    }

    abort() {
        this.isPending = false;
    }

    update() {
        if (this.isPending) return;
        this.temp = null;
        this.isPending = true;
        this.requests++;
    }

    finish(temp) {
        this.isPending = false;
        this.temp = temp;
        this.emit('updated');
        this.emit('after:updated');
    }

    is_valid() {
        return this.temp !== null;
    }

    get_symbolic_icon_name() {
        return 'weather-clear-symbolic';
    }

    get_temp_summary() {
        return this.temp === null ? '--' : `${this.temp}\u00a0°C`;
    }
}
