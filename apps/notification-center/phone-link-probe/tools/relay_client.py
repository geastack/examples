#!/usr/bin/env python3
"""Relay companion stand-in: drives a PhoneLink device over the Relay GATT
service (examples/apps/notification-center/relay/PROTOCOL.md) from a computer, no phone needed.

Setup (once):
  python3 -m venv tools/.venv && tools/.venv/bin/pip install bleak

Usage:
  tools/.venv/bin/python tools/relay_client.py [--name "Relay Probe"] scan
  tools/.venv/bin/python tools/relay_client.py [--name "Relay Probe"] run [--wait 30]
  tools/.venv/bin/python tools/relay_client.py send --type added --uid 7 --title Hi --message "..."

Use the exit status to check device discovery. The run command sends sample
notifications and checks incoming action frames without recording their contents.
"""

import argparse
import asyncio
import struct
import sys
import time

from bleak import BleakClient, BleakScanner

INBOX = "52454c41-5900-4e6f-7469-667947656101"
ACTIONS = "52454c41-5900-4e6f-7469-667947656102"
INFO = "52454c41-5900-4e6f-7469-667947656104"

T_ADDED, T_MODIFIED, T_REMOVED, T_CLEAR_ALL, T_TIME_SYNC, T_HELLO = 1, 2, 3, 4, 5, 6
MAX_MESSAGE = 2048


def tlv(tag, value):
    if isinstance(value, str):
        value = value.encode("utf-8")
    return struct.pack("<BH", tag, len(value)) + value


def notification(kind, uid, app_id="", app_name="", title="", subtitle="", message="",
                 when_ms=None, category=0, flags=0, positive="", negative=""):
    if when_ms is None:
        when_ms = local_epoch_ms()
    body = bytes([kind]) + tlv(0x01, struct.pack("<I", uid))
    if kind in (T_ADDED, T_MODIFIED):
        body += (tlv(0x02, app_id) + tlv(0x03, app_name) + tlv(0x04, title) +
                 tlv(0x05, subtitle) + tlv(0x06, message) +
                 tlv(0x07, struct.pack("<Q", when_ms)) + tlv(0x08, bytes([category])) +
                 tlv(0x09, bytes([flags])) + tlv(0x0a, positive) + tlv(0x0b, negative))
    return body


def tz_offset_minutes():
    t = time.localtime()
    return int(t.tm_gmtoff // 60)


def local_epoch_ms():
    return int(time.time() * 1000) + tz_offset_minutes() * 60000


def hello(name):
    return bytes([T_HELLO]) + tlv(0x0e, bytes([1])) + tlv(0x0f, name)


def time_sync():
    return (bytes([T_TIME_SYNC]) + tlv(0x0d, struct.pack("<Q", int(time.time() * 1000))) +
            tlv(0x0c, struct.pack("<h", tz_offset_minutes())))


def clear_all():
    return bytes([T_CLEAR_ALL])


def fragments(message, slice_len):
    if len(message) > MAX_MESSAGE:
        raise ValueError(f"message is {len(message)} bytes, over {MAX_MESSAGE}")
    out = []
    offset = 0
    while True:
        part = message[offset:offset + slice_len]
        flags = (1 if offset == 0 else 0) | (2 if offset + slice_len >= len(message) else 0)
        out.append(bytes([flags]) + part)
        offset += slice_len
        if offset >= len(message):
            return out


async def find(name, timeout):
    device = await BleakScanner.find_device_by_filter(
        lambda d, adv: (adv.local_name or d.name or "") == name, timeout=timeout)
    if not device:
        sys.exit("relay device not found")
    return device


async def cmd_scan(args):
    await find(args.name, args.timeout)


async def write_message(client, message):
    slice_len = max(20, client.mtu_size - 3) - 1
    for frag in fragments(message, slice_len):
        await client.write_gatt_char(INBOX, frag, response=True)


async def cmd_run(args):
    device = await find(args.name, args.timeout)
    invalid_action = False

    def on_action(_, data):
        nonlocal invalid_action
        if len(data) != 6 or data[0] != 0x10 or data[5] not in (0, 1):
            invalid_action = True

    async with BleakClient(device, timeout=args.timeout) as client:
        # macOS pairs automatically on the first encrypted access.
        if sys.platform != "darwin":
            await client.pair()
        info = bytes(await client.read_gatt_char(INFO)).decode("utf-8", "replace")
        if not info.startswith("relay/1;"):
            sys.exit("not a relay/1 device; refusing to write")
        await client.start_notify(ACTIONS, on_action)

        await write_message(client, hello(args.phone))
        await write_message(client, time_sync())
        await write_message(client, clear_all())

        await write_message(client, notification(
            T_ADDED, 101, "com.whatsapp", "WhatsApp", "Ada", "Family", "Dinner at 8?",
            category=4, flags=0b11100, positive="Reply", negative="Clear"))
        long_text = ("This message is long enough to need several Inbox fragments. " * 9)[:512]
        await write_message(client, notification(
            T_ADDED, 102, "com.google.android.gm", "Gmail", "Quarterly report", "work",
            long_text, category=6, flags=0b10000, negative="Clear"))
        await write_message(client, notification(
            T_MODIFIED, 101, "com.whatsapp", "WhatsApp", "Ada", "Family", "Dinner at 8? (2 messages)",
            category=4, flags=0b11000, positive="Reply", negative="Clear"))
        await write_message(client, notification(T_ADDED, 103, "com.android.calendar", "Calendar",
                                                 "Standup", "", "in 5 minutes", category=5))
        await write_message(client, notification(T_REMOVED, 103))

        await asyncio.sleep(args.wait)
        await client.stop_notify(ACTIONS)
    if invalid_action:
        sys.exit("invalid relay action frame")


async def cmd_send(args):
    device = await find(args.name, args.timeout)
    kinds = {"added": T_ADDED, "modified": T_MODIFIED, "removed": T_REMOVED}
    async with BleakClient(device, timeout=args.timeout) as client:
        if not bytes(await client.read_gatt_char(INFO)).startswith(b"relay/1;"):
            sys.exit("not a relay/1 device; refusing to write")
        if args.type == "clear":
            msg = clear_all()
        elif args.type == "hello":
            msg = hello(args.phone)
        elif args.type == "time":
            msg = time_sync()
        else:
            msg = notification(kinds[args.type], args.uid, args.app_id, args.app_name, args.title,
                               args.subtitle, args.message, category=args.category, flags=args.flags,
                               positive=args.positive, negative=args.negative)
        await write_message(client, msg)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--name", default="Relay Probe", help="advertised device name")
    p.add_argument("--timeout", type=float, default=15.0)
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("scan")
    r = sub.add_parser("run")
    r.add_argument("--wait", type=float, default=30.0)
    r.add_argument("--phone", default="Relay test client")
    s = sub.add_parser("send")
    s.add_argument("--type", choices=["added", "modified", "removed", "clear", "hello", "time"], required=True)
    s.add_argument("--phone", default="Relay test client")
    s.add_argument("--uid", type=int, default=1)
    s.add_argument("--app-id", default="com.example")
    s.add_argument("--app-name", default="Example")
    s.add_argument("--title", default="")
    s.add_argument("--subtitle", default="")
    s.add_argument("--message", default="")
    s.add_argument("--category", type=int, default=0)
    s.add_argument("--flags", type=int, default=0)
    s.add_argument("--positive", default="")
    s.add_argument("--negative", default="")
    args = p.parse_args()
    asyncio.run({"scan": cmd_scan, "run": cmd_run, "send": cmd_send}[args.cmd](args))


if __name__ == "__main__":
    main()
