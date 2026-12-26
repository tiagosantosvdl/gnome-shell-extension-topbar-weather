// The whole extension with GNOME Shell's own weather client, and searches on a
// local server. Started by tests/shell_test.py.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GWeather from 'gi://GWeather?version=4.0';
import Soup from 'gi://Soup?version=3.0';
import System from 'system';

import * as Main from './mocks/main.mjs';
import { errors } from './mocks/signals.mjs';
import { Actor, shellVersion } from './mocks/st.mjs';
import { settings } from './stand-ins/extension.js';
import { geoclue } from './stand-ins/geoclue.js';
import { infos } from './stand-ins/info.js';
import { appSystem } from './stand-ins/shell.js';

const { default: TopbarWeather } = await import('./extension/extension.js');
const { LocationEditor } = await import('./extension/locationEditor.js');

const shellSettings = new Gio.Settings({ schema_id: 'org.gnome.shell.weather' });
const appSettings = new Gio.Settings({ schema_id: 'org.gnome.Weather' });
const locationServices = new Gio.Settings({ schema_id: 'org.gnome.system.location' });
const world = GWeather.Location.get_world();
const extension = new TopbarWeather();

function equal(actual, expected, what) {
    const [found, wanted] = [actual, expected].map(value => JSON.stringify(value));
    if (found !== wanted) throw new Error(`${what}: ${found?.slice(0, 300)} instead of ${wanted?.slice(0, 300)}`);
}

// One test shortens the times of the extension.
const { timeout_add: timeout } = GLib;

const wait = milliseconds => new Promise(resolve => {
    timeout(GLib.PRIORITY_DEFAULT, milliseconds, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    });
});

async function eventually(check, what) {
    for (let i = 0; i < 500; i++) {
        if (check()) return;
        await wait(10);
    }
    throw new Error(`not in 5 seconds: ${what}`);
}

const dateMenu = () => Main.panel.statusArea.dateMenu;
const client = () => dateMenu()._weatherItem._weatherClient;
const find = (actor, name) => [actor, ...actor.children.flatMap(child => find(child, name))]
    .filter(found => found.has_style_class_name(name));
const weather = () => find(dateMenu().clockBox, 'dtp-spacing-managed')[0];
const shownText = () => (weather().visible ? weather()._label.text.replace('\u00a0', ' ') : null);

const place = (name, latitude, longitude) =>
    GWeather.Location.new_detached(name, null, latitude, longitude).serialize();
const setPlaces = (target, ...places) => target.set_value('locations', new GLib.Variant('av', places));
const placesIn = target => target.get_value('locations').deepUnpack().map(serialized => {
    const location = world.deserialize(serialized);
    return [location.get_name(), ...location.get_coords().map(Math.round)];
});

// The search server: `answer` handles each request.
const requests = [];
let answer = null;
const server = new Soup.Server({});
server.listen_local(0, Soup.ServerListenOptions.IPV4_ONLY);
server.add_handler(null, (_server, message, _path, query) => {
    requests.push({
        text: query.q,
        time: GLib.get_monotonic_time() / 1000,
        agent: message.get_request_headers().get_one('User-Agent'),
    });
    answer(message, query);
});
const serverUrl = `${server.get_uris()[0].to_string()}search`;

function reply(message, status, body, type = 'application/json') {
    message.set_status(status, null);
    message.set_response(type, Soup.MemoryUse.COPY, new TextEncoder().encode(body));
}

const found = (...names) => JSON.stringify(names.map((name, i) =>
    ({ name, display_name: `${name}, Netherlands`, lat: `${51 + i}`, lon: '5' })));

const editorBox = () => find(dateMenu()._weatherItem.get_parent(), 'topbar-weather-location-editor')[0];
const inEditor = name => find(editorBox(), `topbar-weather-location-${name}`);
const status = () => inEditor('status')[0].text;
const results = () => inEditor('result').map(button => button.child.text);

async function openEditor() {
    dateMenu().menu.setOpen(true);
    find(dateMenu()._weatherItem, 'topbar-weather-location-button')[0].emit('clicked');
    await eventually(editorBox, 'the editor is open');
}

function search(text) {
    const [entry] = inEditor('entry');
    entry.text = text;
    entry.clutter_text.emit('activate');
}

const tests = {
    'the weather of the chosen place comes from the client of the calendar, however often it starts': async () => {
        setPlaces(shellSettings, place('Breda', 51.6, 4.8));
        equal([infos.length, infos[0].requests], [1, 1], 'the calendar loads it');
        infos[0].finish(6);
        for (let i = 0; i < 5; i++) {
            extension.enable();
            equal(shownText(), '6 °C', 'at once');
            infos[0].finish(6);
            extension.disable();
        }
        equal([infos.length, appSystem.handlerCount()], [1, 1], 'clients, and what keeps them alive');
    },

    'it is hidden when an update fails and when there is no place': async () => {
        setPlaces(shellSettings, place('Breda', 51.6, 4.8));
        extension.enable();
        equal(shownText(), null, 'before the answer');
        infos[0].finish(null);
        equal(shownText(), null, 'after a failure');
        client().update();
        equal(shownText(), null, 'while loading');
        infos[0].finish(7);
        equal(shownText(), '7 °C', 'after an answer');
        setPlaces(shellSettings);
        equal(shownText(), null, 'without a place');
        setPlaces(shellSettings, place('Venlo', 51.4, 6.2));
        infos[0].finish(8);
        equal(shownText(), '8 °C', 'with another place');
    },

    'starting GNOME Weather does not undo a chosen place': async () => {
        locationServices.set_boolean('enabled', true);
        // What the app says while it runs: the location is always automatic.
        const startApp = () => {
            client()._weatherProxy = {
                g_name_owner: ':1.5',
                AutomaticLocation: true,
                Locations: appSettings.get_value('locations').deepUnpack(),
            };
            client()._onWeatherPropertiesChanged();
        };
        const name = () => infos[0].location.get_name();

        extension.enable();
        await openEditor();
        answer = message => reply(message, 200, found('Breda'));
        search('breda');
        await eventually(() => results().length, 'results');
        inEditor('result')[0].emit('clicked');
        startApp();
        await wait(50);
        equal([name(), shellSettings.get_boolean('automatic-location')], ['Breda', false], 'after a choice');

        const places = appSettings.get_value('locations').deepUnpack();
        appSettings.set_value('locations', new GLib.Variant('av', [place('Venlo', 51.4, 6.2), ...places]));
        startApp();
        await wait(50);
        equal([name(), shellSettings.get_boolean('automatic-location')], ['Venlo', false], 'chosen in the app');

        setPlaces(appSettings);
        startApp();
        await eventually(() => name() !== 'Venlo', 'all places removed in the app: the automatic location');
        equal(shellSettings.get_boolean('automatic-location'), true, 'without a place');

        await openEditor();
        search('breda');
        await eventually(() => results().length, 'results again');
        inEditor('result')[0].emit('clicked');
        equal(name(), 'Breda', 'chosen again');

        await openEditor();
        inEditor('automatic')[0].emit('clicked');
        await eventually(() => name() !== 'Breda', 'the automatic location is used');
        startApp();
        await wait(50);
        equal([shellSettings.get_boolean('automatic-location'), name() === 'Breda'], [true, false], 'stays on');
        equal(geoclue.started > 0, true, 'the location service was asked');
    },

    'a place is searched, chosen and stored for GNOME Shell and GNOME Weather': async () => {
        for (const version of [46, 50]) {
            shellVersion(version);
            Main.resetPanel();
            setPlaces(shellSettings, place('Venlo', 51.4, 6.2));
            setPlaces(appSettings, place('Zwolle', 52.5, 6.1));
            extension.enable();
            await openEditor();
            equal(Actor.focus === inEditor('entry')[0].clutter_text, true, 'the entry has the focus');
            equal(inEditor('attribution').map(label => [label.visible, label.text]),
                [[true, 'Places © OpenStreetMap contributors']], 'the source is named');
            answer = message => reply(message, 200, found('Oss', 'Ede'));
            search(`towns ${version}`);
            equal(status(), 'Searching...', 'meanwhile');
            await eventually(() => results().length, 'results');
            equal(results(), ['Oss, Netherlands', 'Ede, Netherlands'], 'the results');
            inEditor('result')[1].emit('clicked');
            equal(editorBox(), undefined, 'the editor closes');
            equal([placesIn(shellSettings), placesIn(appSettings)],
                [[['Ede', 52, 5], ['Venlo', 51, 6]], [['Ede', 52, 5], ['Zwolle', 53, 6]]], 'stored');
            equal(requests.at(-1).agent, 'topbar-weather-gnome-shell-extension', 'the program names itself');
            extension.disable();
        }
    },

    'the server gets one request a second at most, and no search twice': async () => {
        extension.enable();
        await openEditor();
        requests.length = 0;
        answer = (message, { q }) => reply(message, 200, found(q));
        for (let i = 0; i < 30; i++) search('assen');
        await eventually(() => results().length, 'results');
        for (let i = 0; i < 30; i++) search('assen');
        equal(results(), ['assen, Netherlands'], 'they stay');

        search('delft');
        search('gouda');
        await eventually(() => results()[0]?.startsWith('gouda'), 'the last search counts');
        equal(requests.map(({ text }) => text), ['assen', 'gouda'], 'requests');
        equal(requests[1].time - requests[0].time > 990, true, 'a second apart');

        dateMenu().menu.setOpen(false);
        equal(editorBox(), undefined, 'closed with the calendar');
        await openEditor();
        search('assen');
        equal(results(), ['assen, Netherlands'], 'known from before');
        equal(requests.length, 2, 'requests');
    },

    'a bad answer is an error message, and the next search works': async () => {
        extension.enable();
        await openEditor();
        // 20 seconds without an end are half a second here.
        GLib.timeout_add = (priority, milliseconds, callback) => timeout(priority, milliseconds / 40, callback);
        let isFollowed = false;
        const answers = {
            'HTTP 500': message => reply(message, 500, found('Oops')),
            'HTTP 302': message => {
                isFollowed ||= message.get_uri().get_path() !== '/search';
                message.set_redirect(302, `${serverUrl}/elsewhere`);
            },
            'the answer is too long': message => reply(message, 200, `["${'x'.repeat(5e6)}"]`),
            'Unexpected search response': message => reply(message, 200, '{"error": "blocked"}'),
            'no answer in time': message => {
                message.set_status(200, null);
                message.get_response_headers().set_encoding(Soup.Encoding.CHUNKED);
                const drip = () => {
                    message.get_response_body().append(new TextEncoder().encode(' '));
                    message.unpause();
                };
                message.connect('wrote-chunk', () => timeout(GLib.PRIORITY_DEFAULT, 20, () => {
                    drip();
                    return GLib.SOURCE_REMOVE;
                }));
                drip();
            },
        };
        try {
            for (const [error, handler] of Object.entries(answers)) {
                answer = handler;
                search(`bad: ${error}`);
                await eventually(() => status() !== 'Searching...', error);
                equal([status(), results()], [`Search failed: ${error}`, []], error);
            }
        } finally {
            GLib.timeout_add = timeout;
        }
        equal(isFollowed, false, 'a redirect is not followed');
        answer = message => reply(message, 200, found('Tiel'));
        search('tiel');
        await eventually(() => results().length, 'results');
        search('nowhere');
        answer = message => reply(message, 200, '[]');
        await eventually(() => status().startsWith('No locations found'), 'no results');
        equal(results(), [], 'none');
    },

    'closing during a search ends it': async () => {
        extension.enable();
        for (const close of [
            () => dateMenu().menu.setOpen(false),
            () => find(dateMenu()._weatherItem, 'topbar-weather-location-button')[0].emit('clicked'),
            () => inEditor('entry')[0].clutter_text.emit('key-press-event', { get_key_symbol: () => 0xff1b }),
            () => extension.disable(),
        ]) {
            await openEditor();
            let isAsked = false;
            answer = message => {
                isAsked = true;
                message.pause();
            };
            search(`closed ${GLib.uuid_string_random()}`);
            await eventually(() => isAsked, 'the server is asked');
            close();
            equal(editorBox(), undefined, 'closed');
            await wait(30);
        }
        equal(dateMenu().menu.handlerCount(), 0, 'handlers of the calendar');
    },

    // Until the next login after the upgrade: version 9 runs and loads this file.
    'the editor finds the settings itself when version 9 opens it': async () => {
        extension.enable();
        const editor = new LocationEditor(dateMenu()._weatherItem);
        editor.open();
        answer = message => reply(message, 200, found('Assen'));
        search('from version 9');
        await eventually(() => results().length, 'results');
        inEditor('result')[0].emit('clicked');
        equal(placesIn(shellSettings), [['Assen', 51, 5]], 'stored');
        equal(settings.get_boolean('manual-location'), true, 'remembered');
    },

    'without a search server the automatic location remains': async () => {
        settings.set_string('search-url', '');
        extension.enable();
        requests.length = 0;
        await openEditor();
        equal([inEditor('entry')[0].visible, status()], [false, 'The location search is switched off.'], 'the editor');
        equal(Actor.focus === inEditor('automatic')[0], true, 'the focus');
        search('breda');
        await wait(50);
        equal(requests.length, 0, 'requests');
        inEditor('automatic')[0].emit('clicked');
        equal(shellSettings.get_boolean('automatic-location'), true, 'it is on');
    },
};

const loop = new GLib.MainLoop(null, false);
let failures = 0;

async function run() {
    for (const [name, test] of Object.entries(tests)) {
        for (const target of [settings, shellSettings, appSettings, locationServices])
            target.settings_schema.list_keys().forEach(key => target.reset(key));
        settings.set_string('search-url', serverUrl);
        infos.length = 0;
        appSystem._handlers = new Map();
        geoclue.started = 0;
        shellVersion(50);
        Main.resetPanel();
        try {
            await test();
            equal(errors.splice(0).map(String), [], 'exceptions in signal handlers');
            print(`ok ${name}`);
        } catch (error) {
            failures++;
            print(`FAILED ${name}: ${error.message}\n${error.stack}`);
        }
        extension.disable();
    }
}

run().catch(error => {
    failures++;
    print(error);
}).finally(() => loop.quit());
await loop.runAsync();
print(failures ? `${failures} failed` : 'all passed');
System.exit(failures ? 1 : 0);
