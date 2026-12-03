#!/bin/sh
# Sestaví NovaQ Studio pro Mac a nahradí verzi v /Applications.
# Ve složce projektu pak žádná další kopie aplikace nezůstane,
# takže vždycky spouštíš jen tu jednu aktuální.
set -e
cd "$(dirname "$0")/src-tauri"
export PATH="$HOME/.cargo/bin:$PATH"

cargo tauri build --bundles app

BUILT="target/release/bundle/macos/NovaQ Studio.app"
TARGET="/Applications/NovaQ Studio.app"

# Zavřít běžící Studio (jinak by běžela stará verze)
osascript -e 'quit app "NovaQ Studio"' 2>/dev/null || true
# Stará aplikace z doby, kdy se projekt jmenoval SmartDeck (do verze 0.3.3)
osascript -e 'quit app "SmartDeck Studio"' 2>/dev/null || true
sleep 1
rm -rf "/Applications/SmartDeck Studio.app"

rm -rf "$TARGET"
mv "$BUILT" "$TARGET"
echo "Hotovo: $TARGET"
open "$TARGET"
