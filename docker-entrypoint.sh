#!/bin/sh
set -eu

if [ -n "${PERSIST_ROOT:-}" ]; then
  mkdir -p "$PERSIST_ROOT"

  for directory in data brand tenants content audio; do
    source_path="/app/$directory"
    persistent_path="$PERSIST_ROOT/$directory"
    mkdir -p "$persistent_path"

    if [ "$directory" != "data" ] && [ "$directory" != "audio" ] && [ -d "$source_path" ] && [ -z "$(ls -A "$persistent_path")" ]; then
      cp -R "$source_path/." "$persistent_path/"
    fi

    rm -rf "$source_path"
    ln -s "$persistent_path" "$source_path"
  done
fi

exec node server.js
