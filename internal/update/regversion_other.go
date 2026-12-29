package update

import "log/slog"

// setInstalledVersion is a no-op; Windows builds are updated via the signed installer or package manager.
func setInstalledVersion(string, string, *slog.Logger) {}
