# NovaQ – kontext pro Claude

## Kdo jsem a jak chci pracovat
- Tonda, student IT. Odpovídej **česky**, neformálně, srozumitelně a krok za krokem.
- Vždy vysvětli, co a proč děláš. Git, API, databáze a deploy jsme ve škole ještě nebrali, chci tomu rozumět.
- Když je moje řešení špatné, řekni to a navrhni lepší. U důležitých rozhodnutí vypiš výhody a nevýhody.
- Nic si nevymýšlej. Když si nejsi jistý, řekni to.
- Před většími změnami: zjisti současný stav → navrhni řešení → **počkej na souhlas**. Neměň architekturu bez důvodu.
- Nic neinstaluj, nemaž ani neměň mimo projekt bez mého potvrzení.
- Testuju na **Windows i na Macu**.

## Bezpečnost
- **Starý 7pinový SPI TFT displej se přehříval a zapáchal. Je odpojený a NESMÍ se znovu připojit ani navrhovat.**
- Nikdy nedávej skutečné Wi-Fi heslo ani Home Assistant token do kódu ani na GitHub. Patří do ESP (Preferences) a posílá je tam Studio.
- Při změnách zachovej funkční profily. Před zásadní změnou udělej zálohu.

## Co je NovaQ
Dřív se projekt jmenoval **SmartDeck**, 3. 12. 2026 (verze 0.4.0) ho Tonda přejmenoval na **NovaQ** (česky se čte „nova-kvé“). Schválně zůstaly staré vnitřní názvy, které uživatel nevidí, aby se neztratila data: klíče v localStorage Studia (`smartdeck-studio-config-v1`, `smartdeck-token`, `smartdeck-sent-config`), `identifier` Tauri aplikace `cz.smartdeck.studio` (podle něj macOS ukládá data aplikace), jméno úložiště NVS `smartdeck` (poslední profil), složka projektu `smartdeck-firmware` a zatím i repozitář na GitHubu `SmartDeck`. Neměnit bez převodu dat. Studio samo převede uloženou adresu `smartdeck.local` na `novaq.local`. Po přejmenování se Bluetooth „NovaQ“ musí na počítačích spárovat znovu.

DIY ovladač podobný Stream Decku. Ovládá počítač, aplikace, multimédia a později chytrou domácnost přes Home Assistant.

Dlouhodobý cíl (ekosystém):
1. ESP32 hardware
2. firmware s Bluetooth a Wi-Fi
3. integrace Home Assistantu
4. makra a vlastní profily
5. aplikace NovaQ Studio
6. konfigurace bez přehrávání firmwaru
7. přenositelnost mezi počítači

## Hardware
- ESP32 DevKit V1 (klasický ESP32), breadboard
- 4 tlačítka: GPIO 13, 14, 25, 26 (proti GND, INPUT_PULLUP)
- Enkodér KY-040: CLK 32, DT 33, SW 27
- OLED 128×64 SSD1306 (I2C): SDA 21, SCL 22, adresa 0x3C (zatím nezprovozněný)
- Později vlastní PCB a 3D tištěná krabička
- K Macu se ESP připojuje přes redukci USB-C → USB-A (od 3. 12. 2026), takže nahrávání a Serial Monitor jdou i na Macu (port `/dev/cu.usbserial-…` apod.)

## Firmware (tahle složka) – verze 0.4.1
- PlatformIO, `espressif32 @ 6.12.0` (Arduino core 2.0.17), `huge_app.csv` (velký program, **bez OTA**), konfigurace v LittleFS (oddíl spiffs)
- Knihovny: T-vK ESP32-BLE-Keyboard **přes NimBLE** (`-D USE_NIMBLE`, NimBLE-Arduino `~1.4.3`, verze 2.x s klávesnicí nefunguje; vypnuté role central/observer, max 1 spojení), Adafruit SSD1306 + GFX, ArduinoJson 7, links2004 WebSockets
- Velikost 0.4.1: Flash 39 %, RAM (statická) 24 %. Volná RAM za běhu (Wi-Fi + Bluetooth): asi 120 KB, vypisuje se po startu (`[RAM] po …`). Do 0.4.0 byl standardní Bluetooth (Bluedroid) a zbývalo jen 25–35 KB: stránka NovaQ-Setup se nenačetla a Studiu padalo odesílání (`write(): fail … No more processes`, `Not enough memory`). Proto 0.4.1 přešla na NimBLE. OTA by vyžadovalo jiné rozdělení paměti (2 menší oddíly), zatím ne.
- ESP je přes BLE klávesnice „NovaQ“ a zároveň Wi-Fi server pro Studio. V režimu nastavení Wi-Fi (NovaQ-Setup) se Bluetooth nezapíná (šetří paměť), naběhne po uložení Wi-Fi a restartu. Po změně Bluetooth knihovny je potřeba NovaQ na počítačích zapomenout a spárovat znovu (jinak se pořád připojuje a hned odpojuje).
- Struktura:
  - `include/config.h` – piny, časy, Wi-Fi konstanty (jen hardware, ne profily)
  - `src/profiles.*` – profily: výchozí (DISCORD/SPOTIFY/BROWSER) + načtení/uložení JSON ze Studia (`/config.json`). Formát JSON je popsaný nahoře v `profiles.cpp`.
  - `src/actions.*` – BLE klávesnice, akce (Keys, Media, Launch, Macro, Profile), Mac (Ctrl→Cmd, Spotlight) a CZ (prohození Y/Z i ve zkratkách) podle nastavení ze Studia
  - `src/net.*` – Wi-Fi, síť „NovaQ-Setup“ (192.168.4.1) pro první nastavení, mDNS `novaq.local`, WebSocket port 81, párování PINem. Popis zpráv je nahoře v `net.cpp`.
  - `src/input.*` – tlačítka (krátký/dlouhý/dvojklik), enkodér přes přerušení
  - `src/display.*` – malý OLED (jen ten, LED pásek zatím není): profil, stav `BT W S`, PIN, návod k nastavení Wi-Fi
  - `src/main.cpp` – spojuje vše dohromady
- Dlouhý stisk enkodéru = další profil, dvojklik = předchozí. Poslední profil v NVS. Kolečko držené 3 s při zapnutí = zapomenout Wi-Fi.
- Bez Studia: zkratky, média, profily, programy záložně přes hledání. Se Studiem: programy přímo podle cesty na PC, makra (Studio je provádí a zkratky/média posílá ESP jako `press`).
- Wi-Fi heslo je jen v NVS (`wifi`), klíče spárovaných Studií v NVS (`pair`, max 4). Spojení je nešifrované `ws://` v domácí síti.
- `PC_IS_MAC` a `PC_LAYOUT_CZ` už nejsou: Mac/Windows a CZ/US posílá Studio. Verze 0.2.1 se proto nepřenášela (Tonda souhlasil).
- **Na ESP běží 0.4.1** (nahráno 3. 12. 2026). Otestováno na Macu s NimBLE: stránka NovaQ-Setup, uložení Wi-Fi, Bluetooth (po novém spárování), Spotify, profily, otevírání programů přes Studio, zkratky, odeslání konfigurace. Nahrávání do ESP a Serial Monitor na Macu: port `/dev/cu.usbserial-0001`, PlatformIO je `~/.platformio/penv/bin/pio`. **Když je otevřený Serial Monitor ve VS Code, nahrávání selže (port is busy)**: nejdřív ho zavřít.
- Záloha 0.2.0: `backup/firmware-0.2.0/` (složka `backup/` není v gitu).
- Home Assistant zatím do firmwaru nedáváme.

## NovaQ Studio
Konfigurační aplikace, nejdřív pro Windows, později i webová verze pro mobil. Má umět:
- vytvářet, mazat a přejmenovávat profily
- přiřazovat akce 4 tlačítkům (krátký, dlouhý, dvojklik), enkodéru a jeho stisku
- vytvářet makra z více akcí
- přiřazovat entity z Home Assistantu
- ukládat a načítat konfiguraci a posílat ji do ESP32 přes Wi-Fi
- zobrazovat stav připojení NovaQ
- **běžet na pozadí, přijímat příkazy od ESP32 a přímo spouštět aplikace** (cesty k aplikacím se nastavují zvlášť na každém počítači)
- BLE zkratky a média musí fungovat **i bez Studia**. Pokročilé akce a spouštění programů Studio vyžadují.

**Stav (4. 12. 2026, Studio 0.5.4):** ve složce `studio/` je obyčejná webová stránka (jde otevřít i v prohlížeči) ve **dvou sloupcích**: vlevo profily, Makra, Počítač (Windows/Mac, CZ/US klávesnice, cesty k programům, záloha), Připojení a dole stav spojení; vpravo model NovaQ (4 tlačítka + kolečko) a pod ním nastavení vybraného tlačítka se všemi 3 vrstvami naráz (ťuknutí, podržení, dvojklik; u kolečka doleva, doprava, zmáčknutí). Akce se vybírá v okně s hledáním a doporučenými akcemi. Přetažení tlačítka na jiné prohodí celé tlačítko. Soubory: `index.html`, `styles.css`, `app.js` (logika: data, localStorage, WebSocket, odeslání, Vyzkoušet, makra, programy, obrazovky Připojení a Počítač) a `ui.js` (vykreslení hlavní obrazovky, výběr akce, makra a veškeré ovládání; CSS třídy nového vzhledu mají předponu `nq-`). Od 0.5.0 je to jediný vzhled: starý (Připojení/Mapování/Kompatibilita) a návrhy vzhledu jsou smazané, záloha `backup/studio-2026-12-03-pred-novym-vzhledem/` a v gitu tag `v0.4.0`. V rozhraní je jen tučný nápis **NovaQ** Studio, logo do UI se udělá jindy. Data drží v localStorage a s NovaQ komunikuje přes WebSocket (párování PINem, odeslání konfigurace, spouštění programů a maker). Přepnutí Windows/Mac a CZ/US se hned pošle do NovaQ (0.3.2). Tlačítko Odeslat ukáže tečku, když má Studio změny, které NovaQ ještě nedostal (porovnává se s poslední úspěšně odeslanou konfigurací, `smartdeck-sent-config` v localStorage). U každé akce je „▶ Vyzkoušet“, které ji hned provede přes NovaQ (0.3.3). Na hardwaru zatím neotestované. Profily mají i barvu pro budoucí LED pásek (firmware ji uloží, ale zatím nic nezobrazuje) a akci „Přepnout na profil X“ (firmware ji umí). Záloha UI před úklidem: `backup/studio-2026-12-02/`. Desktopová aplikace je **Tauri 2** ve složce `studio-app/`: jen obal okna, UI bere přímo ze složky `studio/` (nic se nekopíruje). Ikona aplikace je logo „Q s hvězdou“ (bílý kruh, modrý ocásek, modrá zářící hvězda uvnitř, tmavý zaoblený čtverec): zdroj `studio-app/app-icon.svg` → `app-icon.png` příkazem `sips -s format png app-icon.svg --out app-icon.png` (zachová průhledné rohy, `qlmanage` ne) → ikony příkazem `cargo tauri icon app-icon.png -o src-tauri/icons` ve `studio-app/` (vzniklé složky `android/` a `ios/` smazat). Sestavení na Macu: **vždy `./studio-app/build-mac.sh`** (sestaví, zavře běžící Studio, nahradí `/Applications/NovaQ Studio.app`, smaže i starou `SmartDeck Studio.app`, jinou kopii nenechá, otevře). Tonda chce mít jen jednu aktuální verzi a souhlasí, aby ji Claude po každém sestavení takhle vyměnil.- Verze: `STUDIO_VERSION` a `FIRMWARE_VERSION` v `studio/app.js`, `FW_VERSION` v `include/config.h`, `version` v `tauri.conf.json` a `Cargo.toml`. Při změně zvýšit; Studio upozorní, když firmware v ESP nesedí. Verzi pro Windows je potřeba sestavit na Windows.
- Studio na pozadí: macOS uspával webovou část okna, takže Studio neslyšelo NovaQ a programy se otevíraly přes hledání. Od 0.5.2 je v `main.rs` `background_throttling(Disabled)` (macOS 14+) a v `src-tauri/Info.plist` `NSAppSleepDisabled` (bez App Nap). Otestováno na Macu, funguje. Na Windows to nastavení nefunguje, ověřit při testu na Windows. Programy přes hledání = Studio není připojené (zavřené). Další krok: ikonka v liště, aby Studio běželo i po zavření okna.
- Od 0.5.3 jsou ve Studiu zkratky pro VS Code a Claude (skupiny v `KEY_PRESETS`, zaměření profilu `vscode`/`claude` v `PROFILE_FOCUS`) a programy Claude a VS Code (`EXTRA_APPS`, do uložených dat je doplní `upgradeConfig`, na Macu s cestou v /Applications). Zkratky Claude ověřené v dokumentaci Claude Code. Omezení: NovaQ umí jen písmena, číslice, F-klávesy a pár speciálních kláves (žádné `` ` `` ani `/`) a na Macu vždy mění Ctrl na Cmd, takže zkratky se skutečným Control na Macu (např. Ctrl+C v terminálu) nejdou.
- Od 0.5.4 křížek okno Studia jen schová, Studio dál běží (otevře se znovu klikem na ikonu v Docku, úplně se vypne Cmd+Q). V `main.rs` je i ikonka v liště (Mac: černobílá šablona `icons/tray.png` ze `studio-app/tray-icon.svg`, menu Otevřít/Ukončit; Windows: barevné logo, levý klik otevře okno). **Na Tondově Macu (macOS 27) se ale v liště nezobrazí žádná nová ikonka**, ani testovací z čistého Swiftu, i když je v Nastavení → lišta povolená. Příčina neznámá, Tonda to zatím neřeší. Ověřit na Windows. Barvy profilů jsou od 0.5.4 tlumené (`PROFILE_COLORS`), staré syté převádí `upgradeConfig` přes `OLD_PROFILE_COLORS`.
- Skill `.claude/skills/esp-nahrani/` (od 4. 12. 2026): sestavení, nahrání do ESP a kontrola výpisu po startu (`read_serial.py` sám najde port na Macu i Windows a ESP restartuje).
- V Tauri na Macu nefunguje `confirm()`/`alert()`, proto Studio používá vlastní okno `ask()`. Stahování (záloha) povoluje `on_download` v `src-tauri/src/main.rs`.

Komunikace: mDNS (`novaq.local`) + WebSocket (port 81). ESP posílá stav a události (launch, macro), Studio posílá konfiguraci. Adresa ve Studiu může mít i port (`IP:port`). Klíč spárování je v localStorage (`smartdeck-token`), není v exportu.

Vzhled: čistý moderní styl à la Apple, tmavý (černá a tmavě šedá), jemné modré akcenty, nepřeplácaný.

Plánované makro profily: Gaming Mode, Study Mode, Good Night, Recording Mode. HOME LIGHTS a HOME HEATING přijdou s Home Assistantem.
