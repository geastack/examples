import { Display, type PointerEvent } from '@geastack/core'
import { DISPLAY_HEIGHT, DISPLAY_WIDTH, gameViewHeightFor, usesTallControlsLayoutFor } from './runtime'

export class InputState {
  left = false
  right = false
  jump = false
  restart = false
  jumpKey = 0
  jumpPending = false
  resetPending = false

  keyDown(code: number) {
    if (this.jumpKey || (code !== 13 && code !== 32 && code !== 37 && code !== 39)) return
    this.jumpKey = code
    this.jumpPending = true
  }

  keyUp(code: number) {
    if (this.jumpKey === code) this.jumpKey = 0
  }

  clear() {
    this.left = false
    this.right = false
    this.jump = false
    this.restart = false
  }

  // Event-driven only — exactly like the web: no device polling.
  // left/right/jump/restart are recomputed whenever a pointer event fires.
  poll() {
    this.left = pointer.left
    this.right = pointer.right
    this.jump = pointer.jump || this.jumpPending || this.jumpKey !== 0
    this.restart = this.resetPending
    this.jumpPending = false
    this.resetPending = false
  }
}

export type ControlButtonId = 'left' | 'right' | 'jump' | 'restart'

export type ControlButton = {
  id: ControlButtonId
  x: number
  y: number
  w: number
  h: number
}

const pointer = new InputState()

type PointerContact = {
  pointerId: number
  control: ControlButtonId
  latchedMove: 0 | -1 | 1
}

let pointerContacts: PointerContact[] = []

export function getControlButtons(width = DISPLAY_WIDTH, height = DISPLAY_HEIGHT): ControlButton[] {
  const inset = width === height && width >= 420
  const margin = inset ? Math.floor(width * 0.22) : 10
  const gap = 8
  const buttonH = inset ? 48 : 66
  const buttonY = usesTallControlsLayoutFor(width, height) ? gameViewHeightFor(width, height) + 12 : height - buttonH - (inset ? 52 : 12)
  const moveW = inset ? 48 : 66
  const jumpW = inset ? 98 : 112
  const resetW = 80
  const resetH = 30

  return [
    { id: 'left', x: margin, y: buttonY, w: moveW, h: buttonH },
    { id: 'right', x: margin + moveW + gap, y: buttonY, w: moveW, h: buttonH },
    { id: 'jump', x: width - margin - jumpW, y: buttonY, w: jumpW, h: buttonH },
    { id: 'restart', x: width - margin - resetW, y: inset ? 70 : 44, w: resetW, h: resetH }
  ]
}

function hitControl(x: number, y: number) {
  const controls = getControlButtons()
  for (let i = 0; i < controls.length; i++) {
    const control = controls[i]
    if (x >= control.x && x < control.x + control.w && y >= control.y && y < control.y + control.h) {
      return control.id
    }
  }
  return undefined
}

function applyControl(input: InputState, control: ControlButtonId) {
  if (control === 'left') input.left = true
  else if (control === 'right') input.right = true
  else if (control === 'jump') input.jump = true
  else if (control === 'restart') input.restart = true
}

function syncPointerControls() {
  pointer.clear()
  let jumpMoveLatch = 0
  for (let i = 0; i < pointerContacts.length; i++) {
    const contact = pointerContacts[i]
    applyControl(pointer, contact.control)
    if (contact.control === 'jump' && contact.latchedMove !== 0) jumpMoveLatch = contact.latchedMove
  }
  if (pointer.jump && !pointer.left && !pointer.right && jumpMoveLatch !== 0) {
    if (jumpMoveLatch < 0) pointer.left = true
    if (jumpMoveLatch > 0) pointer.right = true
  }
}

function findPointerContact(pointerId: number) {
  for (let i = 0; i < pointerContacts.length; i++) {
    if (pointerContacts[i].pointerId === pointerId) return i
  }
  return -1
}

function removePointerContactAt(removeIndex: number) {
  const nextContacts: PointerContact[] = []
  for (let i = 0; i < pointerContacts.length; i++) {
    if (i !== removeIndex) nextContacts.push(pointerContacts[i])
  }
  pointerContacts = nextContacts
}

function setPointerContact(pointerId: number, control: ControlButtonId | '') {
  const index = findPointerContact(pointerId)
  if (control === '') {
    if (index >= 0) removePointerContactAt(index)
    syncPointerControls()
    return
  }
  const latchedMove = control === 'left' ? -1 : control === 'right' ? 1 : 0
  if (index >= 0) {
    pointerContacts[index].control = control
    if (latchedMove !== 0) pointerContacts[index].latchedMove = latchedMove
  } else {
    pointerContacts.push({ pointerId, control, latchedMove })
  }
  syncPointerControls()
}

function pointerIdForEvent(event: PointerEvent) {
  return Math.floor(event.pointerId)
}

function updatePointer(event: PointerEvent, down: boolean) {
  if (!down) {
    setPointerContact(pointerIdForEvent(event), '')
    return
  }

  // Pointer events use CSS pixels. Display.ctx draws in panel pixels.
  const scale = Display.getDevicePixelRatio()
  const x = Math.round(event.clientX * scale)
  const y = Math.round(event.clientY * scale)
  setPointerContact(pointerIdForEvent(event), hitControl(x, y) || '')
  event.preventDefault()
}

type PointerHandlers = {
  down: (event: PointerEvent) => void
  move: (event: PointerEvent) => void
  up: (event: PointerEvent) => void
}

function pointerHandlers(input: InputState): PointerHandlers {
  return {
    down: (event: PointerEvent) => {
      updatePointer(event, true)
      if (pointer.restart) input.resetPending = true
      if (pointer.jump) input.jumpPending = true
    },
    move: (event: PointerEvent) => {
      if (findPointerContact(pointerIdForEvent(event)) < 0) return
      updatePointer(event, true)
    },
    up: (event: PointerEvent) => {
      updatePointer(event, false)
    }
  }
}

export function bindInput(): InputState {
  const input = new InputState()
  const handlers = pointerHandlers(input)

  document.addEventListener('keydown', event => input.keyDown(event.keyCode))
  document.addEventListener('keyup', event => input.keyUp(event.keyCode))
  document.body.addEventListener('pointerdown', handlers.down)
  document.body.addEventListener('pointermove', handlers.move)
  document.body.addEventListener('pointerup', handlers.up)

  return input
}
