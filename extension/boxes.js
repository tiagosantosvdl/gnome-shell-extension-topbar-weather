import Clutter from 'gi://Clutter';

/**
 * St.BoxLayout has no `orientation` before GNOME Shell 48 and no `vertical` from
 * GNOME Shell 51.
 *
 * @param {object} box - St.BoxLayout.
 * @param {boolean} vertical - Whether its children go below each other.
 */
export function setVertical(box, vertical) {
    if ('orientation' in box)
        box.orientation = vertical ? Clutter.Orientation.VERTICAL : Clutter.Orientation.HORIZONTAL;
    else
        box.vertical = vertical;
}
