# Bluetooth Speaker

Makes a board a Bluetooth loudspeaker. A phone or computer nearby lists it as
"Geastack Speaker" and pairs without a code. The screen then shows what is
playing and controls it.

- **Turn the knob** to change the volume. The phone's own volume follows, and
  the other way round.
- **Previous**, **play** and **next** control the phone's player.
- **Turn off** hides the speaker and frees the radio.

Titles show in Latin, Greek and Cyrillic letters. The `unicode-range` in
[App.css](components/App.css) sets which letters the font carries onto the
board; anything else shows as "?".

It needs Classic Bluetooth and a speaker, such as the
[VIEWE DesKnob](https://github.com/VIEWESMART/VIEWE-DesKnob), an ESP32-S31.
Other boards say that they have no Bluetooth audio.

The app is one `BluetoothSpeaker` object from `@geastack/core`, read by
[a store](stores/SpeakerStore.ts). An app that uses it cannot also use the
Bluetooth LE APIs, because the chip runs one Bluetooth stack per firmware.
