import Album from './components/Album'
import { album } from './stores/AlbumStore'

new Album().render(document.getElementById('app')!)
album.load()
