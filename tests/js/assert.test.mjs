import strict from 'node:assert/strict';
import {test} from 'node:test';

import assert from './assert.mjs';

// What the tests' own assertions (tests/js/assert.mjs) accept, and what they say when they fail

class Actor {
    constructor(name) {
        this.name = name;
        this.others = [];
    }
}

/** Two actors that look alike and lead to each other and to many more. */
function actors() {
    const all = Array.from({length: 200}, () => new Actor('tab'));
    for (const actor of all) actor.others = all;
    return all;
}

const messageOf = check => {
    try {
        check();
    } catch (e) {
        return e.message;
    }
    return null;
};

test('objects are the same only if they are one object, and none is printed', () => {
    const [a, b] = actors();
    assert.equal(a, a);
    assert.notEqual(a, b);
    assert.deepEqual([a, {of: b}], [a, {of: b}]);
    assert.notDeepEqual([a], [b]);
    for (const check of [
        () => assert.equal(a, b),
        () => assert.equal(a, null),
        () => assert.equal(undefined, b, 'named'),
        () => assert.notEqual(a, a),
        () => assert.deepEqual([a, b], [b, a]),
        () => assert.deepEqual([a], [a, b]),
        () => assert.deepEqual([{of: a}], [{of: b}]),
        () => assert.deepEqual(new Map([[a, 1]]), new Map([[b, 1]])),
        () => assert.deepEqual(new Map([[a, 1]]), new Map([[a, 2]])),
        () => assert.deepEqual(new Set([a]), new Set([b])),
        () => assert.deepEqual([{get: () => 1}], [{get: () => 1}]),
        // alike in part: each names what the other lacks
        () => assert.deepEqual([a, {x: undefined}], [a, {y: undefined}]),
        () => assert.deepEqual([a, {}], [a, []]),
        () => assert.deepEqual([a, new Set([1])], [a, new Map([[0, 1]])]),
        () => assert.deepEqual([a, new Set([1])], [a, [1]]),
        () => assert.deepEqual([a, new Array(2)], [a, new Array(3)]),
        () => assert.notDeepEqual([a, {of: b}], [a, {of: b}]),
        () => assert.strictEqual(a, b),
        () => assert.notStrictEqual(a, a),
        () => assert.deepStrictEqual([a], [b]),
    ]) {
        const message = messageOf(check);
        strict.ok(message, String(check));
        strict.ok(message.length < 100, message);
    }
    strict.match(
        messageOf(() => assert.equal(a, b, 'the tab')),
        /^the tab: /
    );
    strict.match(
        messageOf(() => assert.deepEqual([a, a], [a, b])),
        /\[1\]/
    );
});

test('data is compared by value', () => {
    assert.equal(1, 1);
    assert.notEqual(1, 2);
    assert.notEqual(null, {});
    assert.deepEqual({a: [1, {b: null}]}, {a: [1, {b: null}]});
    assert.deepEqual(new Map([[{a: 1}, 2]]), new Map([[{a: 1}, 2]]));
    for (const check of [
        () => assert.equal(1, 2),
        () => assert.equal(1, '1'),
        () => assert.notEqual(1, 1),
        () => assert.deepEqual({a: [1]}, {a: [2]}),
        () => assert.deepEqual([1], [1, 2]),
        () => assert.notDeepEqual([1], [1]),
        () => assert.ok(0),
    ])
        strict.throws(check, {name: 'AssertionError'}, String(check));
});
