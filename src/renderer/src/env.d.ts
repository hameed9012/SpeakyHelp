/// <reference types="vite/client" />
import type { SnipApi, SpeakyApi } from '../../shared/types'

declare global {
  interface Window {
    speaky: SpeakyApi
    snip: SnipApi
  }
}
