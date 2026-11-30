# React counter on macOS

This experiment uses React 19.3.1 and React DOM 19.3.1. It mounts a
`useState` counter with `createRoot` and passes Vite’s production React,
React DOM, and Scheduler bundle to geatsc for native C++ generation.

From the examples workspace on macOS, with Xcode installed:

```sh
npm ci
npx gea run --target macos react-macos-counter
```

To type-check the counter:

```sh
npx tsc -p apps/react-macos-counter/tsconfig.json
```

The TypeScript configuration uses the sibling Geastack Core checkout's host
declarations. Vite produces the bundle. Geatsc currently fails certification
in React DOM before it can produce a macOS executable.
