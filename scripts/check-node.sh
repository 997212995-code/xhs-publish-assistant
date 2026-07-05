#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
"$PROJECT_DIR/scripts/use-local-node.sh" node -v
"$PROJECT_DIR/scripts/use-local-node.sh" npm -v
