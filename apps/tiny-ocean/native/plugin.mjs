// Binds what boat.ts, lens.ts, ocean.ts, shade.ts, water.ts and water.worker.ts declare to
// native/ocean_native.h.
import { fileURLToPath } from 'node:url'
import { inertPluginInstance } from '@geastack/compiler/plugin'

const functions = {
  oceanStep: 'gea::host::ocean_native::step',
  oceanOptics: 'gea::host::ocean_native::optics',
  oceanWipe: 'gea::host::ocean_native::wipe',
  oceanOutline: 'gea::host::ocean_native::outline',
  oceanFill: 'gea::host::ocean_native::fill',
  oceanLend: 'gea::host::ocean_native::lend',
  oceanReclaim: 'gea::host::ocean_native::reclaim',
  oceanReady: 'gea::host::ocean_native::ready',
  oceanLayBy: 'gea::host::ocean_native::layBy',
  oceanPaint: 'gea::host::ocean_native::paint',
  oceanLens: 'gea::host::ocean_native::lens',
}

export const geatscPlugin = () => ({
  name: 'ocean-native',
  instantiate() {
    const header = fileURLToPath(new URL('./ocean_native.h', import.meta.url))
    const include = [`#include ${JSON.stringify(header)}`]

    return {
      ...inertPluginInstance,
      capabilities: {
        ...inertPluginInstance.capabilities,
        hostFunctions: new Map(Object.entries(functions)),
        hostPreambles: new Map(Object.values(functions).map((name) => [name, include])),
      },
    }
  },
})
