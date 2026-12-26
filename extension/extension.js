import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import GWeather from 'gi://GWeather';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { WeatherClient } from 'resource:///org/gnome/shell/misc/weather.js';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';

import { setVertical } from './boxes.js';
import { attachLocationButton } from './locationButton.js';
import { LocationEditor } from './locationEditor.js';
import { ChosenLocation } from './locationStore.js';
import {
    MANAGED_CLASS,
    PanelSpacing,
    applySpacing,
    isInVerticalPanel,
} from './panelSpacing.js';
import { weatherText } from './weatherText.js';
import { WeatherUpdates } from './weatherUpdates.js';

const TEXT_OPTIONS = {
    hideUnits: 'hide-units',
    showApparent: 'show-apparent-temp',
    hideApparentDecimals: 'hide-apparent-decimals',
    showConditions: 'show-conditions',
};

// A weather client cannot be stopped: it follows settings, services and the
// location for the rest of the session. Use the one of the calendar, and at most
// one of our own.
let ownClient = null;

function weatherClient(dateMenu) {
    return dateMenu._weatherItem?._weatherClient ?? (ownClient ??= new WeatherClient());
}

/** Icon and text of the current weather; hidden while there is none. */
const PanelWeather = GObject.registerClass(
    class PanelWeather extends St.BoxLayout {
        _init(client, settings) {
            super._init({
                visible: false,
                style_class: MANAGED_CLASS,
                y_align: Clutter.ActorAlign.CENTER,
            });
            this._client = client;
            this._settings = settings;

            this._icon = new St.Icon({
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.CENTER,
                style_class: 'system-status-icon custom-weather-icon-spacing',
            });
            this.add_child(this._icon);

            this._label = new St.Label({
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.CENTER,
                style_class: 'clock-label weather_label',
            });
            this._label.clutter_text.y_align = Clutter.ActorAlign.CENTER;
            this.add_child(this._label);

            const changedId = client.connect('changed', () => this._onWeatherChanged());
            const settingsIds = Object.values(TEXT_OPTIONS).map(
                key => settings.connect(`changed::${key}`, () => this._showWeather()));
            this.connect('destroy', () => {
                client.disconnect(changedId);
                settingsIds.forEach(id => settings.disconnect(id));
            });

            this._onWeatherChanged();
        }

        _onWeatherChanged() {
            const { hasLocation, info, loading } = this._client;
            if (!hasLocation || (!loading && !info.is_valid())) this.visible = false;
            else this._showWeather();
        }

        _showWeather() {
            const { hasLocation, info, loading } = this._client;
            // An update empties the data first; the text stays until it is there.
            if (!hasLocation || loading || !info.is_valid()) return;

            const options = Object.fromEntries(Object.entries(TEXT_OPTIONS).map(
                ([option, key]) => [option, this._settings.get_boolean(key)]));
            this._icon.icon_name = info.get_symbolic_icon_name();
            this._label.text = weatherText(info, GWeather.TemperatureUnit.DEFAULT, options);
            this.visible = Boolean(this._icon.icon_name && this._label.text);
        }
    });

export default class TopbarWeather extends Extension {
    // What disable() undoes, each step on its own.
    _undo = [];

    enable() {
        try {
            this._start(Main.panel.statusArea.dateMenu);
        } catch (error) {
            // GNOME Shell never starts an extension again that throws here.
            console.error(`Topbar Weather: cannot start: ${error}`);
            this.disable();
        }
    }

    disable() {
        for (const undo of this._undo.splice(0).reverse()) {
            try {
                undo();
            } catch (error) {
                console.error(`Topbar Weather: ${error}`);
            }
        }
    }

    _start(dateMenu) {
        const settings = this.getSettings();
        const client = weatherClient(dateMenu);

        this._weather = new PanelWeather(client, settings);
        this._undo.push(() => {
            this._weather.destroy();
            this._weather = null;
        });

        this._addToClock(dateMenu, settings);
        this._followPanelSpacing();
        this._addLocationButton(dateMenu, settings);
        this._keepChosenLocation(settings);

        const updates = new WeatherUpdates(client);
        this._undo.push(() => updates.destroy());
    }

    // The clock's place goes to a box with the weather and the clock.
    _addToClock(dateMenu, settings) {
        const clock = dateMenu._clockDisplay;
        const parent = clock.get_parent();
        this._box = new St.BoxLayout({ style_class: 'clock' });
        const box = this._box;

        this._undo.push(() => {
            this._box = null;
            for (const name of ['label-left-margin', 'label-right-margin'])
                clock.remove_style_class_name(name);
            clock.add_style_class_name('clock');
            if (clock.get_parent() === box) box.remove_child(clock);
            if (box.get_parent()) box.get_parent().replace_child(box, clock);
            else if (!clock.get_parent()) parent.add_child(clock);
        });
        parent.replace_child(clock, box);
        clock.remove_style_class_name('clock');
        box.add_child(this._weather);
        box.add_child(clock);

        const order = () => {
            const isAfter = settings.get_boolean('weather-after-clock');
            box.set_child_at_index(this._weather, isAfter ? 1 : 0);
            clock.remove_style_class_name(isAfter ? 'label-left-margin' : 'label-right-margin');
            clock.add_style_class_name(isAfter ? 'label-right-margin' : 'label-left-margin');
        };
        const orderId = settings.connect('changed::weather-after-clock', order);
        this._undo.push(() => settings.disconnect(orderId));
        order();
    }

    // While Dash to Panel is active with a status item spacing, the weather icon
    // and text use it (Dash to Panel spaces the clock itself and leaves the marked
    // weather box alone); otherwise stylesheet.css applies.
    _followPanelSpacing() {
        const spacing = new PanelSpacing(Main.extensionManager, () => this._applySpacing(spacing));
        const mappedId = this._weather.connect('notify::mapped', () => this._applySpacing(spacing));
        this._undo.push(() => {
            this._weather.disconnect(mappedId);
            spacing.destroy();
        });
        this._applySpacing(spacing);
    }

    _applySpacing(spacing) {
        const { _icon: icon, _label: label } = this._weather;
        const isVertical = isInVerticalPanel(this._weather);
        setVertical(this._box, isVertical);
        setVertical(this._weather, isVertical);
        applySpacing(
            { items: [icon, label], boxes: [this._weather], pairs: [[icon, label]] },
            spacing.padding,
            isVertical,
        );
    }

    _addLocationButton(dateMenu, settings) {
        let editor = null;
        const toggleEditor = () => {
            if (editor) {
                editor.destroy();
                return;
            }
            editor = new LocationEditor(dateMenu._weatherItem, settings);
            // The editor is part of the popover and closes with it.
            const openId = dateMenu.menu.connect('open-state-changed', (_menu, isOpen) => {
                if (!isOpen) editor?.destroy();
            });
            editor.onClosed = () => {
                dateMenu.menu.disconnect(openId);
                editor = null;
            };
            editor.open();
        };

        const button = attachLocationButton(dateMenu, toggleEditor);
        this._undo.push(() => button?.destroy());
        this._undo.push(() => editor?.destroy());
    }

    _keepChosenLocation(settings) {
        const location = new ChosenLocation(settings, new Gio.Settings({ schema_id: 'org.gnome.shell.weather' }));
        this._undo.push(() => location.destroy());
        location.keep();
    }
}
