"""Reboot a board over GEADEV, print every `bench ...` line it logs, then its heap.

The board's serial port is opened without touching DTR/RTS: native
USB-Serial-JTAG boards drop into ROM download mode on a modem-line pulse.
The reboot goes out as a GEADEV command on the same handle, so nothing logged
between the reset and the first workload is missed (re-attaching a monitor
after a reboot races the boot, and these suites finish in seconds).

    python capture.py <port> [seconds]

Resolve <port> from the board alias at call time (`gea boards discover --json`);
a /dev/cu.usbmodem number names no particular board.
"""

import os
import sys
import time

import serial


def open_port(path):
    port = serial.Serial()
    port.port = path
    port.baudrate = 115200
    port.dtr = False
    port.rts = False
    port.timeout = 0.2
    port.open()
    return port


def main():
    path = sys.argv[1]
    budget = float(sys.argv[2]) if len(sys.argv) > 2 and not sys.argv[2].startswith('-') else 90.0
    rows = int(os.environ.get("BENCH_ROWS", "99999"))
    reboot = "--no-reboot" not in sys.argv
    port = None
    while port is None:
        try:
            port = open_port(path)
        except Exception:
            time.sleep(0.3)
    if reboot:
        port.write(b"GEADEV REBOOT\n")
        port.flush()
    text = b""
    done_at = None
    deadline = time.time() + budget
    settle = float(os.environ.get("SETTLE", "0"))
    if rows == 0:
        done_at = time.time() + settle
    asked_mem = False
    while time.time() < deadline:
        try:
            text += port.read(4096)
        except Exception:
            try:
                port.close()
            except Exception:
                pass
            time.sleep(0.3)
            try:
                port = open_port(path)
            except Exception:
                pass
            continue
        if done_at is None and (b"bench done" in text or text.count(b"\nbench ") >= rows):
            done_at = time.time()
        if done_at is not None and not asked_mem and time.time() - done_at > 1.5:
            port.write(b"GEADEV MEM\n")
            port.flush()
            asked_mem = True
        if asked_mem and b"GEADEV:MEM" in text:
            break
    for line in text.decode("utf8", "replace").splitlines():
        if line.startswith("bench ") or "bindflush" in line or "boot:" in line or "Loaded app" in line or "App version" in line or "Compile time" in line or "ELF file SHA" in line or ("GEADEV:" in line and "REBOOT" not in line):
            print(line.strip())


if __name__ == "__main__":
    main()
