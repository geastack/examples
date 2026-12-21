import { ITEM_COUNT } from '../constants'
import { scrollProbe } from '../stores/VirtualScrollStore'

const items: number[] = []
for (let index = 0; index < ITEM_COUNT; index++) items.push(index)

function ProbeRow(props: { index: number }) {
  return (
    <div class="probe-row-content">
      <span class="probe-row-index">{'#' + (props.index + 1)}</span>
      <span class="probe-row-pixels">{props.index * scrollProbe.rowHeight + ' px'}</span>
    </div>
  )
}

export function VirtualListView() {
  return (
    <virtual-list
      id="native-virtual-list"
      class="probe-list"
      slotCount={6}
      momentum
      onTouchStart={() => scrollProbe.track()}
      onTouchMove={() => scrollProbe.track()}
      onTouchEnd={() => scrollProbe.track()}
      onScroll={() => scrollProbe.track()}
    >
      {items.map(item => (
        <ProbeRow index={item} />
      ))}
    </virtual-list>
  )
}

function MixedRow(props: { index: number }) {
  return (
    <div
      class={
        props.index % 3 === 0
          ? 'mixed-row mixed-short'
          : props.index % 3 === 1
            ? 'mixed-row mixed-tall'
            : 'mixed-row mixed-medium'
      }
    >
      <span class="mixed-number">{'#' + (props.index + 1)}</span>
      <span class="mixed-caption">
        {props.index % 3 === 0 ? 'Compact' : props.index % 3 === 1 ? 'Expanded' : 'Standard'}
      </span>
    </div>
  )
}

export function MixedList() {
  return (
    <virtual-list class="mixed-list" slotCount={6} momentum>
      {items.map(item => (
        <MixedRow index={item} />
      ))}
    </virtual-list>
  )
}
