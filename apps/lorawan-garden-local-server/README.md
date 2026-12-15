# Local garden OTAA test

The T190 acts as a one-device LoRaWAN 1.0.4 test server for the E290.
It does not use a gateway, Wi-Fi, TTN or a host process. Both use
868.1 MHz, SF9, BW125 and public sync word 0x34. Use matching antennas
and a permitted EU868 test location.

From the examples repository with the local Geastack toolchain selected
and the targets repository next to examples, run

```sh
umask 077
node scripts/pair-local-otaa.mjs
gea flash --board t190 --app lorawan-garden-local-server
gea flash --board e290 --app lorawan-garden-local-client
```

For the 5 FPS seedling on the FPC-7519revb panel, prefix the E290 flash
command with `GEA_E290_FAST_LUT=1`. This experimental waveform can leave
ghosting. The default uses the slower factory waveform.

Restart both boards together. The T190 opens its radio immediately while
showing Standby for ten seconds. It shows Listening before displaying any
early join result. Start recording once the E290 has refreshed to Standby. It
shows Joining T190 at twelve seconds and waits three more seconds before
sending its request. The normal five-second RX1 wait follows. The provisioning script
creates a local test identity once and reuses it. The ignored JSON, TS,
C++ header and firmware images contain the test key. Keep them private.
Do not use a public network's credentials. The local_node and local_otaa
NVS namespaces are separate from the TTN records. Keep both boards'
counters intact across flashes.

The T190 verifies the join MIC and increments its accepted DevNonce
high-water mark before transmitting a JoinAccept in RX1 after five
seconds. The E290 waits for the duty-cycle cooldown before sending
one confirmed byte on FPort 1. The server verifies FCntUp 0, decrypts
the sample and sends a payload-free ACK in RX1 one second later.
Check the node's BOARDINFO for join_status=-1118 (new session),
uplink_status=1 (RX1) and ack=1. The server display alone only confirms
that the ACK was transmitted.

To repeat, restart both boards together after at least
one minute from the last exchange. This fixture deliberately permits only
one confirmed reading per new session. It does not implement a general
network server, RX2 fallback, multi-channel reception or TTN forwarding.

For the independent packet vectors, run from the targets repository
after fetching the T190 managed components through a normal build.

```sh
T=targets/esp32-s3/heltec/vision-master-t190
R=$T/managed_components/RadioLib/src
clang++ -std=c++17 -I"$R" "$R/utils/Cryptography.cpp" "$T/test/local-otaa.cpp" -o build/local-otaa-test
build/local-otaa-test
```
