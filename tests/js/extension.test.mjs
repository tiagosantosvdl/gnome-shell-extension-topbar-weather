// Runs the real extension with stand-ins for GNOME Shell (./mocks).
import { afterEach, beforeEach, test } from 'node:test';

import assert from './assert.mjs';
import { dashToPanelSettings, resetGio, shellWeatherSettings } from './mocks/gio.mjs';
import { clock, sources } from './mocks/glib.mjs';
import { resetSettings, settings } from './mocks/extension.mjs';
import * as Main from './mocks/main.mjs';
import { errors } from './mocks/signals.mjs';
import St, { shellVersion } from './mocks/st.mjs';
import { WeatherClient } from './mocks/weather.mjs';

import TopbarWeather from '../../extension/extension.js';

const DTP = 'dash-to-panel@tiagosantosvdl.github.io';
const dtpDir = { get_child: () => ({ query_exists: () => true, get_path: () => '/dtp/schemas' }) };
const MILD = { temp: 6, apparent: 4.6, sky: 'Partly cloudy', icon: 'weather-few-clouds-symbolic' };

let extension = null;
let isEnabled = false;

const dateMenu = () => Main.panel.statusArea.dateMenu;
const client = () => dateMenu()._weatherItem._weatherClient;
const clockLabel = () => dateMenu()._clockDisplay;
const topBox = () => dateMenu().clockBox.get_children()[1];
const weatherBox = () => topBox().get_children().find(c => c.has_style_class_name('dtp-spacing-managed'));
const shownText = () => (weatherBox().visible ? weatherBox()._label.text.replaceAll('\u00a0', ' ') : null);
const styles = () => [weatherBox()._icon.style, weatherBox()._label.style];

function enable() {
    extension.enable();
    isEnabled = true;
}

function disable() {
    extension.disable();
    isEnabled = false;
}

function setDashToPanel(state) {
    Main.extensionManager.set(DTP, state === undefined ? undefined : { state, dir: dtpDir });
}

beforeEach(() => {
    shellVersion(50);
    Main.resetPanel();
    resetGio();
    resetSettings();
    extension = new TopbarWeather({});
});

afterEach(() => {
    if (isEnabled) disable();
    setDashToPanel(undefined);
    assert.deepEqual(errors.splice(0).map(String), [], 'exceptions in signal handlers');
});

test('the weather sits before the clock inside the clock box by default, and after it on request', () => {
    enable();
    client().finish(MILD);
    assert.deepEqual(topBox().get_children(), [weatherBox(), clockLabel()]);
    assert.ok(clockLabel().has_style_class_name('label-left-margin'));
    assert.equal(shownText(), '6 °C');

    settings.current.set_boolean('weather-after-clock', true);
    assert.deepEqual(topBox().get_children(), [clockLabel(), weatherBox()]);
    assert.ok(clockLabel().has_style_class_name('label-right-margin'));
    assert.ok(!clockLabel().has_style_class_name('label-left-margin'));

    settings.current.set_boolean('weather-after-clock', false);
    assert.deepEqual(topBox().get_children(), [weatherBox(), clockLabel()]);
    assert.ok(!clockLabel().has_style_class_name('label-right-margin'));
});

test('starting and stopping again and again leaves nothing behind', () => {
    const managerHandlers = Main.extensionManager.handlerCount();
    const created = WeatherClient.created;
    for (let i = 0; i < 5; i++) {
        setDashToPanel(1);
        enable();
        disable();
        assert.deepEqual([
            client().handlerCount(), settings.current.handlerCount(), shellWeatherSettings.handlerCount(),
            dashToPanelSettings.handlerCount(), Main.extensionManager.handlerCount() - managerHandlers,
            dateMenu().menu.handlerCount(), sources.size,
        ], [0, 0, 0, 0, 0, 0, 0]);
    }
    assert.equal(WeatherClient.created, created, 'GNOME Shell cannot stop a weather client');
});

test('stopping gives the clock back as it was', () => {
    const before = [...clockLabel().styleClasses];
    for (const isAfter of [false, true]) {
        settings.current.set_boolean('weather-after-clock', isAfter);
        enable();
        assert.ok(topBox().has_style_class_name('clock'));
        const weather = weatherBox();
        disable();
        assert.equal(topBox(), clockLabel());
        assert.deepEqual([...clockLabel().styleClasses], before);
        assert.equal(weather.isDestroyed, true);
    }
    // A change after that must not reach the destroyed widget.
    settings.current.set_boolean('hide-units', true);
});

test('a start that fails leaves the panel as it was, and the next unlock starts it', t => {
    const log = t.mock.method(console, 'error', () => {});
    settings.current.values['manual-location'] = true;
    shellWeatherSettings.values = {};
    // GNOME Shell does not start an extension again whose enable() throws.
    enable();
    assert.match(log.mock.calls.map(call => call.arguments[0]).join('\n'), /^Topbar Weather: cannot start: .*Unknown key/);
    assert.equal(topBox(), clockLabel());
    assert.equal(sources.size, 0);
    assert.equal(client().handlerCount(), 0);
    disable();

    resetGio();
    enable();
    client().finish(MILD);
    assert.equal(shownText(), '6 °C');
});

test('stopping works when another extension moved the clock or the box', t => {
    t.mock.method(console, 'error', () => {});
    enable();
    const elsewhere = new St.BoxLayout();
    topBox().remove_child(clockLabel());
    elsewhere.add_child(clockLabel());
    disable();
    assert.equal(sources.size, 0);
    assert.equal(client().handlerCount(), 0);

    Main.resetPanel();
    enable();
    dateMenu().clockBox.remove_child(topBox());
    disable();
    assert.equal(clockLabel().get_parent(), dateMenu().clockBox, 'the clock is not lost');
    assert.equal(sources.size, 0);

    enable();
    client().finish(MILD);
    disable();
});

test('the weather is shown only while there is data for a location', () => {
    settings.current.values['show-apparent-temp'] = true;
    enable();
    assert.equal(shownText(), null, 'before the first answer');
    client().finish(null);
    assert.equal(shownText(), null, 'no network: no clear sky');

    client().update();
    client().finish(MILD);
    assert.equal(shownText(), '6 °C (4.6 °C)');

    client().hasLocation = false;
    client().emit('changed');
    assert.equal(shownText(), null, 'no location');
});

test('the text stays while newer data is loaded', () => {
    enable();
    client().finish(MILD);
    client().update();
    settings.current.set_boolean('hide-units', true);
    assert.equal(shownText(), '6 °C');
    client().finish({ ...MILD, temp: 7 });
    assert.equal(shownText(), '7');
});

test('settings change the text at once, without a request', () => {
    enable();
    client().finish(MILD);
    const { requests } = client();
    settings.current.set_boolean('show-apparent-temp', true);
    assert.equal(shownText(), '6 °C (4.6 °C)');
    settings.current.set_boolean('hide-apparent-decimals', true);
    assert.equal(shownText(), '6 °C (5 °C)');
    settings.current.set_boolean('hide-units', true);
    assert.equal(shownText(), '6 (5)');
    settings.current.set_boolean('show-conditions', true);
    assert.equal(shownText(), '6 (5), partly cloudy');
    // `dconf update` notifies every key without a change.
    settings.current.notifyAll();
    shellWeatherSettings.notifyAll();
    assert.equal(shownText(), '6 (5), partly cloudy');
    assert.equal(client().requests, requests);
});

test('data the calendar has already is shown at the start', () => {
    client().update();
    client().finish(MILD);
    enable();
    assert.equal(shownText(), '6 °C');
    assert.equal(client().requests, 2, 'and is renewed');
});

// Minutes at which the extension asks for the weather, when each answer takes some seconds.
function requestMinutes(answerSeconds, data, minutes) {
    const asked = [];
    let since = 0;
    for (let second = 1; second <= minutes * 60; second++) {
        clock.pass(1 / 60);
        if (client().isPending && since === null) {
            since = second;
            asked.push(second / 60);
        }
        if (since !== null && second - since >= answerSeconds) {
            client().finish(data);
            since = null;
        }
    }
    return asked;
}

test('the weather is renewed before the calendar finds it too old, which is after ten minutes', () => {
    for (const answerSeconds of [0, 2, 25]) {
        enable();
        assert.deepEqual(requestMinutes(answerSeconds, MILD, 40), [9, 18, 27, 36], `answers after ${answerSeconds} s`);
        disable();
        const { requests } = client();
        clock.pass(60);
        assert.equal(client().requests, requests, 'not after the end');
    }
});

test('without an answer it tries again after 1, 2, 4 and 8 minutes, then as usual', () => {
    for (const answerSeconds of [0, 2, 25]) {
        enable();
        assert.deepEqual(requestMinutes(answerSeconds, null, 40), [1, 3, 7, 15, 24, 33],
            `failures after ${answerSeconds} s`);
        assert.equal(shownText(), null);
        clock.pass(2);
        client().finish(MILD);
        assert.equal(shownText(), '6 °C');
        clock.pass(8);
        assert.equal(client().isPending, false, 'back to nine minutes');
        clock.pass(1);
        assert.equal(client().isPending, true);
        client().finish(MILD);
        disable();
    }
});

test('the weather is renewed within a minute after a suspend, also with a clock that was set back', () => {
    enable();
    client().finish(MILD);
    clock.pass(1);
    clock.suspend(8 * 60);
    clock.pass(1);
    assert.equal(client().requests, 2);
    client().finish(MILD);
    clock.suspend(-3 * 60);
    clock.pass(1);
    assert.equal(client().requests, 3);
});

test('an error of the weather client does not end the updates or leave a timer behind', t => {
    const log = t.mock.method(console, 'error', () => {});
    const update = t.mock.method(client(), 'update', () => {
        throw new Error('no service');
    });
    enable();
    assert.equal(log.mock.callCount(), 1, 'at the start');
    clock.pass(9);
    assert.equal(log.mock.callCount(), 2, 'later');
    assert.equal(sources.size, 1);
    update.mock.restore();
    clock.pass(9);
    assert.equal(client().isPending, true, 'the updates go on');
    disable();
    assert.equal(sources.size, 0);
});

test('own styles without Dash to Panel, while it is disabled, or at theme default', () => {
    dashToPanelSettings.values['status-icon-padding'] = 4;
    enable();
    assert.deepEqual(styles(), [null, null], 'not installed');

    setDashToPanel(2);
    assert.deepEqual(styles(), [null, null], 'disabled');

    dashToPanelSettings.values['status-icon-padding'] = -1;
    setDashToPanel(1);
    assert.deepEqual(styles(), [null, null], 'theme default');
});

test('follows the Dash to Panel spacing while it is active, and live changes', () => {
    setDashToPanel(1);
    dashToPanelSettings.set_value('status-icon-padding', 4);
    enable();
    assert.deepEqual(styles(), ['padding: 0; margin: 0 2px 0 4px;', 'padding: 0; margin: 0 4px 0 2px;']);
    assert.equal(weatherBox().style, 'spacing: 0;');

    dashToPanelSettings.set_value('status-icon-padding', 2);
    assert.deepEqual(styles(), ['padding: 0; margin: 0 1px 0 2px;', 'padding: 0; margin: 0 2px 0 1px;']);

    setDashToPanel(2);
    assert.deepEqual(styles(), [null, null]);
    assert.equal(weatherBox().style, null);
});

test('in a vertical panel the clock goes below the weather, in every GNOME Shell version', () => {
    for (const version of [46, 47, 48, 49, 50, 51]) {
        shellVersion(version);
        Main.resetPanel();
        const panel = new St.BoxLayout({ style_class: 'dashtopanelMainPanel vertical' });
        panel.add_child(dateMenu().clockBox);
        enable();
        const isVertical = box => (version < 48 ? box.vertical : box.orientation === 1);
        assert.deepEqual([topBox(), weatherBox()].map(isVertical), [true, true]);

        // The panel moves to the bottom.
        panel.remove_style_class_name('vertical');
        weatherBox().emit('notify::mapped');
        assert.deepEqual([topBox(), weatherBox()].map(isVertical), [false, false]);
        disable();
    }
});

test('a chosen location stays when GNOME Weather switches the automatic one on', () => {
    settings.current.values['manual-location'] = true;
    shellWeatherSettings.values['automatic-location'] = true;
    enable();
    assert.equal(shellWeatherSettings.get_boolean('automatic-location'), false, 'switched on while stopped');
    shellWeatherSettings.set_boolean('automatic-location', true);
    assert.equal(shellWeatherSettings.get_boolean('automatic-location'), false);

    settings.current.set_boolean('manual-location', false);
    shellWeatherSettings.set_boolean('automatic-location', true);
    assert.equal(shellWeatherSettings.get_boolean('automatic-location'), true, 'without a choice it is left alone');
});

function locationButtons() {
    return dateMenu()._weatherItem._titleLocation.get_parent().get_children()
        .filter(c => c.has_style_class_name('topbar-weather-location-button'));
}

test('the Weather section gets a change-location button next to the location, removed on disable', () => {
    const header = dateMenu()._weatherItem._titleLocation.get_parent();
    enable();
    assert.equal(locationButtons().length, 1);
    assert.deepEqual(header.get_children().slice(-2), [dateMenu()._weatherItem._titleLocation, locationButtons()[0]]);
    disable();
    assert.equal(locationButtons().length, 0);
});

test('without a Weather section in the date menu there is no button, and one weather client for all starts', () => {
    delete dateMenu()._weatherItem;
    const created = WeatherClient.created;
    for (let i = 0; i < 3; i++) {
        enable();
        assert.ok(weatherBox());
        disable();
    }
    assert.equal(WeatherClient.created, created + 1);
});
