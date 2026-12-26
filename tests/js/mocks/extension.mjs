import { FakeSettings } from './settings.mjs';

export const settings = { current: null };

export function resetSettings(values = {}) {
    settings.current = new FakeSettings({
        'weather-after-clock': false,
        'show-apparent-temp': false,
        'hide-units': false,
        'hide-apparent-decimals': false,
        'show-conditions': false,
        'manual-location': false,
        'search-url': 'https://search.example/search',
        ...values,
    });
}

export class Extension {
    constructor(metadata) {
        this.metadata = metadata;
    }

    getSettings() {
        return settings.current;
    }
}
