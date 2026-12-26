"""Run the extension with the installed GNOME Shell's weather client and the real GLib, GWeather and libsoup.

tests/shell/stand-ins and tests/js/mocks replace what draws and what contacts services; the search server is a local
one. See tests/shell/suite.js.
"""
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
LIBRARIES = sorted(Path('/usr/lib/gnome-shell').glob('libshell-*.so'))
TIMEOUT_SECONDS = 60
PUBLIC_SERVER = 'https://nominatim.openstreetmap.org'
SCHEMAS = ('org.gnome.shell', 'org.gnome.system.location', 'org.gnome.Weather')
# Imports by where the stand-in is; everything else is real.
STAND_INS = {
    'gi://Clutter': 'mocks/clutter.mjs',
    'gi://Geoclue': 'stand-ins/geoclue.js',
    'gi://GObject': 'mocks/gobject.mjs',
    'gi://GWeather': 'stand-ins/gweather.js',
    'gi://GWeather?version=4.0': 'stand-ins/gweather.js',
    'gi://Shell': 'stand-ins/shell.js',
    'gi://St': 'mocks/st.mjs',
    'resource:///org/gnome/shell/extensions/extension.js': 'stand-ins/extension.js',
    'resource:///org/gnome/shell/misc/weather.js': 'misc/weather.js',
    'resource:///org/gnome/shell/ui/main.js': 'mocks/main.mjs',
}


def have_schemas():
    if not shutil.which('gsettings'):
        return False
    result = subprocess.run(['gsettings', 'list-schemas'], env=dict(os.environ, GSETTINGS_BACKEND='memory'),
                            capture_output=True, text=True, timeout=30)
    return set(SCHEMAS) <= set(result.stdout.split())


@unittest.skipUnless(LIBRARIES and shutil.which('gjs') and shutil.which('gresource') and have_schemas(),
                     'GNOME Shell or GNOME Weather not installed')
class ShellTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix='topbar-weather-shell-')
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        shutil.copytree(ROOT / 'extension', self.root / 'extension', ignore=shutil.ignore_patterns('*.compiled'))
        shutil.copytree(ROOT / 'tests/js/mocks', self.root / 'mocks')
        shutil.copytree(ROOT / 'tests/shell', self.root, dirs_exist_ok=True)
        # Whatever the suite does, nothing reaches the public search server: this address refuses connections.
        for path in (*(self.root / 'extension').glob('*.js'), *(self.root / 'extension/schemas').glob('*.xml')):
            path.write_text(path.read_text().replace(PUBLIC_SERVER, 'http://127.0.0.1:9'))
        subprocess.run(['glib-compile-schemas', '--strict', str(self.root / 'extension/schemas')], check=True,
                       timeout=30)
        (self.root / 'misc').mkdir()
        for name in ('weather', 'signals'):
            source = subprocess.run(
                ['gresource', 'extract', str(LIBRARIES[-1]), f'/org/gnome/shell/misc/{name}.js'],
                check=True, capture_output=True, text=True, timeout=30).stdout
            (self.root / f'misc/{name}.js').write_text(source)
        for name in ('fileUtils', 'permissionStore', 'signalTracker'):
            shutil.move(self.root / f'stand-ins/{name}.js', self.root / f'misc/{name}.js')
        # The calendar's client is the real one.
        (self.root / 'mocks/weather.mjs').write_text("export { WeatherClient } from '../misc/weather.js';\n")

        for folder in ('extension', 'misc'):
            for path in (self.root / folder).glob('*.js'):
                path.write_text(re.sub(
                    r'''(['"])((?:gi|resource)://[^'"]+)\1''',
                    lambda match: repr(f'../{STAND_INS[match[2]]}') if match[2] in STAND_INS else match[0],
                    path.read_text()))

    def test_suite(self):
        environment = dict(os.environ, GSETTINGS_BACKEND='memory', HOME=str(self.root), LC_ALL='C.UTF-8',
                           DBUS_SESSION_BUS_ADDRESS='disabled:', DBUS_SYSTEM_BUS_ADDRESS='disabled:')
        for name in ('http_proxy', 'https_proxy', 'all_proxy', 'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY'):
            environment.pop(name, None)
        process = subprocess.Popen(['gjs', '-m', str(self.root / 'suite.js')], cwd=self.root, env=environment,
                                   stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                                   start_new_session=True)
        try:
            output, _ = process.communicate(timeout=TIMEOUT_SECONDS)
        finally:
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            process.wait()
        self.assertEqual(process.returncode, 0, output)


if __name__ == '__main__':
    unittest.main()
