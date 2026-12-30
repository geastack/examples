import { mount } from '@geastack/core'
import { Frame } from './components/Frame'
import { startServer } from './services/server'
import { frame } from './stores/FrameStore'

startServer()
frame.initialize()
mount(Frame)
