import { Component } from '@geajs/core'
import { album, type Photo } from '../stores/AlbumStore'
import './PhotoRow.css'

export default class PhotoRow extends Component {
  declare props: { photo: Photo }

  template({ photo }: this['props']) {
    return (
      <div class="row">
        <button
          class="thumb"
          aria-label="Preview photo"
          disabled={album.busy}
          click={() => album.showPreview(photo.url)}
        >
          <img style={{ borderRadius: album.radius }} alt="" src={photo.url} />
        </button>
        <div class="info">
          <div class="index">Slot 0{photo.slot + 1}</div>
          <div class="name">{photo.name}</div>
          <div class="time">
            <select
              aria-label={'Duration for photo ' + (photo.slot + 1)}
              disabled={album.busy}
              change={(event: Event) =>
                album.duration(photo.slot, Number((event.target as HTMLSelectElement).value))
              }
            >
              {photo.options.map((option) => (
                <option key={option.minutes} value={option.minutes} selected={option.selected}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <button
          class={{ remove: true, confirm: photo.confirm }}
          aria-label="Remove photo"
          disabled={album.busy}
          click={() => album.remove(photo.slot)}
        >
          {photo.removeLabel}
        </button>
      </div>
    )
  }
}
