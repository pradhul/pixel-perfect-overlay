# Pixel Perfect Overlay

Chrome extension for pixel-perfect UI comparison. Upload a reference screenshot, overlay it on the live page, and align it with drag-and-resize handles while tuning opacity.

Built for Windows VDI Chrome environments and Chrome DevTools mobile device emulation.

![Pixel Perfect Overlay in use with mobile device emulation](docs/screenshot.png)

## Features

- Upload a reference image (PNG, JPEG, WebP, GIF) via file picker or drag-and-drop
- Toggle overlay on/off from the popup; image persists until cleared or replaced
- Opacity slider (0–100%) with live updates
- Drag the overlay on the page to position it
- Resize width and height independently with on-page handles (right, bottom, corner)
- Works in Chrome DevTools mobile/device inspect mode
- Shadow DOM overlay isolated from page styles; GPU-friendly transforms for VDI

## Install (unpacked)

1. Open Chrome and go to `chrome://extensions`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked**
4. Select this folder
5. Pin the extension from the toolbar puzzle icon

## Usage

1. Open the page you want to compare
2. Click the extension icon
3. Upload your reference screenshot
4. Click **Show overlay**
5. Drag the overlay and use the blue handles to resize
6. Reopen the popup to adjust opacity while comparing
7. Click **Hide overlay** to hide without losing the image
8. Use **Clear image** to remove the reference entirely

## Tips

- Capture reference screenshots at the same browser zoom and viewport size you are testing
- Prefer PNG at 100% zoom for accurate comparison
- After toggling DevTools device mode, click **Show overlay** again or refresh if alignment looks off
- Restricted pages (`chrome://`, extension pages) cannot be overlaid

## Project structure

```
pixel-perfect-overlay/
├── manifest.json
├── docs/
│   └── screenshot.png
├── popup/
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
├── content/
│   ├── overlay.js
│   └── overlay.css
└── icons/
```

## Chrome Web Store package

Upload a ZIP of the unpacked extension (not the `.crx` file). Build it from the extension root:

```bash
./package-store.sh
```

This creates `../pixel-perfect-overlay-chrome-store.zip` with only runtime files:

- `manifest.json` (at ZIP root)
- `popup/`, `content/`, `icons/`

Excluded automatically: `*.pem`, `*.crx`, `.git/`, `docs/`, `README.md`

**Never upload your `.pem` private key** to the Chrome Web Store or commit it to git.

### Store checklist

1. [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole)
2. Upload `pixel-perfect-overlay-chrome-store.zip`
3. Add listing assets (128×128 icon, screenshots, description)
4. Declare permissions: `activeTab`, `scripting`, `storage`
5. Privacy: no remote data collection; images stay in session storage locally

## License

MIT
