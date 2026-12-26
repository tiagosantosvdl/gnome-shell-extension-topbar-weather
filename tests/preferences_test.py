"""Exercise the settings window with a private GTK display and in-memory settings."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import unittest

ROOT = Path(__file__).resolve().parents[1]
IMPORT = "import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';"


@unittest.skipUnless(shutil.which('gjs') and shutil.which('gtk4-broadwayd'), 'Native GTK test tools not installed')
class PreferencesTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix='topbar-weather-preferences-')
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        shutil.copytree(ROOT / 'extension', self.root / 'extension', ignore=shutil.ignore_patterns('*.compiled'))
        (self.root / 'tests').mkdir()
        shutil.copy(ROOT / 'tests/preferences.mjs', self.root / 'tests')
        # GNOME's base class needs a registered extension.
        prefs = self.root / 'extension/prefs.js'
        text = prefs.read_text()
        self.assertIn(IMPORT, text)
        prefs.write_text(text.replace(IMPORT, 'class ExtensionPreferences {}'))
        subprocess.run(['glib-compile-schemas', '--strict', str(self.root / 'extension/schemas')], check=True, timeout=30)

        runtime = self.root / 'runtime'
        runtime.mkdir(mode=0o700)
        self.env = dict(os.environ, GSETTINGS_BACKEND='memory', GDK_BACKEND='broadway', BROADWAY_DISPLAY=':0',
                        XDG_RUNTIME_DIR=str(runtime), XDG_CONFIG_HOME=str(self.root / 'config'))
        server = subprocess.Popen(
            ['gtk4-broadwayd', f'--unixsocket={self.root / "http.socket"}', ':0'],
            env=self.env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
        )
        self.addCleanup(server.communicate, timeout=5)
        self.addCleanup(server.terminate)
        deadline = time.monotonic() + 5
        while not (runtime / 'broadway1.socket').exists():
            if server.poll() is not None:
                self.fail(f'GTK display failed: {server.stdout.read()}')
            if time.monotonic() > deadline:
                self.fail('GTK display did not start')
            time.sleep(0.05)

    def test_window(self):
        result = subprocess.run(['gjs', '-m', str(self.root / 'tests/preferences.mjs')],
                                env=self.env, text=True, capture_output=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        for problem in ('JS ERROR', 'CRITICAL', 'markup'):
            self.assertNotIn(problem, result.stderr)
        self.assertIn('Preferences checks passed', result.stdout)


if __name__ == '__main__':
    unittest.main()
