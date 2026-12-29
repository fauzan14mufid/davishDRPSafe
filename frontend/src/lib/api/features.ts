// Typed wrappers for session-only opt-in security features (internal/app/features.go).
// All flags always initialize to false on every app startup and are never persisted.
import * as App from '../../../wailsjs/go/app/App'

export interface SessionFeatures {
  sync: boolean
  windowsRdpCredManager: boolean
  windowsRemotePowerShell: boolean
  windowsSshAgentProxy: boolean
  assistant: boolean
}

export const defaultSessionFeatures = (): SessionFeatures => ({
  sync: false,
  windowsRdpCredManager: false,
  windowsRemotePowerShell: false,
  windowsSshAgentProxy: false,
  assistant: false,
})

export const getSessionFeatures = (): Promise<SessionFeatures> =>
  (App as unknown as { SessionFeatures: () => Promise<SessionFeatures> }).SessionFeatures()

export const setSessionFeatures = (next: SessionFeatures): Promise<SessionFeatures> =>
  (
    App as unknown as { SetSessionFeatures: (f: SessionFeatures) => Promise<SessionFeatures> }
  ).SetSessionFeatures(next)
