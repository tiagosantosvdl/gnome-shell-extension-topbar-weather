// Status item spacing shared with the modified Dash to Panel of the same maintainer.
//
// Keep this file identical in every extension that uses it (brightness-restore,
// caffeine, freon, topbar-weather). The build sets the UUID's part after the @.
// The contract:
// - While Dash to Panel is active and its `status-icon-padding` is 0 or more,
//   every icon and label gets that margin on each side and no padding, and
//   boxes get no spacing, so items are twice the padding apart; an icon and
//   the readout right after it are half as far apart (one padding).
// - Otherwise (Dash to Panel inactive, removed or set to -1) the extension's
//   own styles apply.
// - Actors marked with MANAGED_CLASS, and their descendants, are styled by the
//   extension only; Dash to Panel leaves them alone.

import Gio from 'gi://Gio';

export const DASH_TO_PANEL_UUID = 'dash-to-panel@tiagosantosvdl.github.io';
export const DASH_TO_PANEL_SCHEMA = 'org.gnome.shell.extensions.dash-to-panel';
export const PADDING_KEY = 'status-icon-padding';
export const MANAGED_CLASS = 'dtp-spacing-managed';

// ExtensionState.ACTIVE (named ENABLED before GNOME 49, same value).
const EXTENSION_ACTIVE = 1;

/**
 * Follows Dash to Panel's item spacing and calls `onChanged` whenever the
 * padding to use may have changed.
 */
export class PanelSpacing {
    /**
     * @param {object} extensionManager - `Main.extensionManager`.
     * @param {Function} onChanged - Called without arguments on changes.
     */
    constructor(extensionManager, onChanged) {
        this._onChanged = onChanged;
        this._extensionManager = extensionManager;
        this._settings = null;
        this._settingsIds = [];

        this._stateId = this._extensionManager.connect('extension-state-changed', (_manager, extension) => {
            if (extension?.uuid === DASH_TO_PANEL_UUID) {
                this._onChanged();
            }
        });
    }

    /**
     * @returns {number|null} Padding in pixels on each side of an item, or
     *   null when the extension should use its own styles.
     */
    get padding() {
        const extension = this._extensionManager.lookup(DASH_TO_PANEL_UUID);
        if (extension?.state !== EXTENSION_ACTIVE) {
            return null;
        }

        const settings = this._getSettings(extension);
        if (!settings) {
            return null;
        }

        const padding = settings.get_int(PADDING_KEY);
        return padding >= 0 ? padding : null;
    }

    _getSettings(extension) {
        if (this._settings) {
            return this._settings;
        }

        // The schema is installed in Dash to Panel's own directory, not the
        // system schema directory; it may also be installed after this
        // extension started.
        let schema = null;
        try {
            const dir = extension.dir.get_child('schemas');
            const source = dir.query_exists(null)
                ? Gio.SettingsSchemaSource.new_from_directory(
                    dir.get_path(),
                    Gio.SettingsSchemaSource.get_default(),
                    false
                )
                : Gio.SettingsSchemaSource.get_default();
            schema = source?.lookup(DASH_TO_PANEL_SCHEMA, true) ?? null;
        } catch (e) {
            console.warn(`Dash to Panel spacing unavailable: ${e.message}`);
        }
        if (!schema?.has_key(PADDING_KEY)) {
            return null;
        }

        this._settings = new Gio.Settings({ settings_schema: schema });
        for (const key of [PADDING_KEY, 'panel-positions']) {
            this._settingsIds.push(this._settings.connect(`changed::${key}`, () => this._onChanged()));
        }
        return this._settings;
    }

    destroy() {
        this._extensionManager.disconnect(this._stateId);
        for (const id of this._settingsIds) {
            this._settings.disconnect(id);
        }
        this._settingsIds = [];
        this._settings = null;
        this._onChanged = () => {};
    }
}

/**
 * @param {object} actor - Clutter actor.
 * @returns {boolean} Whether the actor is in a vertical Dash to Panel panel.
 */
export function isInVerticalPanel(actor) {
    for (let a = actor; a; a = a.get_parent()) {
        if (a.has_style_class_name?.('dashtopanelMainPanel')) {
            return a.has_style_class_name('vertical');
        }
    }
    return false;
}

function setOverride(actor, style) {
    if (actor._panelSpacingOriginalStyle === undefined) {
        actor._panelSpacingOriginalStyle = actor.get_style() ?? null;
    }

    const original = actor._panelSpacingOriginalStyle;
    if (style === null) {
        actor.set_style(original);
        delete actor._panelSpacingOriginalStyle;
    } else {
        actor.set_style(`${original ?? ''}${style}`);
    }
}

/**
 * Applies the shared spacing to an extension's own actors, or restores their
 * original inline styles when `padding` is null.
 *
 * @param {object} actors - `{ items, boxes, pairs }`: icons and labels, the
 *   boxes holding them, and `[icon, readout]` pairs of items shown next to
 *   each other. A pair is half the item gap apart while both are visible;
 *   re-apply when their visibility changes.
 * @param {number|null} padding - From PanelSpacing.padding.
 * @param {boolean} [vertical] - Pad top and bottom instead of left and right.
 */
export function applySpacing({ items = [], boxes = [], pairs = [] }, padding, vertical = false) {
    const half = Math.floor((padding ?? 0) / 2);
    const paddings = new Map(items.map((item) => [item, [padding, padding]]));
    for (const [icon, readout] of pairs) {
        if (icon.visible && readout.visible && paddings.has(icon) && paddings.has(readout)) {
            paddings.get(icon)[1] = half;
            paddings.get(readout)[0] = padding - half;
        }
    }

    for (const [item, [start, end]] of paddings) {
        if (padding === null) {
            setOverride(item, null);
        } else if (vertical) {
            setOverride(item, `padding: 0; margin: ${start}px 0 ${end}px 0;`);
        } else {
            setOverride(item, `padding: 0; margin: 0 ${end}px 0 ${start}px;`);
        }
    }
    for (const box of boxes) {
        setOverride(box, padding === null ? null : 'spacing: 0;');
    }
}
