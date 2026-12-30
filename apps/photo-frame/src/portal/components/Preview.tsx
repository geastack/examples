import { Component } from '@geajs/core'
import { album } from '../stores/AlbumStore'
import './Preview.css'

export default class Preview extends Component {
  onAfterRenderAsync() {
    const dialog = this.el as HTMLDialogElement
    dialog.onclose = () => album.closePreview()
    dialog.showModal()
  }

  template() {
    return (
      <dialog id="preview">
        <img style={{ borderRadius: album.radius }} alt="Photo preview" src={album.preview} />
        <button click={() => album.closePreview()}>Close preview</button>
      </dialog>
    )
  }
}
