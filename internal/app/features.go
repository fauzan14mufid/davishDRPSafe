package app

import (
	"davish/internal/conn"
	"davish/internal/platform"
)

// SessionFeatures holds opt-in security-sensitive features that always start
// disabled on every app launch and are never persisted across restarts.
type SessionFeatures struct {
	Sync                    bool `json:"sync"`
	WindowsRdpCredManager   bool `json:"windowsRdpCredManager"`
	WindowsRemotePowerShell bool `json:"windowsRemotePowerShell"`
	WindowsSshAgentProxy    bool `json:"windowsSshAgentProxy"`
	Assistant               bool `json:"assistant"`
}

// SessionFeatures returns the current session's opt-in feature flags.
// All fields start false on every launch.
func (a *App) SessionFeatures() SessionFeatures {
	a.featuresMu.RLock()
	defer a.featuresMu.RUnlock()
	return a.features
}

// SetSessionFeatures updates the current session's opt-in feature flags.
// Changes apply only to this running session and reset to false on restart.
func (a *App) SetSessionFeatures(next SessionFeatures) SessionFeatures {
	a.featuresMu.Lock()
	prev := a.features
	a.features = next
	a.featuresMu.Unlock()

	platform.SetWindowsPowerShellEnabled(next.WindowsRemotePowerShell)
	conn.SetAgentProxyEnabled(next.WindowsSshAgentProxy)

	if prev.Sync && !next.Sync && a.syncer != nil {
		a.syncer.Stop()
	}
	if prev.Assistant && !next.Assistant && a.assistant != nil {
		a.assistant.StopAll()
	}
	return next
}

func (a *App) syncEnabled() bool {
	a.featuresMu.RLock()
	defer a.featuresMu.RUnlock()
	return a.features.Sync
}

func (a *App) rdpCredEnabled() bool {
	a.featuresMu.RLock()
	defer a.featuresMu.RUnlock()
	return a.features.WindowsRdpCredManager
}

func (a *App) assistantEnabled() bool {
	a.featuresMu.RLock()
	defer a.featuresMu.RUnlock()
	return a.features.Assistant
}
