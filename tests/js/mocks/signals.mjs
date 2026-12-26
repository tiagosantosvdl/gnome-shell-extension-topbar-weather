// GObject-style signals. Handlers of `emit` get the object first, those of the
// Shell's own EventEmitter classes as well. An exception in a handler is logged
// and does not reach the caller of `emit`; here it goes to `errors`.
let nextId = 0;
export const errors = [];

export class Signals {
    connect(name, callback) {
        this._handlers ??= new Map();
        this._handlers.set(++nextId, { name, callback });
        return nextId;
    }

    disconnect(id) {
        if (!this._handlers?.delete(id)) throw new Error(`Unknown handler ${id}`);
    }

    emit(name, ...args) {
        for (const [id, handler] of [...(this._handlers ?? [])]) {
            if (handler.name !== name || !this._handlers.has(id)) continue;
            try {
                handler.callback(this, ...args);
            } catch (error) {
                errors.push(error);
            }
        }
    }

    handlerCount(name) {
        return [...(this._handlers?.values() ?? [])].filter(handler => !name || handler.name === name).length;
    }
}
