package main

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestWebView2VersionAtLeast(t *testing.T) {
	cases := []struct {
		version string
		want    bool
	}{
		{"", false},
		{"0.0.0.0", false},
		{"85.0.564.0", false},
		{"86.0.616.0", true},
		{"86.0.615.99", false},
		{"159.0.4402.55", true},
		{"159.0.4402.55 beta", true},
		{"not-a-version", false},
	}
	for _, tc := range cases {
		if got := webView2VersionAtLeast(tc.version); got != tc.want {
			t.Errorf("webView2VersionAtLeast(%q) = %v, want %v", tc.version, got, tc.want)
		}
	}
}

func TestWebView2FilesPresent(t *testing.T) {
	arch := map[string]string{"amd64": "x64", "arm64": "arm64", "386": "x86"}[runtime.GOARCH]
	if arch == "" {
		t.Skip("unsupported architecture")
	}
	dir := t.TempDir()
	if webView2FilesPresent(dir) {
		t.Fatal("expected missing runtime files to be reported as absent")
	}
	loader := filepath.Join(dir, "EBWebView", arch, "EmbeddedBrowserWebView.dll")
	if err := os.MkdirAll(filepath.Dir(loader), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(loader, []byte("stub"), 0o644); err != nil {
		t.Fatal(err)
	}
	if !webView2FilesPresent(dir) {
		t.Fatal("expected runtime files to be detected")
	}
}
