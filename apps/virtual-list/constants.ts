import { Display } from '@geastack/core'

export const DISPLAY_W = Math.max(1, Math.floor(window.innerWidth))
export const DISPLAY_H = Math.max(1, Math.floor(window.innerHeight))
export const CSS_PX = Math.max(1, Display.getDevicePixelRatio())

// Header chrome holds DPR-scaled text, so its height tracks the device pixel
// ratio (matches the .probe-hud / .probe-scale CSS heights below).
export const HUD_H = Math.round(96 * CSS_PX)
export const SCALE_H = Math.round(22 * CSS_PX)
export const LIST_H = DISPLAY_H - HUD_H - SCALE_H

export const ITEM_COUNT = 5000

// Used only for the HUD before the native list reports its measured height.
export const ITEM_HEIGHT = Math.max(48, Math.round(DISPLAY_H * 0.18))
