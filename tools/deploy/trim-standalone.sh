#!/usr/bin/env bash
set -euo pipefail
dir=apps/frontend/.next/standalone
test -s "$dir/apps/frontend/server.js"
# Turbopack generates content-hashed module aliases. Keep all traced
# dependencies and links, including nested node_modules in the SSR tree.
find "$dir" -type f \( -name '*.js.map' -o -name '*.mjs.map' -o -name '*.cjs.map' \) -delete
du -sh "$dir"
