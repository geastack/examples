import { createElement, useState } from 'react'
import { createRoot } from 'react-dom/client'

function Counter() {
  const [count, setCount] = useState(0)
  return createElement(
    'button',
    { onClick: () => setCount((previous) => previous + 1) },
    `Count: ${count}`
  )
}

const appRoot = document.getElementById('app')
if (appRoot === null) throw new Error('Missing native app root')
const container = document.createElement('div')
appRoot.appendChild(container)
createRoot(container).render(createElement(Counter))
