ULTRA_AIR ?= ../hyper-apps/ultra-air
FONT := $(CURDIR)/redesign/fonts/ultra-air-reduced.woff2

.PHONY: site font check
site: font

# The reducer scans HTML and imported CSS. Supply the JS labels and counter digits too.
# Ultra Air lacks Ó. Exclude it only from the scan, keeping strict checks for other glyphs.
check: verify = --check
font check:
	@set -e; \
	labels=$$(sed -n 's/^[[:space:]]*name: "\(.*\)",$$/\1/p' redesign/marks.js); \
	scan=$$(mktemp -d); \
	trap 'rm -r "$$scan"' EXIT; \
	mkdir "$$scan/redesign" "$$scan/tools"; \
	cp redesign/*.css redesign/*.html "$$scan/redesign/"; \
	cp tools/index.html tools/tools.css tools/app-grid.css "$$scan/tools/"; \
	sed 's/Ó//g' index.html > "$$scan/index.html"; \
	cd "$(ULTRA_AIR)"; \
	uv run --python 3.13 reduce.py "$$scan" --stylesheet redesign/darkroom-ultra-air.css \
	    --text-file darkroom.txt --extra "0123456789$$labels" --strict --list \
	    --output "$(FONT)" $(verify)
