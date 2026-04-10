# Substack Transcript — Chrome Extension

A Chrome extension that extracts transcripts and generates AI-powered summaries from Substack video posts with one click.

![Chrome](https://img.shields.io/badge/Chrome-MV3-orange) ![License](https://img.shields.io/badge/license-MIT-blue)

---

## Features

| Option | Output | Requires API Key |
|--------|--------|-----------------|
| 📄 **Transcript** | Full timestamped text with speaker labels | No |
| 📋 **Concise Summary** | Key points per topic (getrecall.ai style) | Yes |
| 📝 **Detailed Summary** | Deep breakdown per topic (getrecall.ai style) | Yes |
| 🗞️ **Magazine Q&A** | Polished interview formatted for publication | Yes |
| 📰 **Long Read** | Full-depth feature article (~1 page per 10 min of dialogue) | Yes |

All files are saved directly to your `~/Downloads` folder.

---

## Installation (Developer Mode — no Chrome Web Store needed)

1. [Download or clone this repo](https://github.com/dnd1097/substack-transcript-chrome)
2. Open **`chrome://extensions`** in Chrome
3. Toggle **Developer mode** on (top-right corner)
4. Click **Load unpacked**
5. Select the folder containing `manifest.json` (this folder)

The orange **S** icon will appear in your toolbar.

---

## Setup

1. Click the **S** icon → **⚙️ Settings**
2. Enter at least one API key:
   - **Anthropic** — get yours at [console.anthropic.com](https://console.anthropic.com/settings/keys)
   - **Google Gemini** — get yours at [aistudio.google.com](https://aistudio.google.com/app/apikey)
3. Choose your preferred model and provider
4. Click **Save Settings**

> API keys are stored locally in `chrome.storage.local` — they never leave your browser except for direct calls to the respective AI API.

---

## Usage

1. Navigate to any Substack video post that has a transcript
2. Click the **S** icon in the toolbar
3. Choose your desired output format
4. The file downloads automatically to `~/Downloads`

> **Note:** Concise Summary, Detailed Summary, Magazine Q&A, and Long Read are greyed out until at least one API key is configured.

---

## How It Works

Substack embeds a signed `.vtt` (WebVTT) transcript URL and a `speaker_map` (mapping `SPEAKER_00` → real name) directly in each video post's page HTML. The extension:

1. Reads those values from the page via a content script
2. Downloads the VTT file using the signed URL (no auth needed — credentials are embedded in the URL)
3. Parses cue entries and resolves speaker codes to real names
4. For AI outputs, sends the plain-text transcript to Claude or Gemini with a structured prompt
5. Saves the formatted result to Downloads

---

## Supported Models

**Claude (Anthropic)**
- `claude-haiku-4-5` — fast and cheap
- `claude-sonnet-4-5` — best quality (default)

**Gemini (Google)**
- `gemini-2.0-flash` — fast and cheap (default)
- `gemini-1.5-pro` — best quality

---

## Project Structure

```
chrome-extension/
├── manifest.json          # MV3 manifest
├── service-worker.js      # Background: VTT parsing, LLM calls, downloads
├── content.js             # Reads page data (VTT URL + speaker map)
├── icons/
│   ├── generate_icons.py  # Regenerates PNGs from scratch (no dependencies)
│   ├── icon-16.png
│   ├── icon-32.png
│   ├── icon-48.png
│   └── icon-128.png
├── popup/
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
├── options/
│   ├── options.html
│   ├── options.css
│   └── options.js
└── build.sh               # Packages into .zip for distribution
```

---

## Rebuilding Icons or Packaging

```bash
# Regenerate PNG icons (no external dependencies)
python3 icons/generate_icons.py

# Package into a distributable .zip
bash build.sh
```

---

## Limitations

- Only works on Substack posts that have a video transcript (the transcript panel must be available on the post)
- The signed VTT URL embedded in the page expires after some time — reload the page if extraction fails
- Very long transcripts (>80,000 characters) are truncated before being sent to the LLM

---

## License

MIT
