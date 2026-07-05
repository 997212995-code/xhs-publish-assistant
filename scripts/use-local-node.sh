#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="$PROJECT_DIR/work/nodejs/current/bin:$PATH"
export PLAYWRIGHT_BROWSERS_PATH="$PROJECT_DIR/work/ms-playwright"

exec "$@"
