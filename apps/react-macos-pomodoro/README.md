# Pomodoro on macOS

This React JSX example runs as a native Geastack macOS app. The timer starts
with a 25-minute focus session. Use the duration controls before starting to
choose 1–60 minutes. After each completed focus session, start the next break
when you're ready. Breaks last five minutes, or fifteen minutes after every
fourth focus session. The session count resets when you quit the app.

Run from the examples workspace on macOS with Xcode installed:

```sh
npm ci
npx gea run --target macos react-macos-pomodoro
```

Geastack detects React and mounts the default-exported component in
`index.tsx`. Type-check the example with
`npx tsc -p apps/react-macos-pomodoro/tsconfig.json`.
