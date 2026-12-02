import { Component } from '@geastack/core'
import './App.css'

const SAMPLE = 'The quick brown fox jumps 0123456789'
const SHAPES = 'agesrw@&%$ {}[]() ijl1|I0Oo'

export class App extends Component {
  template() {
    return (
      <div class="specimen">
        <span class="label">Oswald 28px, kerned</span>
        <span class="kerned">AVATAR Type Wave LT</span>
        <span class="label">default font (no family), 16px</span>
        <span class="default-16">{SAMPLE}</span>
        <span class="default-16">{SHAPES}</span>

        <span class="label">Ioskeley Mono NL SemiCondensed, 12px</span>
        <span class="io io-12">{SAMPLE}</span>
        <span class="io io-12">{SHAPES}</span>

        <span class="label">14px</span>
        <span class="io io-14">{SAMPLE}</span>
        <span class="io io-14">{SHAPES}</span>

        <span class="label">16px</span>
        <span class="io io-16">{SAMPLE}</span>
        <span class="io io-16">{SHAPES}</span>

        <span class="label">20px</span>
        <span class="io io-20">{SAMPLE}</span>
        <span class="io io-20">{SHAPES}</span>

        <span class="label">24px</span>
        <span class="io io-24">agesrw@&amp; 0Oo</span>

        <span class="label">32px</span>
        <span class="io io-32">ages@&amp;0</span>
      </div>
    )
  }
}
