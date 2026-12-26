import St from './st.mjs';
import { Signals } from './signals.mjs';
import { WeatherClient } from './weather.mjs';

class Menu extends Signals {
    isOpen = false;

    setOpen(isOpen) {
        this.isOpen = isOpen;
        this.emit('open-state-changed', isOpen);
    }
}

// The date menu: the clock box with indicator pad, clock label and notification
// bell, and the calendar popover with the Weather section.
export const panel = { statusArea: {} };

export function resetPanel() {
    const clockBox = new St.BoxLayout({ style_class: 'clock-display-box' });
    const clockDisplay = new St.Label({ style_class: 'clock' });
    clockBox.add_child(new St.BoxLayout());
    clockBox.add_child(clockDisplay);
    clockBox.add_child(new St.Icon({ style_class: 'messages-indicator' }));

    const header = new St.BoxLayout({ style_class: 'weather-header-box' });
    const titleLocation = new St.Label({ style_class: 'weather-header location' });
    header.add_child(new St.Label({ style_class: 'weather-header' }));
    header.add_child(titleLocation);
    const weatherItem = new St.Button({ child: header });
    new St.BoxLayout().add_child(weatherItem);
    Object.assign(weatherItem, { _titleLocation: titleLocation, _weatherClient: new WeatherClient() });

    panel.statusArea.dateMenu = {
        _clockDisplay: clockDisplay,
        _weatherItem: weatherItem,
        clockBox,
        menu: new Menu(),
    };
}
resetPanel();

// Extension manager: only Dash to Panel's state matters; state 1 is ACTIVE.
class ExtensionManager extends Signals {
    extensions = new Map();

    lookup(uuid) {
        return this.extensions.get(uuid);
    }

    set(uuid, extension) {
        if (extension) this.extensions.set(uuid, { uuid, ...extension });
        else this.extensions.delete(uuid);
        this.emit('extension-state-changed', this.extensions.get(uuid) ?? { uuid });
    }
}

export const extensionManager = new ExtensionManager();
