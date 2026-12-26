// Loaded with `node --import`: maps GNOME imports to tests/js/mocks. The hooks run in the
// thread of the tests; `register()` would start a second one, whose memory is reserved
// on top and with Node 24 does not fit in the limit of tests/js_test.py.
import {registerHooks} from 'node:module';

import {load, resolve} from './loader.mjs';

registerHooks({load, resolve});
