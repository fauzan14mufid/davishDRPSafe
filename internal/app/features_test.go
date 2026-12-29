package app

import (
	"testing"

	"davish/internal/conn"
	"davish/internal/platform"
)

func TestSessionFeaturesDefaultOffAndToggle(t *testing.T) {
	a := &App{}
	got := a.SessionFeatures()
	if got != (SessionFeatures{}) {
		t.Fatalf("default SessionFeatures = %+v, want all false", got)
	}
	t.Cleanup(func() {
		a.SetSessionFeatures(SessionFeatures{})
	})

	want := SessionFeatures{
		Sync:                    true,
		WindowsRdpCredManager:   true,
		WindowsRemotePowerShell: true,
		WindowsSSHAgentProxy:    true,
		Assistant:               true,
	}
	if after := a.SetSessionFeatures(want); after != want {
		t.Fatalf("SetSessionFeatures = %+v, want %+v", after, want)
	}
	if !platform.WindowsPowerShellEnabled() {
		t.Fatal("WindowsPowerShellEnabled should be true after enabling")
	}
	if !a.syncEnabled() || !a.rdpCredEnabled() || !a.assistantEnabled() {
		t.Fatal("feature getters should reflect enabled state")
	}

	a.SetSessionFeatures(SessionFeatures{})
	if platform.WindowsPowerShellEnabled() || conn.AgentProxyEnabled() {
		t.Fatal("package-level toggles should reset to false")
	}
}
