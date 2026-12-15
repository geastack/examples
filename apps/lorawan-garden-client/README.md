# Tomato garden on The Things Network

This E290 test uses EU868 Class A, LoRaWAN 1.0.4 or 1.1 and OTAA. The E290
leaves the direct LoRa garden link while running this app. The T190
will go stale unless a separate service forwards the data.

Register the device on TTN. Create shared/garden-e290.local.json with
region EU868, version 1.1.0, joinEui and devEui (16 hex characters each),
and appKey and nwkKey (32 hex characters each). Use printed byte order
without spaces. Protect the file with mode 600.

For the separate 1.0.4 registration use shared/garden-e290-v104.local.json
with version 1.0.4, a distinct devEui and appKey, and omit nwkKey. Run
`node scripts/provision-garden.mjs 1.0.4` instead of the default provisioning
command below. The E290 garden app keeps these credentials' nonce and
session records in garden_v104. The original 1.1 registration still uses
gea_lorawan. Keep each profile bound to its registered device identity.

From the examples workspace run

```sh
umask 077
node scripts/provision-garden.mjs
gea flash --board e290 --app lorawan-garden-client
```

The local JSON and generated shared/garden-otaa.ts are ignored by Git.
The firmware and build outputs contain keys. Keep them private.

After activation or session restoration the app sends one confirmed
humidity sample on port 1 (one byte, 0x40 for 64%). Join failures retry
after two and four minutes, up to three attempts per boot. After a
missing join accept, the driver moves from SF9 to SF11 then SF12.
The first uplink waits for the radio duty-cycle cooldown on the worker.
This can leave the display on Joined for several minutes. Avoid rapid
reboots. Check the device's Live data in the TTN console for the uplink.
The screen reports local send completion. In BOARDINFO, join_status
-1118 means a new session, -1117 a restored session, -1116 no join
accept. ack=1 means the network acknowledged the uplink.

To return to the direct link run
`gea flash --board e290 --app lora-garden-sensor` without erasing NVS.
