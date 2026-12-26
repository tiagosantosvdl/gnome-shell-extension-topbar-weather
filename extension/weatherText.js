// The weather as text for the panel. No GNOME imports; `info` is a GWeather.Info
// with valid data.

// A number as the language writes it: 12, -0.4 or 12,7.
const NUMBER = /[-\u2212]?\p{Nd}+(?:[.,\u066b]\p{Nd}+)?/u;

function temperature(text, hideUnits) {
    const number = text.match(NUMBER)?.[0];
    // "--" and "Unknown" have no number.
    if (!number) return '';
    return hideUnits ? number : text;
}

function apparentTemperature(info, unit, options) {
    const [known, value] = info.get_value_apparent(unit);
    if (!known) return '';
    const text = info.get_apparent();
    return temperature(
        options.hideApparentDecimals ? text.replace(NUMBER, String(Math.round(value))) : text,
        options.hideUnits);
}

function conditions(info) {
    const text = info.get_conditions();
    if (text && text !== '-') return text.toLowerCase();
    const [known] = info.get_value_sky();
    return known ? info.get_sky().toLowerCase() : '';
}

/**
 * @param {object} info - GWeather.Info.
 * @param {number} unit - GWeather.TemperatureUnit.DEFAULT: the unit of the
 *   user's settings, which the library's texts use as well.
 * @param {object} options - Booleans `hideUnits`, `showApparent`,
 *   `hideApparentDecimals` and `showConditions`.
 * @returns {string} For example "12 °C (9.4 °C), light rain"; what is not known
 *   is left out.
 */
export function weatherText(info, unit, options) {
    const apparent = options.showApparent && apparentTemperature(info, unit, options);
    const temperatures = [
        temperature(info.get_temp_summary(), options.hideUnits),
        apparent && `(${apparent})`,
    ].filter(Boolean).join(' ');
    return [temperatures, options.showConditions && conditions(info)].filter(Boolean).join(', ');
}
