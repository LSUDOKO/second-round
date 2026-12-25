#!/usr/bin/env bash
# Prints the white paper and the pitch deck to PDF. Needs Chrome, and uv to write the author into the file.
set -euo pipefail
cd "$(dirname "$0")"
chrome=${CHROME:-google-chrome-stable}
for name in ${@:-whitepaper pitch-deck}; do
  profile=$(mktemp -d)
  "$chrome" --headless --user-data-dir="$profile" --no-pdf-header-footer --allow-file-access-from-files \
    --virtual-time-budget=6000 --print-to-pdf="../$name.pdf" "file://$PWD/$name.html" 2>/dev/null
  rm -r "$profile"
  uv run -q --with pikepdf==10.0.2 python - "../$name.pdf" <<'PY'
import sys, pikepdf
with pikepdf.open(sys.argv[1], allow_overwriting_input=True) as pdf:
    pdf.docinfo["/Author"] = "Arpit Singh"
    pdf.save(linearize=True)
PY
done
