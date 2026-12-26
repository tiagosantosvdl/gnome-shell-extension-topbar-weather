// Location search: request URL and validation of the Nominatim answer.
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import assert from './assert.mjs';
import {
    ATTRIBUTION, MAX_RESULTS, SearchHistory, USER_AGENT, buildSearchUrl, isSearchEndpoint, parseResults,
} from '../../extension/locationSearch.js';

const SCHEMA = new URL(
    '../../extension/schemas/org.gnome.shell.extensions.topbar-weather.gschema.xml', import.meta.url);
const ENDPOINT = readFileSync(SCHEMA, 'utf8').match(/name="search-url"[^]*?<default>'(.*?)'<\/default>/)[1];

test('an empty or blank query makes no request', () => {
    assert.equal(buildSearchUrl(ENDPOINT, ''), null);
    assert.equal(buildSearchUrl(ENDPOINT, '   '), null);
    assert.equal(buildSearchUrl(ENDPOINT, undefined), null);
});

test('the server is a setting: another one, or none', () => {
    const url = new URL(buildSearchUrl('http://places.example/find?key=1', 'Breda'));
    assert.deepEqual([url.host, url.pathname, url.searchParams.get('key'), url.searchParams.get('q')],
        ['places.example', '/find', '1', 'Breda']);
    for (const endpoint of ['', ' ', 'nominatim.example/search', 'file:///etc/passwd', 'https://', 'https:///x']) {
        assert.equal(isSearchEndpoint(endpoint), false, endpoint);
        assert.equal(buildSearchUrl(endpoint, 'Breda'), null, endpoint);
    }
});

test('the source of the places is named', () => {
    assert.match(ATTRIBUTION, /© OpenStreetMap contributors/);
});

test('the request asks for at most five results and encodes the query', () => {
    const url = new URL(buildSearchUrl(ENDPOINT, '  Sint-Oedenrode & omgeving '));
    assert.equal(url.origin + url.pathname, 'https://nominatim.openstreetmap.org/search');
    assert.equal(url.searchParams.get('q'), 'Sint-Oedenrode & omgeving');
    assert.equal(url.searchParams.get('limit'), '5');
    assert.equal(MAX_RESULTS, 5);
    assert.match(url.searchParams.get('format'), /^json/);
});

test('requests identify the application', () => {
    assert.ok(USER_AGENT.length > 0);
    assert.ok(!/^(curl|libsoup|Mozilla)/i.test(USER_AGENT));
});

test('results carry a name, a display name and numeric coordinates', () => {
    const body = JSON.stringify([
        { name: 'Gorinchem', display_name: 'Gorinchem, South Holland, Netherlands', lat: '51.8333', lon: '4.9667' },
    ]);
    assert.deepEqual(parseResults(body), [{
        name: 'Gorinchem',
        displayName: 'Gorinchem, South Holland, Netherlands',
        latitude: 51.8333,
        longitude: 4.9667,
    }]);
});

test('names with quotes and apostrophes are kept intact', () => {
    const body = JSON.stringify([
        { name: "Land's End", display_name: "Land's End, Cornwall", lat: '50.0', lon: '-5.7' },
        { name: 'The "Hub"', display_name: 'The "Hub", Somewhere', lat: '1', lon: '2' },
    ]);
    assert.deepEqual(parseResults(body).map(r => r.name), ["Land's End", 'The "Hub"']);
});

test('a missing name falls back to the first part of the display name', () => {
    const body = JSON.stringify([
        { name: '', display_name: 'Station Zuid, Rotterdam, Netherlands', lat: '51.9', lon: '4.5' },
    ]);
    assert.equal(parseResults(body)[0].name, 'Station Zuid');
});

test('entries without usable coordinates or name are dropped', () => {
    const body = JSON.stringify([
        { name: 'North of the pole', display_name: 'x', lat: '91', lon: '0' },
        { name: 'Past the date line', display_name: 'x', lat: '0', lon: '181' },
        { name: 'Not a number', display_name: 'x', lat: 'abc', lon: '0' },
        { name: 'Blank', display_name: 'x', lat: '', lon: '0' },
        { name: 'No longitude', display_name: 'x', lat: '10' },
        { name: '', display_name: '', lat: '10', lon: '10' },
        null,
        'text',
        { name: 'Valid', display_name: 'Valid, Place', lat: '-90', lon: '180' },
    ]);
    assert.deepEqual(parseResults(body).map(r => r.name), ['Valid']);
});

test('at most five results are returned', () => {
    const body = JSON.stringify(Array.from({ length: 8 }, (_, i) => (
        { name: `Place ${i}`, display_name: `Place ${i}, X`, lat: String(i), lon: String(i) })));
    assert.equal(parseResults(body).length, 5);
});

test('an empty answer is an empty list; anything that is not a list is an error', () => {
    assert.deepEqual(parseResults('[]'), []);
    assert.throws(() => parseResults('{"error":"rate limited"}'));
    assert.throws(() => parseResults('<html>Bad gateway</html>'));
    assert.throws(() => parseResults(''));
});

test('results with the same label are listed once, keeping the first', () => {
    const body = JSON.stringify([
        { name: 'Sliedrecht', display_name: 'Sliedrecht, Zuid-Holland, Nederland', lat: '51.83', lon: '4.77' },
        { name: 'Sliedrecht', display_name: 'Sliedrecht, Zuid-Holland, Nederland', lat: '51.82', lon: '4.78' },
        { name: 'Sliedrecht', display_name: 'Sliedrecht, Other, Land', lat: '1', lon: '2' },
    ]);
    const results = parseResults(body);
    assert.equal(results.length, 2);
    assert.equal(results[0].latitude, 51.83);
});

test('names are short and on one line, whatever the server sends', () => {
    const [place] = parseResults(JSON.stringify([{
        name: `  A\n\tB\u0000\u202eC\ud800${'x'.repeat(5000)}`,
        display_name: '😀'.repeat(5000),
        lat: 1,
        lon: 1,
    }]));
    assert.match(place.name, /^A B C x+$/);
    assert.equal(place.name.length, 100);
    assert.equal([...place.displayName].length, 200);
    assert.equal([...place.displayName].every(character => character === '😀'), true, 'whole characters');
});

test('a list of useless entries gives no results', () => {
    const entries = [{}, [], 1, true, null, { lat: {}, lon: [], name: 5, display_name: {} }, { lat: '1e999', lon: 1 }];
    assert.deepEqual(parseResults(JSON.stringify(entries)), []);
});

test('at most one request a second, and none for a search that was answered', () => {
    const history = new SearchHistory();
    assert.equal(history.delay(0), 0, 'the first at once');
    history.requestStarted(5000);
    assert.deepEqual([5000, 5400, 5999.5, 6000, 9000].map(now => history.delay(now)), [1000, 600, 1, 0, 0]);

    assert.equal(history.results('a'), undefined);
    history.remember('a', []);
    assert.deepEqual(history.results('a'), []);
    for (let i = 0; i < 100; i++) history.remember(`place ${i}`, [i]);
    assert.equal(history.results('a'), undefined, 'old answers are dropped');
    assert.deepEqual(history.results('place 99'), [99]);
});
