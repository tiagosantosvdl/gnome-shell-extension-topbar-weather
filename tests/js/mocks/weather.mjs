import { Signals } from './signals.mjs';

const UNKNOWN = { temp: null, apparent: null, conditions: '-', sky: null, icon: 'weather-clear-symbolic' };

// GWeather.Info: texts as libgweather writes them, with a no-break space. Without
// valid data the icon still is that of a clear sky.
export class FakeInfo {
    constructor() {
        this.valid = false;
        this.data = UNKNOWN;
        this.decimalPoint = '.';
        this.unit = '°C';
        this.unknown = 'Unknown';
    }

    set(data) {
        this.valid = data !== null;
        this.data = { ...UNKNOWN, ...data };
    }

    _format(value, decimals) {
        return `${value.toFixed(decimals).replace('.', this.decimalPoint)}\u00a0${this.unit}`;
    }

    is_valid() {
        return this.valid;
    }

    get_symbolic_icon_name() {
        return this.data.icon;
    }

    get_temp_summary() {
        return this.data.temp === null ? '--' : this._format(this.data.temp, 0);
    }

    get_value_apparent(_unit) {
        return this.data.apparent === null ? [false, 0] : [true, this.data.apparent];
    }

    get_conditions() {
        return this.data.conditions;
    }

    get_value_sky() {
        return this.data.sky === null ? [false, 0] : [true, 1];
    }

    get_apparent() {
        if (!this.valid) return '-';
        return this.data.apparent === null ? this.unknown : this._format(this.data.apparent, 1);
    }

    get_sky() {
        if (!this.valid) return '-';
        return this.data.sky ?? this.unknown;
    }
}

// GNOME Shell's weather client: an update empties the data, and the answer comes
// later, here with finish().
export class WeatherClient extends Signals {
    static created = 0;

    constructor() {
        super();
        WeatherClient.created++;
        this.info = new FakeInfo();
        this.hasLocation = true;
        this.loading = false;
        this.requests = 0;
        this.isPending = false;
    }

    update() {
        if (!this.hasLocation) return;
        if (!this.info.is_valid()) {
            this.loading = true;
            this.emit('changed');
        }
        if (this.isPending) return;
        this.isPending = true;
        this.requests++;
        this.info.set(null);
    }

    /** The answer of the weather services; null when there is none. */
    finish(data) {
        if (!this.isPending) throw new Error('no request');
        this.isPending = false;
        this.loading = false;
        this.info.set(data);
        this.emit('changed');
    }
}
