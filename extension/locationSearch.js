// Location search against an OpenStreetMap Nominatim server: request URL, checks
// on the answer, and the limits of the server's usage policy
// (https://operations.osmfoundation.org/policies/nominatim/). No GNOME imports;
// locationRequest.js sends the request.

export const USER_AGENT = 'topbar-weather-gnome-shell-extension';
// The policy asks for it, and so does the licence of the data.
export const ATTRIBUTION = 'Places © OpenStreetMap contributors';
export const MAX_RESULTS = 5;

const REQUEST_SPACING_MS = 1000;
const MAX_ANSWERS = 20;
const MAX_NAME_LENGTH = 100;
const MAX_LABEL_LENGTH = 200;
// Line breaks, control characters, characters that turn the text direction, and
// halves of a character.
const UNWANTED = /[\s\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]+/gu;

/**
 * @param {string} endpoint - Setting `search-url`.
 * @returns {boolean} Whether places can be searched there.
 */
export function isSearchEndpoint(endpoint) {
    return /^https?:\/\/[^/\s]/i.test(endpoint);
}

export function buildSearchUrl(endpoint, query) {
    const text = String(query ?? '').trim();
    if (!text || !isSearchEndpoint(endpoint)) return null;
    // GJS has no URLSearchParams.
    const params = Object.entries({
        q: text,
        format: 'jsonv2',
        limit: String(MAX_RESULTS),
        addressdetails: '0',
    }).map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
    return `${endpoint}${endpoint.includes('?') ? '&' : '?'}${params}`;
}

function coordinate(value, limit) {
    if (typeof value !== 'string' && typeof value !== 'number') return null;
    if (typeof value === 'string' && !value.trim()) return null;
    const number = Number(value);
    return Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
}

function cleanText(value, maxLength) {
    if (typeof value !== 'string') return '';
    return [...value.replace(UNWANTED, ' ').trim()].slice(0, maxLength).join('').trim();
}

// Returns up to MAX_RESULTS {name, displayName, latitude, longitude}; entries
// without a usable name or coordinates, and repeated labels, are dropped. Throws
// on a body that is not a JSON array.
export function parseResults(body) {
    const data = JSON.parse(body);
    if (!Array.isArray(data)) throw new Error('Unexpected search response');

    const results = [];
    const seen = new Set();
    for (const item of data) {
        if (!item || typeof item !== 'object') continue;
        const latitude = coordinate(item.lat, 90);
        const longitude = coordinate(item.lon, 180);
        const displayName = cleanText(item.display_name, MAX_LABEL_LENGTH);
        const name = cleanText(item.name, MAX_NAME_LENGTH) ||
            cleanText(displayName.split(',')[0], MAX_NAME_LENGTH);
        if (latitude === null || longitude === null || !name) continue;
        // Nominatim often returns several boundaries (municipality, town) with
        // the same label; they would look identical in the list.
        const label = displayName || name;
        if (seen.has(label)) continue;
        seen.add(label);
        results.push({ name, displayName: label, latitude, longitude });
        if (results.length === MAX_RESULTS) break;
    }
    return results;
}

/**
 * The policy allows one request a second, and no repeated ones. One object
 * serves every editor of the session.
 */
export class SearchHistory {
    #answers = new Map();
    #lastRequest = -Infinity;

    /** Results of an earlier request, or undefined. */
    results(url) {
        return this.#answers.get(url);
    }

    remember(url, results) {
        this.#answers.set(url, results);
        if (this.#answers.size > MAX_ANSWERS) this.#answers.delete(this.#answers.keys().next().value);
    }

    /** Milliseconds to wait before the next request. */
    delay(now) {
        return Math.max(0, Math.ceil(this.#lastRequest + REQUEST_SPACING_MS - now));
    }

    requestStarted(now) {
        this.#lastRequest = now;
    }
}
