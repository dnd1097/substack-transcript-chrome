/**
 * Content script — injected on *.substack.com/p/* pages at document_idle.
 *
 * Substack serialises all video metadata into window._preloads (a JSON string
 * assigned inline in a <script> tag).  That blob contains:
 *   - The signed CDN VTT URL  (substackcdn.com/video_upload/.../en.vtt?Expires=…)
 *   - speaker_map              {"SPEAKER_00":"Philip Freeman","SPEAKER_01":"Anya Leonard"}
 *   - The post title
 *
 * We read those three things and return them to the service worker on request.
 */

function extractPageData() {
  let raw = null;

  // Primary: window._preloads is the full serialised JSON string
  if (typeof window._preloads === "string") {
    raw = window._preloads;
  } else if (typeof window._preloads === "object" && window._preloads !== null) {
    raw = JSON.stringify(window._preloads);
  }

  // Fallback: scan inline <script> tags for the blob
  if (!raw) {
    for (const script of document.querySelectorAll("script:not([src])")) {
      const t = script.textContent;
      if (t.includes("speaker_map") && t.includes(".vtt")) { raw = t; break; }
    }
  }

  if (!raw) return null;

  // ── VTT URL ──────────────────────────────────────────────────────────────
  const vttMatch = raw.match(
    /https:\/\/substackcdn\.com\/video_upload\/post\/\d+\/[^"\\]+\.vtt(?:\?[^"\\]*)?/
  );
  if (!vttMatch) return null;
  const vttUrl = vttMatch[0];

  // ── Speaker map ───────────────────────────────────────────────────────────
  // Quotes appear as \" inside the JS string literal
  let speakerMap = {};
  const mapMatch = raw.match(/(?:\\"|")speaker_map(?:\\"|")\s*:\s*(\{[^}]+\})/);
  if (mapMatch) {
    try {
      speakerMap = JSON.parse(mapMatch[1].replace(/\\"/g, '"'));
    } catch (_) {}
  }

  // ── Post title ────────────────────────────────────────────────────────────
  const titleEl = document.querySelector("title");
  const title = titleEl
    ? titleEl.textContent.replace(/\s*\|.*$/, "").trim()
    : "substack_transcript";

  return { vttUrl, speakerMap, title };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.action === "extractTranscript") {
    sendResponse(extractPageData());
  }
  // Return true not needed — sendResponse called synchronously
});
