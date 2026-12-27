This Mac test build is unsigned. No Apple account was used.
Amit signs with his Apple developer account: Developer ID Application, then notarize.
In electron-builder 26 set mac.identity to that name, hardenedRuntime true, keep entitlements.
Until then Gatekeeper blocks a download. Open once in System Settings, Privacy and Security.
Auto-update stays off while unsigned. The shell says a new version is here.
macOS hides notifications until the app is code-signed.
This agent does not publish a release.
