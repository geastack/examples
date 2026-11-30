// Retains the callback and runs it next frame, so it cannot be inert -- but it
// writes no property on anything, which is all the host-mutation census asks.
/** @gea-host-no-property-writes */
declare function requestAnimationFrame(callback: (timestampMs: number) => void): number
