// One request to the search server. Its answer is not trusted: the size and the
// time are limited, and a redirect is not followed.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

import { USER_AGENT } from './locationSearch.js';

Gio._promisify(Soup.Session.prototype, 'send_async', 'send_finish');
Gio._promisify(Gio.InputStream.prototype, 'read_bytes_async', 'read_bytes_finish');

const MAX_ANSWER_BYTES = 64 * 1024;
const READ_TIMEOUT_SECONDS = 15;

export function createSession() {
    return new Soup.Session({ user_agent: USER_AGENT, timeout: READ_TIMEOUT_SECONDS });
}

async function readText(stream, cancellable) {
    const answer = new Uint8Array(MAX_ANSWER_BYTES + 1);
    let size = 0;
    for (;;) {
        const bytes = await stream.read_bytes_async(answer.length - size, GLib.PRIORITY_DEFAULT, cancellable);
        if (bytes.get_size() === 0) return new TextDecoder().decode(answer.subarray(0, size));
        answer.set(bytes.toArray(), size);
        size += bytes.get_size();
        if (size > MAX_ANSWER_BYTES) throw new Error('the answer is too long');
    }
}

/**
 * @param {object} session - From createSession().
 * @param {string} url - Address with the query.
 * @param {object} cancellable - Gio.Cancellable; the caller limits the whole
 *   time with it.
 * @returns {Promise<string>} Body of the answer.
 */
export async function fetchText(session, url, cancellable) {
    const message = Soup.Message.new('GET', url);
    if (!message) throw new Error('the address of the search is not valid');
    message.add_flags(Soup.MessageFlags.NO_REDIRECT);
    const language = GLib.get_language_names()[0]?.split(/[.@]/)[0].replace('_', '-');
    if (language && language !== 'C') message.request_headers.append('Accept-Language', language);

    const stream = await session.send_async(message, GLib.PRIORITY_DEFAULT, cancellable);
    try {
        if (message.status_code !== Soup.Status.OK) throw new Error(`HTTP ${message.status_code}`);
        return await readText(stream, cancellable);
    } finally {
        stream.close_async(GLib.PRIORITY_DEFAULT, null, null);
    }
}
