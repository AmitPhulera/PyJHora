#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../pyjhora-web"
exec ./node_modules/.bin/vite --host "${HOST:-0.0.0.0}" --port "${PORT:-3000}" --strictPort
