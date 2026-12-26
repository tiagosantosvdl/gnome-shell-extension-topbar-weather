EXTENSION_DIR = extension

# Identity of the build. The source holds the public one.
UUID_NAMESPACE = tiagosantosvdl.github.io
PACKAGE = gnome-shell-extension-topbar-weather-tiagosantosvdl
PROJECT_URL = https://github.com/tiagosantosvdl/gnome-shell-extension-topbar-weather
RELEASE_URL = $(PROJECT_URL)/releases/tag/
PACKAGE_FLAGS = --zip
UUID = topbar-weather@$(UUID_NAMESPACE)

# Write the identity of the build into the built files.
define SET_IDENTITY
find $(1) -type f \( -name '*.js' -o -name '*.json' -o -name '*.ui' -o -name '*.xml' \) -exec sed -i \
	-e 's|@tiagosantosvdl\.github\.io|@$(UUID_NAMESPACE)|g' \
	-e 's|https://github\.com/tiagosantosvdl/gnome-shell-extension-topbar-weather|$(PROJECT_URL)|g' {} +
glib-compile-schemas --strict $(1)/schemas
endef

INSTALL_PATH = $(HOME)/.local/share/gnome-shell/extensions/$(UUID)

.PHONY: all build install clean test lint lint-fix release _build

all: build
build: _build

install: _build
	mkdir -p $(INSTALL_PATH)
	cp -r _build/. $(INSTALL_PATH)/

lint:
	npx eslint $(EXTENSION_DIR) tests eslint.config.js

lint-fix:
	npx eslint --fix $(EXTENSION_DIR) tests eslint.config.js

clean:
	rm -rf _build dist

# Build release payloads without installing into the running GNOME session.
_build:
	rm -rf _build
	mkdir -p _build
	cp $(EXTENSION_DIR)/metadata.json $(EXTENSION_DIR)/*.js $(EXTENSION_DIR)/prefs.ui $(EXTENSION_DIR)/stylesheet.css LICENSE NOTICE _build/
	cp -r $(EXTENSION_DIR)/schemas _build/
	$(call SET_IDENTITY,_build)

release: _build
	python3 scripts/package-release.py --build-dir _build --uuid $(UUID) --package $(PACKAGE) \
		--url $(PROJECT_URL) --release-url $(RELEASE_URL) $(PACKAGE_FLAGS)

# At most 1 GB per process and 5 minutes; tests/js_test.py has its own, shorter limit.
test:
	prlimit --data=1073741824 timeout --kill-after=10 300 python3 -B -m unittest discover -s tests -p '*test.py'

# Settings of a checkout that builds with another identity. Last, so that they win and
# the default target stays the same.
-include .gitlab/internal.mk
