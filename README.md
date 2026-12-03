# SmartDeck

DIY ovladač ve stylu Stream Decku postavený na ESP32. Ke kompu se připojí jako
Bluetooth klávesnice: posílá zkratky a ovládá média, přepíná profily a spouští
programy a makra. Nastavuje se v aplikaci **SmartDeck Studio** přes Wi-Fi,
takže kvůli změně tlačítek není potřeba znovu nahrávat firmware.

> Projekt je rozpracovaný (firmware 0.3.1, Studio 0.3.3).

## Co umí
- 4 tlačítka (krátký stisk, dlouhý stisk, dvojklik) a otočný enkodér
- víc profilů, přepínají se enkodérem nebo akcí
- zkratky a média přes Bluetooth, fungují i bez Studia
- spouštění programů a makra (provádí je Studio, které běží na počítači)
- Windows i Mac, česká i anglická klávesnice

## Hardware
| Součástka | Piny |
|---|---|
| ESP32 DevKit V1 | – |
| 4 tlačítka (proti GND) | GPIO 13, 14, 25, 26 |
| Enkodér KY-040 | CLK 32, DT 33, SW 27 |
| OLED 128×64 SSD1306 (I2C, 0x3C) | SDA 21, SCL 22 |

## Firmware
Projekt je pro [PlatformIO](https://platformio.org/) (VS Code).

1. Otevři složku projektu ve VS Code s rozšířením PlatformIO.
2. Připoj ESP32 kabelem, který přenáší data.
3. Dej **Upload** a pak **Monitor** (115200 baud).

Při prvním spuštění ESP vytvoří Wi-Fi síť **SmartDeck-Setup**. Wi-Fi heslo se
zadává přes Studio a uloží se jen v ESP, nikdy ne do kódu.

## SmartDeck Studio
- `studio/` – rozhraní (HTML/CSS/JS), jde otevřít i v prohlížeči
- `studio-app/` – desktopová aplikace (Tauri 2), na Macu se sestaví příkazem `./studio-app/build-mac.sh`

Studio najde SmartDeck na `smartdeck.local` (WebSocket, port 81) a spáruje se
s ním pomocí PINu, který SmartDeck ukáže na displeji a v Serial Monitoru.
