import { Component } from '@geajs/core'
import { album } from '../stores/AlbumStore'
import PhotoRow from './PhotoRow'
import Picker from './Picker'
import Preview from './Preview'
import './Album.css'

export default class Album extends Component {
  template() {
    return (
      <div>
        <header>
          <div class="brand">
            <i class="mark" />
            Frame
          </div>
          <span id="device" class={{ online: album.online }}>
            {album.device}
          </span>
        </header>
        <main>
          <div class="heading">
            <h1>Your slideshow</h1>
            <span class="count" id="count">
              {album.count} / 5
            </span>
          </div>
          <p>Choose up to five photos. Set how long each stays on your display.</p>
          <Picker />
          <div id="list">
            {album.photos.map((photo) => (
              <PhotoRow key={photo.slot} photo={photo} />
            ))}
          </div>
          <div class="actions">
            <button id="play" disabled={album.playDisabled} click={() => album.play()}>
              Save &amp; play
            </button>
            <button id="code" disabled={album.disabled} click={() => album.showCode()}>
              Show QR
            </button>
          </div>
          <p id="notice" role="status" aria-live="polite">
            {album.notice}
          </p>
          <footer>
            <b>On the frame</b> · Use Show QR to return to setup. Once saved, photos play without
            your phone.
            {album.refreshNotice}
          </footer>
        </main>
        {album.preview && <Preview />}
      </div>
    )
  }
}
