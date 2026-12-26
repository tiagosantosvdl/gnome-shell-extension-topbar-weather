import { Signals } from './signals.mjs';

// Settings that, like GSettings, refuse keys they do not have.
export class FakeSettings extends Signals {
    constructor(values) {
        super();
        this.values = values;
    }

    _check(key) {
        if (!(key in this.values)) throw new Error(`Unknown key ${key}`);
    }

    _get(key) {
        this._check(key);
        return this.values[key];
    }

    _set(key, value) {
        this._check(key);
        this.values[key] = value;
        this.emit(`changed::${key}`, key);
        return true;
    }

    get_boolean(key) {
        return this._get(key);
    }

    get_int(key) {
        return this._get(key);
    }

    get_string(key) {
        return this._get(key);
    }

    get_value(key) {
        return this._get(key);
    }

    set_boolean(key, value) {
        return this._set(key, value);
    }

    set_value(key, value) {
        return this._set(key, value);
    }

    /** `dconf update` notifies every key without changing a value. */
    notifyAll() {
        for (const key of Object.keys(this.values)) this.emit(`changed::${key}`, key);
    }
}
