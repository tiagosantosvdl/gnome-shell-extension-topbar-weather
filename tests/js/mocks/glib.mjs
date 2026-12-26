let nextId = 0;
export const sources = new Map();

// The computer's clock keeps running during suspend; timers do not.
export const clock = {
    minutes: 1e6,
    awakeSeconds: 0,
    pass(minutes) {
        for (let second = 1; second <= minutes * 60; second++) {
            this.minutes += 1 / 60;
            this.awakeSeconds++;
            for (const [id, source] of [...sources]) {
                if (++source.elapsed < source.seconds || !sources.has(id)) continue;
                source.elapsed = 0;
                if (!source.callback()) sources.delete(id);
            }
        }
    },
    suspend(minutes) {
        this.minutes += minutes;
    },
};

// Variant as GJS exposes it for the cases used: av lists of boxed variants.
class Variant {
    constructor(type, value) {
        this.type = type;
        this.value = value;
    }

    deepUnpack() {
        return this.value;
    }

    n_children() {
        return this.value.length;
    }

    equal(other) {
        return JSON.stringify(this.value) === JSON.stringify(other.value);
    }
}

export default {
    Variant,
    PRIORITY_LOW: 300,
    SOURCE_CONTINUE: true,
    get_real_time: () => clock.minutes * 60e6,
    get_monotonic_time: () => clock.awakeSeconds * 1e6,
    timeout_add_seconds(_priority, seconds, callback) {
        sources.set(++nextId, { seconds, callback, elapsed: 0 });
        return nextId;
    },
    source_remove(id) {
        if (!sources.delete(id)) throw new Error(`Unknown source ${id}`);
    },
};
