// The Relay mark: a phone-side dot, a device-side dot, and the hop between.
export default function Brand({ name }: { name: string }) {
  return (
    <div class="brand">
      <svg class="brand-mark" width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
        <circle cx="7" cy="23" r="4" fill="currentColor" />
        <circle cx="25" cy="9" r="4" class="brand-tip" />
        <path d="M7 15a10 10 0 0 1 10-10M7 9a4 4 0 0 1 4-4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
        <path d="M25 17a10 10 0 0 1-10 10M25 23a4 4 0 0 1-4 4" fill="none" class="brand-arc" stroke-width="2.4" stroke-linecap="round" />
      </svg>
      <div class="brand-text">
        <span class="brand-word">relay</span>
        <span class="brand-device">{name.trim().toLowerCase() === 'relay' ? '' : name}</span>
      </div>
    </div>
  )
}
