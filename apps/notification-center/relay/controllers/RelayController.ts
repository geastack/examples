import { Display, PhoneLink, type VirtualListElement } from '@geastack/core'
import { type NotificationItem, SOURCE_ANDROID, SOURCE_IOS, SOURCE_TEST, WIFI_ON_DEMAND } from '../shared/types'
import { avatarColor, clockText, drawable, initialOf, oneLine, relativeTime, truncate, utf8Encode } from '../shared/text'
import { apiEffects, deviceAddress, phonePlatform, runAction, statusRecord } from '../lib/api'
import { playChime, buzz, buzzTick } from '../lib/chime'
import { localNow } from '../lib/clock'
import { DEMO_FIRST_MS, DEMO_INTERVAL_MS, demoRemoval, nextDemoNotification, testNotification } from '../lib/demoFeed'
import { relay } from '../lib/model'
import { NET_CONNECTING, NET_FAILED, NET_OFF, NET_ONLINE, NET_SETUP, SETUP_ADDRESS, net } from '../lib/netState'
import { applyWifiMode, initNetwork, tickNetwork, wifiOff, wifiOn, wifiSecondsLeft } from '../lib/network'
import { type IncomingNotification, OUTCOME_WAKE, inQuietHours, ingest, lastIngest, wake } from '../lib/pipeline'
import { encodeQr, qrRuns } from '../lib/qr'
import { type HistoryRow, type HistorySlot, VIEW_CARD, VIEW_HISTORY, VIEW_SETUP, VIEW_STATUS, ui } from '../stores/UiStore'
import { monoNow } from '../shared/time'

// Ties the device together: polls the phone link, runs the notification
// pipeline, owns the screen power (dark by default, awake on a notification or
// a press), routes buttons and touch, and keeps the screens' view model fresh.

// The history list draws this many recycled rows, whatever its length: enough
// to cover the visible window plus a few either side while it scrolls.
const LIST_SLOTS = 8
const LIST_OVERSCAN = 2
// Row pitch before the list has laid out its first row (then it is measured).
const LIST_ROW_FALLBACK = 112
const LONG_PRESS_MS = 900
const SWIPE_PX = 70
const TAP_GUARD_MS = 450
const TOAST_MS = 2200
const MDNS_AVAILABLE = false

// When a notification happened: the phone's own timestamp, else when it
// arrived (both wall-clock milliseconds). Never later than its arrival:
// Calendar stamps an invitation with the event's (future) date.
function postedAt(item: NotificationItem): number {
  return item.time > 0 && item.time < item.receivedAt ? item.time : item.receivedAt
}

export class RelayController {
  lastPhoneSeq = -1
  phoneStarted = 0
  demoMode = 0
  nextDemoAt = 0
  demoCount = 0
  demoRemoveUid = 0

  awake = true
  lastInteraction = 0
  // Taps are ignored until then: the touch that woke the screen, or the
  // release that ended a swipe, must not also press what is under it.
  ignoreTapsUntil = 0

  powerDownAt = 0
  powerLongFired = 0

  touchStartX = 0
  touchStartY = 0
  touchLastX = 0
  touchLastY = 0
  touching = 0

  seenModelVersion = 0
  seenNetVersion = 0
  seenSettingsVersion = 1
  seenPhoneVersion = 1
  lastSlowRefresh = 0
  toastUntil = 0
  slotRows: number[] = []
  slotsStale = true
  slotRowH = 0
  qrText = ''
  phoneStateText = ''
  phonePasskey = ''

  init() {
    const nowMs = monoNow()
    relay.load()
    Display.setBrightness(relay.settings.brightness)

    const state = PhoneLink.state()
    this.demoMode = state == 'unsupported' ? 1 : 0
    if (!this.demoMode) {
      PhoneLink.start(relay.settings.deviceName)
      this.phoneStarted = 1
    } else {
      this.nextDemoAt = nowMs + DEMO_FIRST_MS
    }

    initNetwork(nowMs)
    ui.view = net.setupMode ? VIEW_SETUP : VIEW_HISTORY
    this.refreshAll(nowMs)
    // Show the boot state for one timeout, then go dark.
    this.wakeScreen(nowMs)
  }

  // ---- screen power --------------------------------------------------------

  wakeScreen(nowMs: number) {
    this.lastInteraction = nowMs
    if (!this.awake || !Display.awake()) {
      Display.wake()
      this.awake = true
      this.refreshAll(nowMs)
    }
  }

  sleepScreen() {
    if (!this.awake) return
    Display.sleep()
    this.awake = false
  }

  keepAwake(): boolean {
    return ui.pairing
  }

  // A touch anywhere. While dark it only wakes the screen.
  touchStart(x: number, y: number) {
    const nowMs = monoNow()
    this.touchStartX = x
    this.touchStartY = y
    this.touchLastX = x
    this.touchLastY = y
    this.touching = 1
    if (!this.awake || !Display.awake()) {
      this.ignoreTapsUntil = nowMs + TAP_GUARD_MS + 300
      this.wakeScreen(nowMs)
      return
    }
    this.lastInteraction = nowMs
  }

  touchMove(x: number, y: number) {
    this.touchLastX = x
    this.touchLastY = y
    this.lastInteraction = monoNow()
  }

  touchEnd() {
    if (!this.touching) return
    this.touching = 0
    const nowMs = monoNow()
    this.lastInteraction = nowMs
    const dx = this.touchLastX - this.touchStartX
    const dy = this.touchLastY - this.touchStartY
    if (nowMs < this.ignoreTapsUntil) return
    if (ui.view == VIEW_CARD && Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
      this.ignoreTapsUntil = nowMs + TAP_GUARD_MS
      this.dismissCard()
    }
  }

  acceptTap(): boolean {
    const nowMs = monoNow()
    this.lastInteraction = nowMs
    if (!this.awake) {
      this.wakeScreen(nowMs)
      return false
    }
    return nowMs >= this.ignoreTapsUntil
  }

  // ---- buttons -------------------------------------------------------------

  keyDown(code: string, key: string) {
    const nowMs = monoNow()
    if (code == 'Power' || (code != 'Boot' && key == 'Enter')) {
      if (this.powerDownAt == 0) {
        this.powerDownAt = nowMs
        this.powerLongFired = 0
      }
      return
    }
    if (code == 'Boot' || key == 'Escape') this.bootPress(nowMs)
  }

  keyUp(code: string, key: string) {
    const nowMs = monoNow()
    if (code == 'Power' || (code != 'Boot' && key == 'Enter')) {
      const down = this.powerDownAt
      this.powerDownAt = 0
      if (down == 0 || this.powerLongFired) return
      this.powerShortPress(nowMs)
    }
  }

  powerShortPress(nowMs: number) {
    if (!this.awake || !Display.awake()) {
      this.wakeScreen(nowMs)
      return
    }
    this.sleepScreen()
  }

  powerLongPress(nowMs: number) {
    this.wakeScreen(nowMs)
    if (!net.setupMode) wifiOn(nowMs)
    this.showView(VIEW_STATUS, nowMs)
    this.showToast(net.setupMode ? 'Setup mode' : 'Wi-Fi on', nowMs)
  }

  bootPress(nowMs: number) {
    if (!this.awake || !Display.awake()) {
      this.wakeScreen(nowMs)
      return
    }
    this.lastInteraction = nowMs
    if (ui.view == VIEW_CARD) this.dismissCard()
    else if (ui.view == VIEW_HISTORY) this.showView(VIEW_STATUS, nowMs)
    else this.showView(net.setupMode && ui.view != VIEW_SETUP ? VIEW_SETUP : VIEW_HISTORY, nowMs)
  }

  // ---- navigation ----------------------------------------------------------

  showView(view: number, nowMs: number) {
    ui.view = view
    this.refreshAll(nowMs)
  }

  homeView(): number {
    return net.setupMode ? VIEW_SETUP : VIEW_HISTORY
  }

  openCard(id: number) {
    if (!this.acceptTap()) return
    this.showCard(id, monoNow())
  }

  showCard(id: number, nowMs: number) {
    const at = relay.indexOfId(id)
    if (at < 0) {
      this.showView(this.homeView(), nowMs)
      return
    }
    ui.cardId = id
    ui.view = VIEW_CARD
    this.fillCard(relay.history[at], nowMs)
  }

  // Marks the card read and goes back to the list.
  dismissCard() {
    const nowMs = monoNow()
    relay.markRead(ui.cardId)
    this.showView(VIEW_HISTORY, nowMs)
  }

  // The list scrolled to the top, where the newest notification is.
  showList(nowMs: number) {
    if (ui.view != VIEW_HISTORY) this.showView(VIEW_HISTORY, nowMs)
    const list = this.listElement()
    if (list) list.scrollTop = 0
    this.layoutList()
  }

  tapCard() {
    if (!this.acceptTap()) return
    this.dismissCard()
  }

  cardAction(positive: boolean) {
    if (!this.acceptTap()) return
    const nowMs = monoNow()
    const ok = runAction(ui.cardId, positive)
    if (!ok) {
      this.showToast('Phone not connected', nowMs)
      relay.markRead(ui.cardId)
    } else if (positive) {
      this.showToast('Sent to phone', nowMs)
    }
    this.dismissCard()
  }

  tapHistoryHeader() {
    if (!this.acceptTap()) return
    this.showView(VIEW_STATUS, monoNow())
  }

  tapBack() {
    if (!this.acceptTap()) return
    this.showView(this.homeView(), monoNow())
  }

  tapShowHistory() {
    if (!this.acceptTap()) return
    this.showView(VIEW_HISTORY, monoNow())
  }

  tapReadAll() {
    if (!this.acceptTap()) return
    relay.markAllRead()
    this.refreshAll(monoNow())
  }

  tapWifi() {
    if (!this.acceptTap()) return
    const nowMs = monoNow()
    if (net.setupMode) return
    if (net.state == NET_OFF || net.state == NET_FAILED) wifiOn(nowMs)
    else if (relay.settings.wifiMode == WIFI_ON_DEMAND) wifiOff()
    this.refreshAll(nowMs)
  }

  tapTest() {
    if (!this.acceptTap()) return
    ingest(testNotification('', ''))
  }

  showToast(text: string, nowMs: number) {
    ui.toast = text
    this.toastUntil = nowMs + TOAST_MS
  }

  // ---- phone link ----------------------------------------------------------

  sourceForPlatform(): string {
    const platform = phonePlatform()
    if (platform == 'ios') return SOURCE_IOS
    if (platform == 'android') return SOURCE_ANDROID
    return SOURCE_IOS
  }

  slotEvent(source: string): IncomingNotification {
    return {
      kind: PhoneLink.kind(),
      uid: PhoneLink.uid(),
      source,
      appId: PhoneLink.appId(),
      appName: PhoneLink.appName(),
      title: PhoneLink.title(),
      subtitle: PhoneLink.subtitle(),
      message: PhoneLink.message(),
      time: PhoneLink.time(),
      category: PhoneLink.category(),
      flags: PhoneLink.flags(),
      positiveLabel: PhoneLink.positiveLabel(),
      negativeLabel: PhoneLink.negativeLabel()
    }
  }

  pollPhone() {
    const seq: number = PhoneLink.seq()
    if (seq == this.lastPhoneSeq) return
    this.lastPhoneSeq = seq
    const source = this.sourceForPlatform()
    let guard = 0
    const start = monoNow()
    while (guard < 64 && PhoneLink.next()) {
      ingest(this.slotEvent(source))
      guard++
    }
    const took = Math.round(monoNow() - start)
    if (took >= 100) console.log('relay: ingesting ' + guard + ' phone events took ' + took + ' ms')
  }

  runDemo(nowMs: number) {
    if (!this.demoMode || nowMs < this.nextDemoAt) return
    this.nextDemoAt = nowMs + DEMO_INTERVAL_MS
    // Every fourth tick the phone "clears" the previous sample instead.
    if (this.demoCount % 4 == 3 && this.demoRemoveUid != 0) {
      ingest(demoRemoval(this.demoRemoveUid))
      this.demoRemoveUid = 0
    } else {
      ingest(nextDemoNotification())
      if (lastIngest.id != 0) {
        const at = relay.indexOfId(lastIngest.id)
        if (at >= 0) this.demoRemoveUid = relay.history[at].uid
      }
    }
    this.demoCount++
  }

  // ---- tick ----------------------------------------------------------------

  tick(nowMs: number) {
    // Backstop for the scroll follower: a scroll that ended between its frames
    // (or began without a touch event) still lands on the right rows.
    if (ui.view == VIEW_HISTORY && this.awake) this.layoutList()
    this.pollPhone()
    this.runDemo(nowMs)
    buzzTick(nowMs)

    if (wake.pending) {
      wake.pending = 0
      // Asleep: wake onto the top of the list, where the new one is. Awake:
      // the list just grows; never yank someone who is scrolling.
      if (!this.awake || !Display.awake()) {
        this.wakeScreen(nowMs)
        this.showList(nowMs)
      } else {
        this.lastInteraction = nowMs
      }
      if (wake.chime) playChime()
      if (wake.vibrate) buzz()
    }

    // PWR held: the long press fires while still held.
    if (this.powerDownAt != 0 && !this.powerLongFired && nowMs - this.powerDownAt >= LONG_PRESS_MS) {
      this.powerLongFired = 1
      this.powerLongPress(nowMs)
    }

    tickNetwork(nowMs)
    if (net.announce) {
      net.announce = 0
      this.wakeScreen(nowMs)
      this.showView(VIEW_STATUS, nowMs)
      this.showToast('Online at ' + deviceAddress(), nowMs)
    }

    if (apiEffects.settingsVersion != this.seenSettingsVersion) {
      this.seenSettingsVersion = apiEffects.settingsVersion
      Display.setBrightness(relay.settings.brightness)
      applyWifiMode(nowMs)
    }
    if (apiEffects.phoneVersion != this.seenPhoneVersion) {
      this.seenPhoneVersion = apiEffects.phoneVersion
      if (this.phoneStarted) PhoneLink.start(relay.settings.deviceName)
    }

    relay.flush(nowMs, !this.awake && !wake.pending)
    this.refreshPairing(nowMs)

    if (this.toastUntil != 0 && nowMs >= this.toastUntil) {
      this.toastUntil = 0
      ui.toast = ''
    }

    if (this.awake) {
      if (relay.version != this.seenModelVersion || net.version != this.seenNetVersion) {
        this.refreshAll(nowMs)
      } else if (nowMs - this.lastSlowRefresh >= 1000) {
        this.refreshSlow(nowMs)
      }
      if (!this.keepAwake() && nowMs - this.lastInteraction > relay.settings.screenTimeoutSec * 1000) {
        this.sleepScreen()
      }
    }
  }

  // ---- view model ----------------------------------------------------------

  refreshPairing(nowMs: number) {
    const state = PhoneLink.state()
    const passkey = PhoneLink.passkey()
    if (state == this.phoneStateText && passkey == this.phonePasskey) return
    this.phoneStateText = state
    this.phonePasskey = passkey
    const pairing = state == 'pairing' || passkey.length > 0
    if (pairing && !ui.pairing) this.wakeScreen(nowMs)
    ui.pairing = pairing
    ui.passkey = passkey.length == 6 ? passkey.substring(0, 3) + ' ' + passkey.substring(3) : passkey
    ui.pairingTitle = passkey.length > 0 ? 'Confirm this code on your phone' : 'Pairing with your phone'
    net.version++
  }

  refreshAll(nowMs: number) {
    this.seenModelVersion = relay.version
    this.seenNetVersion = net.version
    ui.unread = relay.unreadCount()
    ui.unreadText = ui.unread == 0 ? 'No unread' : ui.unread == 1 ? '1 unread' : ui.unread + ' unread'
    if (ui.view == VIEW_CARD) {
      const at = relay.indexOfId(ui.cardId)
      if (at >= 0) this.fillCard(relay.history[at], nowMs)
      else ui.view = this.homeView()
    }
    if (ui.view == VIEW_HISTORY) this.fillHistory(nowMs)
    if (ui.view == VIEW_STATUS) this.fillStatus(nowMs)
    if (ui.view == VIEW_SETUP) this.fillSetup()
    this.refreshSlow(nowMs)
  }

  // Once a second: the clock and the ages.
  refreshSlow(nowMs: number) {
    this.lastSlowRefresh = nowMs
    const local = localNow()
    ui.clock = clockText(local)
    if (ui.view == VIEW_CARD) {
      const at = relay.indexOfId(ui.cardId)
      if (at >= 0) ui.cardAge = this.ageOf(relay.history[at], local, nowMs)
    } else if (ui.view == VIEW_STATUS) {
      this.fillStatusClock(nowMs)
    }
  }

  ageOf(item: NotificationItem, localMs: number, nowMs: number): string {
    if (item.time > 0 && item.time < item.receivedAt) return relativeTime(item.time, localMs)
    return relativeTime(item.receivedAt, Date.now())
  }

  fillCard(item: NotificationItem, nowMs: number) {
    ui.cardAppName = oneLine(item.appName)
    ui.cardInitial = initialOf(ui.cardAppName)
    ui.cardColor = avatarColor(item.appId)
    ui.cardAge = this.ageOf(item, localNow(), nowMs)
    ui.cardTitle = truncate(oneLine(item.title).length > 0 ? oneLine(item.title) : ui.cardAppName, 80)
    ui.cardSubtitle = truncate(oneLine(item.subtitle), 80)
    ui.cardMessage = truncate(drawable(item.message), 260)
    ui.cardPositive = item.positiveLabel
    ui.cardNegative = item.negativeLabel
    ui.cardRemoved = item.removedOnPhone
    const unread = relay.unreadCount()
    ui.cardPosition = item.removedOnPhone ? 'Cleared on phone' : unread > 1 ? unread + ' unread' : ''
  }

  fillHistory(nowMs: number) {
    const local = localNow()
    const rows: HistoryRow[] = []
    // Newest first by when it happened on the phone, not by arrival: a
    // reconnect replays old notifications after newer ones.
    const order: number[] = []
    for (let i = relay.history.length - 1; i >= 0; i--) order.push(i)
    order.sort((a, b) => postedAt(relay.history[b]) - postedAt(relay.history[a]))
    for (let k = 0; k < order.length; k++) {
      const item = relay.history[order[k]]
      const appName = oneLine(item.appName)
      // A title that was only emoji is empty once cleaned: show the app.
      const cleanTitle = oneLine(item.title)
      const title = cleanTitle.length > 0 ? cleanTitle : appName
      rows.push({
        id: item.id,
        appName,
        initial: initialOf(appName),
        color: avatarColor(item.appId),
        title: truncate(title, 40),
        preview: truncate(oneLine(item.message.length > 0 ? item.message : item.subtitle), 90),
        age: this.ageOf(item, local, nowMs),
        unread: !item.read && !item.removedOnPhone,
        removed: item.removedOnPhone
      })
    }
    ui.rows = rows
    ui.rowCount = rows.length
    ui.historyEmpty = rows.length == 0
    // The rows' content changed: every slot re-reads its row.
    this.slotsStale = true
    this.layoutList()
  }

  listElement(): VirtualListElement | null {
    return document.getElementById('history-list') as VirtualListElement | null
  }

  // Points each recycled row at the notification under it at the current
  // scroll offset.
  layoutList() {
    const list = this.listElement()
    // Row height, scroll offset and the slots' `top` are all the list's own
    // units (device pixels), so a slot sits at index * rowHeight.
    const measured = list ? list.rowHeight : 0
    const rowH = measured > 0 ? measured : Math.round(LIST_ROW_FALLBACK * Display.getDevicePixelRatio())
    const scrollTop = list ? list.scrollTop : 0
    let start = Math.floor(scrollTop / rowH) - LIST_OVERSCAN
    if (start < 0) start = 0
    if (ui.slots.length != LIST_SLOTS) {
      const fresh: HistorySlot[] = []
      for (let k = 0; k < LIST_SLOTS; k++) fresh.push(this.slotFor(k, -1, 0))
      ui.slots = fresh
      this.slotRows = []
      for (let k = 0; k < LIST_SLOTS; k++) this.slotRows.push(-1)
    }
    if (rowH != this.slotRowH) {
      this.slotRowH = rowH
      this.slotsStale = true
    }
    for (let k = 0; k < LIST_SLOTS; k++) {
      // Slot k always holds a row index congruent to k, so a scroll by one row
      // re-fills one slot instead of all of them.
      const idx = start + ((((k - start) % LIST_SLOTS) + LIST_SLOTS) % LIST_SLOTS)
      if (this.slotRows[k] == idx && !this.slotsStale) continue
      this.slotRows[k] = idx
      this.fillSlot(ui.slots[k], this.slotFor(k, idx, rowH))
    }
    this.slotsStale = false
  }

  // Writes a re-filled slot's fields into the live slot object. Replacing the
  // array (or the object) instead made the renderer tear down and rebuild every
  // slot's nodes, which knocked each re-fill frame of a fling off the native
  // scroll fast path onto a full relayout (~30 ms a frame).
  fillSlot(slot: HistorySlot, next: HistorySlot) {
    if (slot.id != next.id) slot.id = next.id
    if (slot.appName != next.appName) slot.appName = next.appName
    if (slot.initial != next.initial) slot.initial = next.initial
    if (slot.color != next.color) slot.color = next.color
    if (slot.title != next.title) slot.title = next.title
    if (slot.preview != next.preview) slot.preview = next.preview
    if (slot.age != next.age) slot.age = next.age
    if (slot.unread != next.unread) slot.unread = next.unread
    if (slot.removed != next.removed) slot.removed = next.removed
    if (slot.top != next.top) slot.top = next.top
    if (slot.shown != next.shown) slot.shown = next.shown
  }

  slotFor(slot: number, idx: number, rowH: number): HistorySlot {
    const top = Math.max(0, idx) * rowH
    if (idx < 0 || idx >= ui.rows.length) {
      return { slot, id: 0, appName: '', initial: '', color: '#000000', title: '', preview: '', age: '', unread: false, removed: false, top, shown: false }
    }
    const row = ui.rows[idx]
    return {
      slot,
      id: row.id,
      appName: row.appName,
      initial: row.initial,
      color: row.color,
      title: row.title,
      preview: row.preview,
      age: row.age,
      unread: row.unread,
      removed: row.removed,
      top,
      shown: true
    }
  }

  // The list's scroll event (finger drag and momentum alike) re-fills the
  // slots. No per-frame loop: a pending requestAnimationFrame kept every frame
  // of a finger-down drag on the slow path (~13 ms of refresh per frame).
  trackList() {
    this.layoutList()
  }

  phoneText(state: string): string {
    if (state == 'unsupported') return 'Demo mode'
    if (state == 'off') return 'Bluetooth off'
    if (state == 'advertising') return 'Waiting for phone'
    if (state == 'pairing') return 'Pairing'
    if (state == 'connected') return 'Connecting'
    if (state == 'ready') return 'Connected'
    return state
  }

  fillStatus(nowMs: number) {
    const status = statusRecord()
    const state = status.phone.state
    ui.phoneLine = this.phoneText(state)
    let detail = ''
    if (state == 'unsupported') detail = 'Sample notifications'
    else if (status.phone.platform == 'ios') detail = 'iPhone'
    else if (status.phone.platform == 'android') detail = 'Android'
    if (status.phone.peerName.length > 0) detail += (detail.length > 0 ? ' · ' : '') + status.phone.peerName
    if (state == 'advertising' && detail.length == 0) detail = 'Pair from your phone\'s Bluetooth settings'
    ui.phoneDetail = detail
    ui.batteryText = status.battery + '%' + (status.charging ? ' · charging' : '')
    ui.pinText = relay.pin.substring(0, 3) + ' ' + relay.pin.substring(3)
    const q = relay.settings.quietHours
    ui.quietActive = inQuietHours(relay.settings, localNow())
    ui.quietText = !q.enabled ? 'Off' : (ui.quietActive ? 'On now · until ' : q.start + '–') + q.end

    const address = deviceAddress()
    let url = ''
    if (net.state == NET_SETUP) {
      ui.wifiLine = 'Setup: join ' + net.apSsid
      url = 'http://' + SETUP_ADDRESS
    } else if (net.state == NET_ONLINE) {
      ui.wifiLine = 'Online · ' + status.wifi.ssid
      url = address.length > 0 ? 'http://' + address : ''
    } else if (net.state == NET_CONNECTING) {
      ui.wifiLine = 'Joining ' + relay.wifiSsid
    } else if (net.state == NET_FAILED) {
      ui.wifiLine = net.lastError.length > 0 ? net.lastError : 'Wi-Fi failed'
    } else {
      ui.wifiLine = 'Off'
    }
    ui.urlText = url
    ui.mdnsText = MDNS_AVAILABLE && net.state == NET_ONLINE ? 'http://relay.local' : ''
    this.fillStatusClock(nowMs)
    this.setQr(url)
  }

  fillStatusClock(nowMs: number) {
    if (net.state == NET_SETUP) {
      ui.wifiButton = 'Setup mode'
      ui.wifiDetail = net.apUp ? 'Open ' + 'http://' + SETUP_ADDRESS : 'Access point unavailable'
    } else if (net.state == NET_OFF || net.state == NET_FAILED) {
      ui.wifiButton = 'Turn Wi-Fi on'
      ui.wifiDetail = relay.wifiSsid.length > 0 ? relay.wifiSsid : 'No network set up'
    } else if (relay.settings.wifiMode == WIFI_ON_DEMAND) {
      const left = wifiSecondsLeft(nowMs)
      ui.wifiButton = 'Turn Wi-Fi off'
      ui.wifiDetail = left > 0 ? 'Off in ' + Math.ceil(left / 60) + ' min' : ''
    } else {
      ui.wifiButton = 'Always on'
      ui.wifiDetail = ''
    }
  }

  setQr(text: string) {
    if (text == this.qrText) return
    this.qrText = text
    if (text.length == 0) {
      ui.qrVisible = false
      ui.qrRuns = []
      ui.qrSize = 0
      return
    }
    const matrix = encodeQr(utf8Encode(text))
    ui.qrSize = matrix.size
    ui.qrRuns = qrRuns(matrix)
    ui.qrVisible = true
  }

  fillSetup() {
    if (ui.setupSsid != net.apSsid || ui.setupQrSize == 0) {
      // Scanning this joins the open setup network on iOS and Android.
      const matrix = encodeQr(utf8Encode('WIFI:T:nopass;S:' + net.apSsid + ';;'))
      ui.setupQrRuns = qrRuns(matrix)
      ui.setupQrSize = matrix.size
    }
    ui.setupSsid = net.apSsid
    ui.setupAddress = 'http://' + SETUP_ADDRESS
    ui.setupError = net.lastError
  }
}

export const relayApp = new RelayController()
