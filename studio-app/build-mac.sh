#!/bin/sh
# Sestaví SmartDeck Studio pro Mac a nahradí verzi v /Applications.
# Ve složce projektu pak žádná další kopie aplikace nezůstane,
# takže vždycky spouštíš jen tu jednu aktuální.
set -e
cd "$(dirname "$0")/src-tauri"
export PATH="$HOME/.cargo/bin:$PATH"

cargo tauri build --bundles app

BUILT="target/release/bundle/macos/SmartDeck Studio.app"
TARGET="/Applications/SmartDeck Studio.app"

# Zavřít běžící Studio (jinak by běžela stará verze)
osascript -e 'quit app "SmartDeck Studio"' 2>/dev/null || true
sleep 1

rm -rf "$TARGET"
mv "$BUILT" "$TARGET"
echo "Hotovo: $TARGET"
open "$TARGET"
