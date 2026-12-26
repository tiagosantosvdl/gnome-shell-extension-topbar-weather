// The weather as text in the panel.
import { test } from 'node:test';

import assert from './assert.mjs';
import { FakeInfo } from './mocks/weather.mjs';
import { weatherText } from '../../extension/weatherText.js';

const ALL = { hideUnits: false, showApparent: true, hideApparentDecimals: true, showConditions: true };

function text(data, options, look = {}) {
    const info = Object.assign(new FakeInfo(), look);
    info.set(data);
    return weatherText(info, 0, options).replaceAll('\u00a0', ' ');
}

test('the temperature, with what the settings add', () => {
    const data = { temp: 12, apparent: 9.4, conditions: 'Light rain', sky: 'Overcast' };
    assert.equal(text(data, {}), '12 °C');
    assert.equal(text(data, { hideUnits: true }), '12');
    assert.equal(text(data, { showApparent: true }), '12 °C (9.4 °C)');
    assert.equal(text(data, { showApparent: true, hideUnits: true }), '12 (9.4)');
    assert.equal(text(data, { showApparent: true, hideApparentDecimals: true }), '12 °C (9 °C)');
    assert.equal(text(data, { showApparent: true, hideApparentDecimals: true, hideUnits: true }), '12 (9)');
    assert.equal(text(data, { showConditions: true }), '12 °C, light rain');
    assert.equal(text(data, ALL), '12 °C (9 °C), light rain');
    assert.equal(text({ ...data, conditions: '-' }, { showConditions: true }), '12 °C, overcast');
});

test('the apparent temperature is rounded to the nearest number in every language', () => {
    const options = { showApparent: true, hideApparentDecimals: true, hideUnits: true };
    for (const decimalPoint of ['.', ',', '\u066b']) {
        for (const [apparent, rounded] of [[12.7, '13'], [12.4, '12'], [-0.4, '0'], [-3.6, '-4'], [0, '0']])
            assert.equal(text({ temp: 1, apparent }, options, { decimalPoint }), `1 (${rounded})`);
    }
});

test('every unit is shown and hidden', () => {
    for (const unit of ['°C', '°F', '\u212a']) {
        const data = { temp: 280, apparent: 279.6 };
        assert.equal(text(data, { showApparent: true, hideUnits: true }, { unit }), '280 (279.6)');
        assert.equal(text(data, ALL, { unit }), `280 ${unit} (280 ${unit})`);
    }
});

test('what is not known is left out, in every language', () => {
    for (const unknown of ['Unknown', 'Onbekend']) {
        const look = { unknown };
        assert.equal(text({ temp: 12 }, ALL, look), '12 °C');
        assert.equal(text({ temp: 12, sky: 'Few clouds' }, ALL, look), '12 °C, few clouds');
        assert.equal(text({ sky: 'Few clouds' }, ALL, look), 'few clouds');
        assert.equal(text({}, ALL, look), '');
        assert.equal(text(null, ALL, look), '', 'no data at all');
    }
});
