# Tomato garden

The E290 generates a relative humidity value every 30 seconds. Both displays
start with the same 16 fixed samples. The sensor sends the full window
oldest first so a dashboard reboot or missed update heals on the next
packet. The T190 scrolls the plot over 650 ms and only shows a live
value after receiving an authenticated packet.
USER toggles pause. The white LED marks transmission.
The dashboard shows time since reception. STALE means at least 75 seconds since
the last valid sample. The min/max range covers the visible samples.

Use two matching high-band radios with antennas installed and a permitted
channel. Both examples select 868.5 MHz. From the examples project, with
the local Geastack targets, core, host and plugin selected:

```sh
node scripts/pair-garden.mjs
gea flash --board t190 --app lora-garden-dashboard
gea flash --board e290 --app lora-garden-sensor
```

Generate the pair key once. The script refuses to overwrite an existing
key. The ignored shared/garden-key.ts is compiled into both demo images.
Treat the file and firmware as secrets. For deployment provision secrets
separately. Replace the key on both devices after erasing or rolling back
counter storage. The dashboard authenticates the sender name garden and
accepts exactly 16 bytes, each in the range 0–100. Local send completion does not confirm
reception. Use the dashboard's age and the two BOARDINFO counters to check
the link.
