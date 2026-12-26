// Storing the chosen location for GNOME Shell and GNOME Weather.
import { test } from 'node:test';

import assert from './assert.mjs';
import GLib, { clock } from './mocks/glib.mjs';
import { FakeSettings } from './mocks/settings.mjs';
import { ChosenLocation, setLocation, useAutomaticLocation } from '../../extension/locationStore.js';

const entry = name => new GLib.Variant('(uv)', [2, name]);
const list = names => new GLib.Variant('av', names.map(entry));
const namesIn = settings => settings.get_value('locations').deepUnpack().map(variant => variant.value[1]);

const own = (isManual = false) => new FakeSettings({ 'manual-location': isManual });
const shellWith = (names, isAutomatic = true) =>
    new FakeSettings({ 'locations': list(names), 'automatic-location': isAutomatic });
// GNOME Weather has no setting for the automatic location.
const appWith = names => new FakeSettings({ locations: list(names) });

test('the new location goes first in both lists and replaces the automatic one', () => {
    const [settings, shell, app] = [own(), shellWith(['Gorinchem']), appWith(['Gorinchem', 'Utrecht'])];
    setLocation(settings, shell, app, entry('Sint-Oedenrode'));
    assert.deepEqual(namesIn(shell), ['Sint-Oedenrode', 'Gorinchem']);
    assert.deepEqual(namesIn(app), ['Sint-Oedenrode', 'Gorinchem', 'Utrecht']);
    assert.equal(shell.get_boolean('automatic-location'), false);
    assert.equal(settings.get_boolean('manual-location'), true);
});

test('a location already in the list moves to the front instead of repeating', () => {
    const shell = shellWith(['Gorinchem', 'Utrecht']);
    setLocation(own(), shell, null, entry('Utrecht'));
    assert.deepEqual(namesIn(shell), ['Utrecht', 'Gorinchem']);
});

test('the lists keep ten locations, as GNOME Weather does', () => {
    const names = Array.from({ length: 30 }, (_, i) => `Place ${i}`);
    const [shell, app] = [shellWith(names), appWith(names)];
    setLocation(own(), shell, app, entry('Breda'));
    for (const settings of [shell, app])
        assert.deepEqual(namesIn(settings), ['Breda', ...names.slice(0, 9)]);
});

test('empty lists receive the location, also without GNOME Weather', () => {
    const [shell, app] = [shellWith([]), appWith([])];
    setLocation(own(), shell, app, entry('Gorinchem'));
    assert.deepEqual([namesIn(shell), namesIn(app)], [['Gorinchem'], ['Gorinchem']]);
    const alone = shellWith([]);
    setLocation(own(), alone, null, entry('Gorinchem'));
    assert.deepEqual(namesIn(alone), ['Gorinchem']);
});

test('using the automatic location turns it on for good and keeps the saved list', () => {
    const [settings, shell] = [own(true), shellWith(['Gorinchem'], false)];
    new ChosenLocation(settings, shell).keep();
    useAutomaticLocation(settings, shell);
    assert.equal(shell.get_boolean('automatic-location'), true);
    assert.deepEqual(namesIn(shell), ['Gorinchem']);
});

test('GNOME Weather cannot undo a choice, and without a choice it decides', () => {
    for (const isManual of [true, false]) {
        const [settings, shell] = [own(isManual), shellWith(['Gorinchem'], false)];
        const location = new ChosenLocation(settings, shell);
        for (let minute = 0; minute < 60; minute++) {
            clock.pass(1);
            shell.set_boolean('automatic-location', true);
            assert.equal(shell.get_boolean('automatic-location'), !isManual);
        }
        location.destroy();
        assert.equal(shell.handlerCount(), 0);
    }
});

test('when the last place is removed in GNOME Weather, the automatic location takes over', () => {
    const [settings, shell] = [own(true), shellWith(['Gorinchem'], false)];
    new ChosenLocation(settings, shell).keep();
    // What GNOME Shell does with the app's state.
    const copy = names => {
        shell.set_boolean('automatic-location', true);
        shell.set_value('locations', list(names));
    };
    copy(['Utrecht', 'Gorinchem']);
    assert.equal(shell.get_boolean('automatic-location'), false, 'a place chosen in the app');
    copy([]);
    assert.equal(shell.get_boolean('automatic-location'), true);
    copy(['Utrecht']);
    assert.equal(shell.get_boolean('automatic-location'), true, 'the choice is gone');
});

test('a disk that is full does not keep GNOME Shell busy', () => {
    for (const names of [['Gorinchem'], []]) {
        const [settings, shell] = [own(true), shellWith(names)];
        let writes = 0;
        const failed = [];
        // dconf takes back what it cannot save, and reports that as a change.
        for (const target of [settings, shell]) {
            const set = target.set_boolean.bind(target);
            target.set_boolean = (key, value) => {
                writes++;
                const before = target.get_boolean(key);
                failed.push(() => set(key, before));
                return set(key, value);
            };
        }
        const location = new ChosenLocation(settings, shell);
        location.keep();
        for (let i = 0; i < 1000 && failed.length; i++) failed.shift()();
        assert.equal(failed.length, 0, 'it ends');
        assert.ok(writes < 50, `${writes} writes`);
    }
});
