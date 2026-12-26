import { Signals } from './signals.mjs';

// Actors as St and Clutter have them: ordered children, style classes and an
// inline style. Like the real ones they refuse properties they do not have, and
// children of others.
const PROPERTIES = {
    visible: true,
    reactive: false,
    can_focus: false,
    track_hover: false,
    x_expand: false,
    x_align: 0,
    y_align: 0,
    accessible_name: null,
};

export class Actor extends Signals {
    constructor(...args) {
        super();
        this.children = [];
        this.parent = null;
        this.styleClasses = new Set();
        this.style = null;
        this.isDestroyed = false;
        Object.assign(this, PROPERTIES, this.constructor.properties);
        this._init(...args);
    }

    _init({ style_class: styleClass = '', ...properties } = {}) {
        for (const name of styleClass.split(' ').filter(Boolean)) this.styleClasses.add(name);
        for (const [name, value] of Object.entries(properties)) {
            if (!(name in PROPERTIES) && !(name in (this.constructor.properties ?? {})))
                throw new Error(`No property ${name} on ${this.constructor.name}`);
            this[name] = value;
        }
    }

    _checkChild(child) {
        if (child.parent !== this) throw new Error('not a child of this actor');
    }

    add_child(child) {
        this.insert_child_at_index(child, this.children.length);
    }

    insert_child_at_index(child, index) {
        if (child.parent) throw new Error('the actor has a parent already');
        if (child.isDestroyed) throw new Error('the actor is destroyed');
        child.parent = this;
        this.children.splice(index, 0, child);
    }

    insert_child_above(child, sibling) {
        this._checkChild(sibling);
        this.insert_child_at_index(child, this.children.indexOf(sibling) + 1);
    }

    set_child_at_index(child, index) {
        this._checkChild(child);
        this.children.splice(this.children.indexOf(child), 1);
        this.children.splice(index, 0, child);
    }

    remove_child(child) {
        this._checkChild(child);
        this.children.splice(this.children.indexOf(child), 1);
        child.parent = null;
    }

    replace_child(old, replacement) {
        this._checkChild(old);
        const index = this.children.indexOf(old);
        this.remove_child(old);
        this.insert_child_at_index(replacement, index);
    }

    get_parent() {
        return this.parent;
    }

    get_children() {
        return [...this.children];
    }

    add_style_class_name(name) {
        this.styleClasses.add(name);
    }

    remove_style_class_name(name) {
        this.styleClasses.delete(name);
    }

    has_style_class_name(name) {
        return this.styleClasses.has(name);
    }

    get_style() {
        return this.style;
    }

    set_style(style) {
        this.style = style;
    }

    grab_key_focus() {
        Actor.focus = this;
    }

    destroy_all_children() {
        for (const child of [...this.children]) child.destroy();
    }

    destroy() {
        if (this.isDestroyed) throw new Error('the actor is destroyed already');
        this.emit('destroy');
        this.destroy_all_children();
        this.parent?.remove_child(this);
        this.isDestroyed = true;
    }
}

// The property of GNOME Shell 48 and later; shellVersion(46) switches to the one
// before.
class BoxLayout extends Actor {
    static properties = { orientation: 0 };
}

export function shellVersion(version) {
    BoxLayout.properties = version < 48 ? { vertical: false } : { orientation: 0 };
}

class Label extends Actor {
    static properties = { text: '' };
    clutter_text = {};
}

class Icon extends Actor {
    static properties = { icon_name: null };
}

class Button extends Actor {
    static properties = { label: null, child: null };

    _init(properties) {
        super._init(properties);
        if (this.child) this.add_child(this.child);
    }
}

class Entry extends Actor {
    static properties = { hint_text: '', text: '' };
    clutter_text = new Actor();
}

export default { BoxLayout, Button, Entry, Icon, Label };
