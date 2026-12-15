# Garden join check

Receive-only T190 test for the E290 LoRaWAN demo. The receiver checks the
23-byte join request, zero JoinEUI and expected DevEUI. It has no secret
keys. A matching frame shows DevNonce and the four MIC bytes in wire order.
Verify the MIC independently before treating a packet as authentic.

Run the provisioning step from the lorawan-garden-client README first. Then run

```sh
gea flash --board t190 --app lorawan-garden-join-check
GEA_JOIN_CHECK=1 gea flash --board e290 --app lorawan-garden-client
```

This opt-in test selects EU868 channel 0 (868.1 MHz) for the initial
SF9 join only. The receiver cannot hear the other channels or later
spreading factors. A restored session doesn't transmit a join request.
Preserve NVS. A local reception does not establish gateway coverage.

Reflash lora-garden-dashboard on the T190 after testing. Rebuild the E290
without the environment variable to return to normal channel selection.
