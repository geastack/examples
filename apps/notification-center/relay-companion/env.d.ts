declare module '*.css'

declare module '@geajs/core/jsx-runtime' {
  import type { GeaIntrinsicElements, GeaJsxElement, GeaJsxElementChildrenAttribute } from '@geastack/core'

  export namespace JSX {
    interface Element extends GeaJsxElement {}
    interface ElementChildrenAttribute extends GeaJsxElementChildrenAttribute {}
    interface IntrinsicElements extends GeaIntrinsicElements {}
  }

  export function jsx(type: unknown, props: unknown, key?: string | number): unknown
  export const jsxs: typeof jsx
  export function Fragment(props: { children?: unknown }): unknown
}

declare module '@geajs/core/jsx-dev-runtime' {
  export * from '@geajs/core/jsx-runtime'
}
