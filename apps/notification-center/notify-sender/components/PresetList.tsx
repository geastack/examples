import { sender, PRESETS } from '../stores/SenderStore'

export function PresetList() {
  return (
    <div class="card">
      <span class="card-title">Presets</span>
      <div class="preset-list">
        {PRESETS.map(preset => (
          <div class="preset" onClick={() => sender.sendPreset(preset.id)}>
            <div class={'preset-glyph ' + preset.tone}>
              <span class="preset-glyph-text">{preset.glyph}</span>
            </div>
            <div class="preset-text">
              <span class="preset-name">{preset.name}</span>
              <span class="preset-title">{preset.title}</span>
              <span class="preset-body">{preset.body}</span>
            </div>
            <span class="preset-send">Send</span>
          </div>
        ))}
      </div>
    </div>
  )
}
