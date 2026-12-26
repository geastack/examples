import { Component } from '@geastack/core'
import { speaker } from '../stores/SpeakerStore'
import './App.css'

export class App extends Component {
  template() {
    return (
      <div class="speaker" onRotary={event => speaker.turn(event.delta)}>
        <div class="now">
          <span class="state">{speaker.state}</span>
          <span class="title">{speaker.heading}</span>
          <span class="artist">{speaker.artist}</span>
        </div>
        <div class={{ keys: true, idle: !speaker.connected }}>
          <button class="key" onClick={() => speaker.previous()}>
            <svg viewBox="0 0 24 24"><path d="M6 5h3v14H6zM20 5v14L10 12z" /></svg>
          </button>
          <button class="key play" onClick={() => speaker.playOrPause()}>
            {speaker.playing ? (
              <svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z" /></svg>
            ) : (
              <svg viewBox="0 0 24 24"><path d="M8 5l12 7l-12 7z" /></svg>
            )}
          </button>
          <button class="key" onClick={() => speaker.next()}>
            <svg viewBox="0 0 24 24"><path d="M4 5l10 7l-10 7zM15 5h3v14h-3z" /></svg>
          </button>
        </div>
        <div class="volume">
          <div class="level" style={{ width: `${speaker.volume}%` }} />
        </div>
        <button class="power" onClick={() => speaker.switchPower()}>{speaker.running ? 'Turn off' : 'Turn on'}</button>
      </div>
    )
  }
}
