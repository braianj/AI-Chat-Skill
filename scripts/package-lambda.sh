#!/usr/bin/env bash
# Builds dist/ai-chat-skill-lambda.zip: src/ plus production dependencies only.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
stage="$root/dist/lambda"
zip_path="$root/dist/ai-chat-skill-lambda.zip"

rm -rf "$stage" "$zip_path"
mkdir -p "$stage"

cp "$root/package.json" "$root/package-lock.json" "$stage/"
cp -R "$root/src" "$stage/src"

(cd "$stage" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund)
(cd "$stage" && zip -qr "$zip_path" . -x '*.DS_Store')

rm -rf "$stage"
echo "Created $zip_path ($(du -h "$zip_path" | cut -f1))"
