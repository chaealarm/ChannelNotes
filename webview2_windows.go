package main

import (
	_ "embed"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unsafe"

	"github.com/wailsapp/wails/v3/pkg/w32"
	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

//go:embed webview2/MicrosoftEdgeWebView2Setup.exe
var webView2Bootstrapper []byte

const (
	webView2ClientGUID      = "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
	webView2DownloadURL     = "https://developer.microsoft.com/microsoft-edge/webview2/#download-section"
	webView2MinMajor        = 86
	webView2MinMinor        = 0
	webView2MinPatch        = 616
	webView2MinBuild        = 0
	messageBoxTopmost       = 0x00040000
	messageBoxSetForeground = 0x00010000
)

// ensureWebView2 verifies that the WebView2 runtime Wails needs is available.
// If it is missing, it installs the embedded Evergreen bootstrapper silently.
// Only when that fails does it show a warning and open the download page.
func ensureWebView2() bool {
	if webView2RuntimeInstalled() {
		return true
	}
	if installWebView2WithSplash() && waitForWebView2(15*time.Second) {
		return true
	}
	w32.MessageBox(0,
		"Microsoft Edge WebView2 런타임이 설치되어 있지 않습니다.\n\n"+
			"Channel Notes를 실행하려면 Microsoft Edge WebView2 런타임이 필요합니다.\n"+
			"확인을 누르면 런타임 다운로드 페이지가 열립니다.\n"+
			"런타임을 설치한 뒤 Channel Notes를 다시 실행해 주세요.",
		"Channel Notes",
		w32.MB_OK|w32.MB_ICONWARNING|messageBoxTopmost|messageBoxSetForeground,
	)
	if err := w32.ShellExecute(0, "open", webView2DownloadURL, "", "", w32.SW_SHOWNORMAL); err != nil {
		// Nothing else can be shown once the runtime is missing; keep the exit quiet.
		return false
	}
	return false
}

const webView2SplashClass = "ChannelNotesWebView2Setup"

var webView2SplashProc = syscall.NewCallback(func(hwnd w32.HWND, msg uint32, wParam, lParam uintptr) uintptr {
	if msg == w32.WM_DESTROY {
		w32.PostQuitMessage(0)
		return 0
	}
	return w32.DefWindowProc(hwnd, msg, wParam, lParam)
})

func utf16Ptr(s string) *uint16 {
	p, _ := windows.UTF16PtrFromString(s)
	return p
}

// installWebView2WithSplash shows a small topmost "installing" window while the
// silent bootstrapper runs, then closes it automatically when installation ends.
func installWebView2WithSplash() bool {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()

	hwnd := createWebView2Splash()
	if hwnd == 0 {
		return installWebView2Runtime()
	}
	result := make(chan bool, 1)
	go func() {
		ok := installWebView2Runtime()
		result <- ok
		w32.PostMessage(hwnd, w32.WM_CLOSE, 0, 0)
	}()
	var msg w32.MSG
	for w32.GetMessage(&msg, 0, 0, 0) > 0 {
		w32.TranslateMessage(&msg)
		w32.DispatchMessage(&msg)
	}
	return <-result
}

func createWebView2Splash() w32.HWND {
	hinst := w32.GetModuleHandle("")
	className := utf16Ptr(webView2SplashClass)
	wc := w32.WNDCLASSEX{
		Size:       uint32(unsafe.Sizeof(w32.WNDCLASSEX{})),
		WndProc:    webView2SplashProc,
		Instance:   hinst,
		Cursor:     w32.LoadCursorWithResourceID(0, w32.IDC_ARROW),
		Background: w32.COLOR_WINDOW + 1,
		ClassName:  className,
	}
	w32.RegisterClassEx(&wc)

	const width, height = 460, 150
	x := (w32.GetSystemMetrics(0) - width) / 2
	y := (w32.GetSystemMetrics(1) - height) / 2
	hwnd := w32.CreateWindowEx(
		w32.WS_EX_TOPMOST,
		className,
		utf16Ptr("Channel Notes"),
		w32.WS_POPUP|w32.WS_CAPTION|w32.WS_VISIBLE,
		x, y, width, height,
		0, 0, hinst, nil,
	)
	if hwnd == 0 {
		return 0
	}
	text := w32.CreateWindowEx(
		0,
		utf16Ptr("STATIC"),
		utf16Ptr("Microsoft Edge WebView2 런타임을 설치하는 중입니다.\n잠시만 기다려 주세요."),
		w32.WS_CHILD|w32.WS_VISIBLE|w32.SS_CENTER,
		20, 30, width-40, 70,
		hwnd, 0, hinst, nil,
	)
	if text != 0 {
		w32.SendMessage(text, w32.WM_SETFONT, uintptr(w32.GetStockObject(w32.DEFAULT_GUI_FONT)), 1)
	}
	w32.ShowWindow(hwnd, w32.SW_SHOW)
	w32.UpdateWindow(hwnd)
	w32.SetForegroundWindow(hwnd)
	return hwnd
}

// installWebView2Runtime extracts the embedded Microsoft Evergreen bootstrapper
// and runs it silently. The bootstrapper performs per-user or per-machine
// installation depending on elevation.
func installWebView2Runtime() bool {
	if len(webView2Bootstrapper) == 0 {
		return false
	}
	dir, err := os.MkdirTemp("", "ChannelNotes-webview2-")
	if err != nil {
		return false
	}
	defer os.RemoveAll(dir)
	path := filepath.Join(dir, "MicrosoftEdgeWebView2Setup.exe")
	if err := os.WriteFile(path, webView2Bootstrapper, 0o700); err != nil {
		return false
	}
	cmd := exec.Command(path, "/silent", "/install")
	return cmd.Run() == nil
}

func waitForWebView2(timeout time.Duration) bool {
	deadline := time.Now().Add(timeout)
	for {
		if webView2RuntimeInstalled() {
			return true
		}
		if time.Now().After(deadline) {
			return false
		}
		time.Sleep(500 * time.Millisecond)
	}
}

func webView2RuntimeInstalled() bool {
	for _, root := range []registry.Key{registry.LOCAL_MACHINE, registry.CURRENT_USER} {
		for _, base := range []string{
			`SOFTWARE\Microsoft\EdgeUpdate\`,
			`SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\`,
		} {
			if webView2ClientStateInstalled(root, base+`ClientState\`+webView2ClientGUID) {
				return true
			}
			if webView2ClientInstalled(root, base+`Clients\`+webView2ClientGUID) {
				return true
			}
		}
	}
	for _, dir := range webView2DefaultDirs() {
		entries, err := os.ReadDir(dir)
		if err != nil {
			continue
		}
		for _, entry := range entries {
			if entry.IsDir() && webView2VersionAtLeast(entry.Name()) && webView2FilesPresent(filepath.Join(dir, entry.Name())) {
				return true
			}
		}
	}
	return false
}

func webView2ClientStateInstalled(root registry.Key, path string) bool {
	key, err := registry.OpenKey(root, path, registry.READ)
	if err != nil {
		return false
	}
	defer key.Close()
	dir, _, err := key.GetStringValue("EBWebView")
	if err != nil || dir == "" {
		return false
	}
	if !webView2VersionAtLeast(filepath.Base(dir)) {
		return false
	}
	return webView2FilesPresent(dir)
}

func webView2ClientInstalled(root registry.Key, path string) bool {
	key, err := registry.OpenKey(root, path, registry.READ)
	if err != nil {
		return false
	}
	defer key.Close()
	version, _, err := key.GetStringValue("pv")
	if err != nil || !webView2VersionAtLeast(version) {
		return false
	}
	if location, _, err := key.GetStringValue("location"); err == nil && location != "" {
		if webView2FilesPresent(filepath.Join(location, version)) {
			return true
		}
	}
	for _, dir := range webView2DefaultDirs() {
		if webView2FilesPresent(filepath.Join(dir, version)) {
			return true
		}
	}
	return false
}

func webView2DefaultDirs() []string {
	var dirs []string
	for _, env := range []string{"ProgramFiles(x86)", "ProgramFiles"} {
		if base := os.Getenv(env); base != "" {
			dirs = append(dirs, filepath.Join(base, "Microsoft", "EdgeWebView", "Application"))
		}
	}
	return dirs
}

// webView2FilesPresent mirrors the check Wails' loader performs: the runtime
// folder must contain the embedded loader DLL for the current architecture.
func webView2FilesPresent(dir string) bool {
	arch := map[string]string{"amd64": "x64", "arm64": "arm64", "386": "x86"}[runtime.GOARCH]
	if arch == "" {
		return false
	}
	_, err := os.Stat(filepath.Join(dir, "EBWebView", arch, "EmbeddedBrowserWebView.dll"))
	return err == nil
}

func webView2VersionAtLeast(version string) bool {
	if i := strings.IndexAny(version, " \t"); i >= 0 {
		version = version[:i]
	}
	parts := strings.Split(version, ".")
	if len(parts) < 3 {
		return false
	}
	nums := [4]int{}
	for i := 0; i < len(parts) && i < len(nums); i++ {
		n, err := strconv.Atoi(parts[i])
		if err != nil || n < 0 {
			return false
		}
		nums[i] = n
	}
	want := [4]int{webView2MinMajor, webView2MinMinor, webView2MinPatch, webView2MinBuild}
	for i := range nums {
		if nums[i] != want[i] {
			return nums[i] > want[i]
		}
	}
	return true
}
