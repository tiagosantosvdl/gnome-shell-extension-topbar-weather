// Adds a pencil button to the header of the date menu's Weather section, next
// to the location name. The section is GNOME Shell's WeatherSection; this
// relies on its private `_titleLocation` label and returns null when that
// layout is not found, so a different Shell version only loses the button.
import St from 'gi://St';

export function attachLocationButton(dateMenu, onActivate) {
    const header = dateMenu?._weatherItem?._titleLocation?.get_parent?.();
    if (!header) return null;

    const button = new St.Button({
        style_class: 'topbar-weather-location-button',
        can_focus: true,
        reactive: true,
        track_hover: true,
        accessible_name: 'Change weather location',
        child: new St.Icon({
            icon_name: 'document-edit-symbolic',
            style_class: 'topbar-weather-location-icon',
        }),
    });
    button.connect('clicked', () => onActivate());
    header.add_child(button);

    return { destroy: () => button.destroy() };
}
