import { Component } from '@geajs/core'
import { album } from '../stores/AlbumStore'
import './Picker.css'

export default class Picker extends Component {
  over = false

  choose(event: Event) {
    const input = event.target as HTMLInputElement
    const files = Array.from(input.files ?? [])
    input.value = ''
    album.addFiles(files)
  }

  dragOver(event: DragEvent) {
    event.preventDefault()
    this.over = !album.disabled
  }

  dropFiles(event: DragEvent) {
    event.preventDefault()
    this.over = false
    if (!album.disabled) album.addFiles(Array.from(event.dataTransfer?.files ?? []))
  }

  template() {
    return (
      <div hidden={album.full}>
        <label
          id="pick"
          class={{ over: this.over }}
          dragover={this.dragOver}
          dragleave={() => (this.over = false)}
          drop={this.dropFiles}
        >
          <span>+</span>Add photos
          <input
            id="files"
            type="file"
            accept="image/*"
            multiple
            disabled={album.disabled}
            change={this.choose}
          />
        </label>
        <p id="help">Drop photos here or choose them from your library.</p>
      </div>
    )
  }
}
