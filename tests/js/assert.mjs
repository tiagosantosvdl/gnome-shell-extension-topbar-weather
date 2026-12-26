// node:assert/strict, but actors, windows and tree nodes are compared by identity and never
// printed: each leads to all the others, and the message of a failed comparison of two of them can
// take gigabytes of memory.
import strict from 'node:assert/strict';

const isObject = value =>
    (typeof value === 'object' && value !== null) || typeof value === 'function';

const isList = value => value instanceof Map || value instanceof Set;

/** Whether `value` holds only data: no class of its own, no methods. */
function isData(value) {
    if (typeof value === 'function') return false;
    if (isList(value)) return true;
    const name = Object.getPrototypeOf(value)?.constructor?.name ?? 'Object';
    return (
        ['Object', 'Array'].includes(name) &&
        Object.values(value).every(part => typeof part !== 'function')
    );
}

/** The parts of a value isData() accepts, a Map's or Set's in their order. */
const partsOf = value => (isList(value) ? [...value] : value);

/** Whether `value` is made up of data only, as far down as `depth` levels. */
function isAllData(value, depth = 20) {
    if (!isObject(value)) return true;
    return (
        depth > 0 &&
        isData(value) &&
        Object.values(partsOf(value)).every(part => isAllData(part, depth - 1))
    );
}

/** Where two values made up of data and other objects differ, or null. */
function difference(actual, expected, place = 'value', depth = 20) {
    if (Object.is(actual, expected)) return null;
    if (!isObject(actual) || !isObject(expected)) return `${place} differs`;
    if (depth === 0 || !isData(actual) || !isData(expected)) return `${place} is another object`;
    if (Object.getPrototypeOf(actual) !== Object.getPrototypeOf(expected))
        return `${place} is another kind of object`;
    const [parts, others] = [partsOf(actual), partsOf(expected)];
    const keys = Object.keys(others);
    if (Object.keys(parts).length !== keys.length || parts.length !== others.length)
        return `${place} has ${Object.keys(parts).length} parts instead of ${keys.length}`;
    for (const key of keys) {
        if (!Object.hasOwn(parts, key)) return `${place}[${key}] is missing`;
        const found = difference(parts[key], others[key], `${place}[${key}]`, depth - 1);
        if (found) return found;
    }
    return null;
}

function fail(what, message, stackStartFn) {
    if (message instanceof Error) throw message;
    throw new strict.AssertionError({
        message: message ? `${message}: ${what}` : what,
        operator: 'identity',
        stackStartFn,
    });
}

function equal(actual, expected, message) {
    if (!isObject(actual) && !isObject(expected)) return strict.equal(actual, expected, message);
    if (!Object.is(actual, expected)) fail('not the same object', message, equal);
}

function notEqual(actual, expected, message) {
    if (!isObject(actual) || !isObject(expected)) {
        if (Object.is(actual, expected)) strict.notEqual(actual, expected, message);
        return;
    }
    if (actual === expected) fail('the same object', message, notEqual);
}

function deepEqual(actual, expected, message) {
    if (isAllData(actual) && isAllData(expected)) return strict.deepEqual(actual, expected, message);
    const found = difference(actual, expected);
    if (found) fail(found, message, deepEqual);
}

function notDeepEqual(actual, expected, message) {
    if (isAllData(actual) && isAllData(expected))
        return strict.notDeepEqual(actual, expected, message);
    if (!difference(actual, expected)) fail('the same contents', message, notDeepEqual);
}

export default Object.assign((...args) => strict(...args), strict, {
    equal,
    strictEqual: equal,
    notEqual,
    notStrictEqual: notEqual,
    deepEqual,
    deepStrictEqual: deepEqual,
    notDeepEqual,
    notDeepStrictEqual: notDeepEqual,
});
