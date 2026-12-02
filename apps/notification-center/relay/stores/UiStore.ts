import { Store } from '@geastack/core'
import type { QrRun } from '../lib/qr'

// What the screens render. The controller derives every field from the model
// (lib/model.ts) and the device APIs; screens only read.

export const VIEW_CARD = 0
export const VIEW_HISTORY = 1
export const VIEW_STATUS = 2
export const VIEW_SETUP = 3

export interface HistoryRow {
  id: number
  appName: string
  initial: string
  color: string
  title: string
  preview: string
  age: string
  unread: boolean
  removed: boolean
}

// One recycled row of the history list: which notification it shows now, and
// where in the list's content it sits.
export interface HistorySlot extends HistoryRow {
  // Which recycled row this is (0..n-1): its key, so a re-fill patches the
  // same nodes instead of building new ones.
  slot: number
  top: number
  shown: boolean
}

export class RelayUiStore extends Store {
  view = VIEW_HISTORY
  clock = '--:--'
  unread = 0
  unreadText = 'No unread'
  toast = ''

  // Notification card
  cardId = 0
  cardAppName = ''
  cardInitial = ''
  cardColor = '#3b82f6'
  cardAge = ''
  cardTitle = ''
  cardSubtitle = ''
  cardMessage = ''
  cardPositive = ''
  cardNegative = ''
  cardRemoved = false
  cardPosition = ''

  // History: every notification, newest first. Only `slots` is drawn; the
  // list recycles them over `rowCount` rows as it scrolls.
  rows: HistoryRow[] = []
  rowCount = 0
  slots: HistorySlot[] = []
  historyEmpty = true

  // Status
  phoneLine = ''
  phoneDetail = ''
  batteryText = ''
  wifiLine = ''
  wifiDetail = ''
  urlText = ''
  mdnsText = ''
  pinText = ''
  quietText = ''
  quietActive = false
  wifiButton = ''
  qrRuns: QrRun[] = []
  qrSize = 0
  qrVisible = false

  // Pairing overlay
  pairing = false
  passkey = ''
  pairingTitle = ''

  // Setup (first boot)
  setupSsid = ''
  setupAddress = ''
  setupError = ''
  setupQrRuns: QrRun[] = []
  setupQrSize = 0
}

export const ui = new RelayUiStore()
