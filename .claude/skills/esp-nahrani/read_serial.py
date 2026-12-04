# Přečte výpis z ESP32 (NovaQ) po startu. Funguje na Macu i Windows.
# Použití:  python read_serial.py [sekundy] [port]
#   - port se najde sám (USB převodník CP210x / CH340), jde zadat i ručně
#   - ESP se na začátku restartuje (přes RTS), aby byl vidět celý start
# Konec: po zadaném počtu sekund (výchozí 15).
import sys, time

try:
    import serial
    from serial.tools import list_ports
except ImportError:
    print("CHYBA: chybí pyserial - spusť skript Pythonem z PlatformIO (penv)")
    sys.exit(2)

USB_VIDS = {0x10C4, 0x1A86, 0x0403}  # CP210x, CH340, FTDI


def find_port():
    ports = [p for p in list_ports.comports() if p.vid in USB_VIDS]
    if not ports:
        return None
    return ports[0].device


seconds = float(sys.argv[1]) if len(sys.argv) > 1 else 15
port = sys.argv[2] if len(sys.argv) > 2 else find_port()
if not port:
    print("CHYBA: ESP nenalezeno - není připojené USB kabelem?")
    sys.exit(1)

try:
    s = serial.Serial(port, 115200, timeout=0.3)
except serial.SerialException as e:
    print(f"CHYBA: port {port} nejde otevřít ({e})")
    print("Nejspíš je otevřený Serial Monitor ve VS Code - zavři ho.")
    sys.exit(3)

# Restart ESP (tlačítko EN): RTS dolů a zpátky, DTR nechat nahoře (ne bootloader)
s.dtr = False
s.rts = True
time.sleep(0.15)
s.rts = False

print(f"--- výpis z {port} ({seconds:.0f} s) ---")
end = time.time() + seconds
buf = b""
while time.time() < end:
    buf += s.read(512)
    while b"\n" in buf:
        line, buf = buf.split(b"\n", 1)
        print(line.decode("utf-8", "replace").rstrip(), flush=True)
if buf.strip():
    print(buf.decode("utf-8", "replace").rstrip())
s.close()
print("--- konec výpisu ---")
