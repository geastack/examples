# Relay GATT protocol (v1)

How the Relay Android companion forwards notifications to a Relay device.
iPhones do not use this: the device reads them straight from Apple's
Notification Center Service (ANCS), and both paths surface as the same
`PhoneLink` event stream on the device.

The device is the GATT server (peripheral); the phone is the client (central).
Every characteristic except Info requires an encrypted, bonded link.

## Service and characteristics

| Name | UUID | Properties |
| --- | --- | --- |
| Relay service | `52454c41-5900-4e6f-7469-667947656100` | primary |
| Inbox | `52454c41-5900-4e6f-7469-667947656101` | write (encrypted) |
| Actions | `52454c41-5900-4e6f-7469-667947656102` | notify (encrypted) |
| Info | `52454c41-5900-4e6f-7469-667947656104` | read |

The device puts the Relay service UUID in its scan response, so the companion
can filter on it (CompanionDeviceManager `BluetoothLeDeviceFilter`).

Info reads as UTF-8 `relay/1;fw=<firmware version>`. A client that does not
find `relay/1` must not write.

## Framing (Inbox)

A message can be longer than one ATT write, so each write carries a one-byte
header and a slice of the message:

```
byte 0   flags   bit 0 = first fragment, bit 1 = last fragment
byte 1.. payload slice
```

A message that fits in one write has both bits set. The device starts a new
message on every `first` fragment (discarding any unfinished one), appends
until `last`, then parses. Messages are at most 2048 bytes; the device drops
longer ones. The phone sends with write-with-response so fragments arrive in
order and back-pressure is natural; it negotiates MTU 247 first.

## Message

```
byte 0   type
byte 1.. TLV fields: tag (u8), length (u16 little endian), value
```

Unknown tags are skipped, so fields can be added without a version bump.
Integers are little endian. Strings are UTF-8, not NUL-terminated.

### Types

| Type | Name | Fields |
| --- | --- | --- |
| `0x01` | Added | uid, appId, appName, title, subtitle, message, time, category, flags, positiveLabel, negativeLabel |
| `0x02` | Modified | same as Added |
| `0x03` | Removed | uid |
| `0x04` | ClearAll | none: the phone dropped every notification (also sent after reconnect, before replaying active ones) |
| `0x05` | TimeSync | epochMs, tzOffsetMinutes |
| `0x06` | Hello | protocolVersion, phoneName (first message on every connection) |

### Tags

| Tag | Field | Encoding |
| --- | --- | --- |
| `0x01` | uid | u32. The companion assigns it per notification key and keeps it stable for the key's lifetime |
| `0x02` | appId | string, Android package name |
| `0x03` | appName | string, app label |
| `0x04` | title | string, at most 64 bytes |
| `0x05` | subtitle | string, at most 64 bytes (Android sub-text / conversation title) |
| `0x06` | message | string, at most 512 bytes |
| `0x07` | time | u64, epoch ms of `Notification.when` in the phone's local time (UTC epoch + tz offset) |
| `0x08` | category | u8, ANCS CategoryID (mapping below) |
| `0x09` | flags | u8, ANCS EventFlags: bit 0 silent, 1 important, 2 pre-existing, 3 positive action, 4 negative action |
| `0x0a` | positiveLabel | string, label of the notification's first action, if any |
| `0x0b` | negativeLabel | string, always "Clear" when the notification is clearable |
| `0x0c` | tzOffsetMinutes | i16 |
| `0x0d` | epochMs | u64, UTC |
| `0x0e` | protocolVersion | u8, currently 1 |
| `0x0f` | phoneName | string |

The companion truncates strings to the limits above on a UTF-8 code point
boundary; the device also clamps.

### Android category to ANCS CategoryID

| `Notification.category` | CategoryID |
| --- | --- |
| `call` (ringing) | 1 incoming call |
| `missed_call` | 2 missed call |
| `voicemail` | 3 voicemail |
| `msg`, `social` | 4 social |
| `event`, `reminder`, `alarm` | 5 schedule |
| `email` | 6 email |
| `recommendation` | 7 news |
| `workout` | 8 health and fitness |
| `transport`, `navigation` | 10 location |
| anything else | 0 other |

## Actions (device to phone)

The device notifies on Actions when the user acts on a notification:

```
byte 0     0x10 PerformAction
bytes 1-4  uid (u32)
byte 5     0 = positive (run the first action), 1 = negative (cancel / dismiss)
```

The companion maps the uid back to its notification key and calls the
action's `PendingIntent` (positive) or `cancelNotification(key)` (negative).

## Connection lifecycle

1. The companion connects, requests MTU 247, bonds if not bonded, reads Info,
   subscribes to Actions.
2. It writes Hello, TimeSync, ClearAll, then Added for every active
   notification with flag bit 2 (pre-existing) set.
3. From then on it streams Added / Modified / Removed as the listener sees them.
4. On disconnect the companion reconnects with autoConnect; the device keeps
   advertising while no phone is connected.
