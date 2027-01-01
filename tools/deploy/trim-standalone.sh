#!/usr/bin/env bash
set -euo pipefail
dir=apps/frontend/.next/standalone
test -s "$dir/apps/frontend/server.js"
# Next and the API share the root production dependencies.
find "$dir" -name node_modules \( -type d -o -type l \) -prune -exec rm -rf -- {} +
