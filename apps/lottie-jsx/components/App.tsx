import { Lottie, ReactiveComponent, type LottieHandle } from '@geastack/core'
import loader from '../animations/loader.json'
import heart from '../animations/heart.json'
import check from '../animations/check.json'
import './App.css'

// Three Lottie animations on the AMOLED watch, written with lottie-react's API.
// The compiler turns each JSON file into a draw program at build time; the
// device only replays it, redrawing just the rectangle that changed.
export class App extends ReactiveComponent {
  heart: LottieHandle | null = null
  check: LottieHandle | null = null
  liked = false
  likes = 41
  status = 'Tap to save'

  toggleLike() {
    this.liked = !this.liked
    this.likes = this.likes + (this.liked ? 1 : -1)

    if (this.liked) this.heart?.playSegments([12, 48])
    else this.heart?.playSegments([0, 12])
  }

  save() {
    this.status = 'Saving…'
    this.check?.playSegments([0, 45])
  }

  template() {
    return (
      <div class="screen">
        <span class="title">Lottie</span>

        <div class="row">
          <Lottie class="anim" src={loader} autoplay loop />
          <div class="text">
            <span class="label">Syncing</span>
            <span class="hint">autoplay loop</span>
          </div>
        </div>

        <div class="row" onClick={() => this.toggleLike()}>
          <Lottie class="anim" src={heart} lottieRef={this.heart} />
          <div class="text">
            <span class="label">{this.likes} likes</span>
            <span class="hint">{this.liked ? 'Liked' : 'Tap to like'}</span>
          </div>
        </div>

        <div class="row" onClick={() => this.save()}>
          <Lottie class="anim" src={check} lottieRef={this.check} subscriptions={{ complete: () => (this.status = 'Saved') }} />
          <div class="text">
            <span class="label">Save</span>
            <span class="hint">{this.status}</span>
          </div>
        </div>
      </div>
    )
  }
}
