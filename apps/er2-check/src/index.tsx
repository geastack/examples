import { mount } from '@geastack/core'
import { Check } from './components/Check'
import { startDiagnostics } from './services/diagnostics'

mount(Check)
startDiagnostics()
