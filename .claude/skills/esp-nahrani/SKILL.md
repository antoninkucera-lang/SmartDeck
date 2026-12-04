---
name: esp-nahrani
description: Sestaví firmware NovaQ, nahraje ho do ESP32 přes USB a zkontroluje výpis po startu (verze, RAM, OLED, Bluetooth, Wi-Fi, pády). Použij, když Tonda chce nahrát firmware do ESP, otestovat ho na hardwaru nebo vidět výpis ze Serial Monitoru.
---

# Nahrání firmwaru do ESP32 (NovaQ)

Celé to vysvětluj Tondovi česky a krok za krokem. Nahrávej jen tehdy, když o to Tonda požádal.

## 0. Je ESP vůbec připojené?
- Ve školní dny (Po–Pá) je Tonda ve škole a ESP připojí většinou až **kolem 15:00**. Když je školní den před 15:00 (`date`), ESP nezkoušej a zeptej se ho, jestli už je připojené. O víkendu kdykoli.

## 1. Cesty podle systému
| | Mac | Windows |
|---|---|---|
| PlatformIO | `~/.platformio/penv/bin/pio` | `%USERPROFILE%\.platformio\penv\Scripts\pio.exe` |
| Python s pyserial | `~/.platformio/penv/bin/python` | `%USERPROFILE%\.platformio\penv\Scripts\python.exe` |
| Port ESP | `/dev/cu.usbserial-…` (obvykle `-0001`) | `COMx` |

Port nehádej, PlatformIO ho najde samo (`pio device list` ukáže, co je připojené).

## 2. Postup (spouštěj z kořene projektu)
1. **Sestavit:** `pio run`. Při chybě překladu skonči a vysvětli ji. Z výpisu si poznamenej `RAM` a `Flash` v %. (V 0.4.1 to bylo zhruba RAM 24 % a Flash 39 %. Výrazný nárůst zmiň.)
2. **Najít ESP:** `pio device list`. Když tam není `usbserial`/`COM` s CP210x nebo CH340, ESP není připojené: řekni to a skonči.
3. **Je port volný?** Na Macu `lsof /dev/cu.usbserial-*`. Když ho drží `platformio device monitor` nebo jiný proces, **nezabíjej ho**. Popros Tondu, ať zavře Serial Monitor ve VS Code (ikonka koše u terminálu), a počkej. Jinak upload skončí chybou „port is busy“.
4. **Nahrát:** `pio run -t upload`. Hláška „port is busy“ / „Could not open port“ znamená krok 3. „Failed to connect to ESP32“ znamená podržet na ESP tlačítko BOOT během nahrávání.
5. **Výpis po startu:** `<python z tabulky> .claude/skills/esp-nahrani/read_serial.py 15`. Skript ESP restartuje a 15 s čte výpis. Pro delší test (např. Tonda mačká tlačítka) dej víc sekund a předem mu řekni, co má zkoušet.

Konfiguraci profilů posílá Studio přes Wi-Fi. `uploadfs` (LittleFS) se nepoužívá.

## 3. Co ve výpisu zkontrolovat
- `=== NovaQ firmware X.Y.Z ===`: verze sedí s `FW_VERSION` v `include/config.h`.
- `[OLED] OK` nebo `nenalezen`.
- `[RAM] po …`: volná RAM. Za běhu s Wi-Fi a Bluetooth by mělo být kolem 120 KB. Pod ~50 KB je problém (do 0.4.0 to způsobovalo nenačítání NovaQ-Setup).
- `[BT] ceka na pripojeni` / `pripojeno`. V režimu nastavení Wi-Fi je BT schválně vypnuté.
- Wi-Fi: připojení a IP, nebo režim NovaQ-Setup (192.168.4.1).
- **Pády:** `Guru Meditation`, `Backtrace`, `abort()`, `rst:` opakovaně dokola (boot loop), `Not enough memory`, `No more processes`. Pokud se objeví, ukaž přesné řádky a navrhni, co dál.

## 4. Pozor
- Ve výpisu může být název Wi-Fi sítě. Nikdy ho nedávej do kódu, commitu ani na GitHub. Heslo ani token tam nesmí být nikdy.
- Starý 7pinový SPI TFT displej se nesmí připojovat ani navrhovat.
- Po změně Bluetooth knihovny je potřeba NovaQ na počítači zapomenout a spárovat znovu.
- Výsledek shrň: verze, velikost, jestli start proběhl bez chyb a co má Tonda vyzkoušet rukama.
