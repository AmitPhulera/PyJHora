#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

npm --prefix pyjhora-web ci --include=dev --no-audit --no-fund
if [[ ! -x .venv/bin/python ]]; then
  "${PYTHON:-python3}" -m venv .venv
fi
# Match the headless parity jobs in .github/workflows/ci.yml.
.venv/bin/python -m pip install pyswisseph==2.10.3.2 pyyaml pandas numpy \
  python-dateutil pytz geopy geocoder timezonefinder pillow pytest
.venv/bin/python -m pip install --no-deps -e .

# Opt in on a dedicated Debian/Ubuntu amd64 machine for the 32-bit installer.
if [[ ${JHORA_WINE:-0} == 1 ]]; then
  [[ $(dpkg --print-architecture) == amd64 ]] || {
    echo "Wine setup requires Debian/Ubuntu amd64" >&2
    exit 1
  }
  admin=()
  if (( EUID != 0 )); then admin=(sudo -n); fi
  "${admin[@]}" dpkg --add-architecture i386
  "${admin[@]}" apt-get update
  "${admin[@]}" apt-get install -y --no-remove \
    --no-install-recommends wine wine32:i386 wine64 fonts-wine xvfb xauth xdotool
  wine --version
  xvfb-run -a xdotool getdisplaygeometry
fi
