"""Read the scalar-bench suite from an RP2350 board after `picotool reboot -f`.

Pico's USB serial transmits only while DTR is asserted (unlike the ESP32
boards, where DTR enters the ROM loader), so the port is opened with DTR on.
The port is re-resolved by board alias after the reboot re-enumerates USB.
Prints the bench rows and a summary of the per-frame `bindflush` lines.
  capture_rp2350.py <board-alias> [budget-seconds]
"""
import json
import subprocess
import sys
import time

import serial


def port_of(alias):
    out = subprocess.run(["gea", "boards", "discover"], capture_output=True, text=True).stdout
    for line in out.splitlines():
        parts = line.split()
        if len(parts) > 1 and parts[1] == alias and parts[0].startswith("/dev/"):
            return parts[0]
    return None


def main():
    alias = sys.argv[1]
    budget = float(sys.argv[2]) if len(sys.argv) > 2 else 60.0
    subprocess.run(["picotool", "reboot", "-f"], capture_output=True)
    time.sleep(2.0)
    port = None
    for _ in range(30):
        port = port_of(alias)
        if port:
            try:
                link = serial.Serial(port, 115200, timeout=0.5)
                break
            except serial.SerialException:
                pass
        time.sleep(0.5)
    else:
        sys.exit("board did not come back")
    link.dtr = True
    flushes, flush_us = 0, 0
    end = time.time() + budget
    pending = b""
    while time.time() < end:
        pending += link.read(4096)
        *lines, pending = pending.split(b"\n")
        for raw in lines:
            line = raw.decode(errors="replace").strip()
            if line.startswith("bindflush"):
                fields = dict(part.split("=") for part in line.split()[1:])
                flushes += int(fields["runs"])
                flush_us += int(fields["us"])
            elif line.startswith("bench "):
                print(line, flush=True)
                if line.startswith("bench done"):
                    print(f"bindflush total runs={flushes} us={flush_us}")
                    return
    print(f"timeout; bindflush total runs={flushes} us={flush_us}")


main()
