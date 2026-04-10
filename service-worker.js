/**
 * Service worker (Manifest V3 background)
 *
 * Handles three actions triggered from popup.js:
 *   "transcript" — parse VTT → save timestamped + speaker-labelled .txt
 *   "concise"    — parse VTT → call LLM → save getrecall.ai-style concise .md
 *   "detailed"   — parse VTT → call LLM → save getrecall.ai-style detailed .md
 *
 * Downloads are triggered via chrome.downloads.download() with a data: URL,
 * which is the standard MV3 approach (no DOM / URL.createObjectURL needed).
 *
 * Progress updates are pushed back to the popup via chrome.runtime.sendMessage
 * with { action: "progress", message: "…" }.  The popup ignores these safely
 * if it is already closed.
 */

// ─── VTT parsing ──────────────────────────────────────────────────────────────

function formatTimestamp(rawTs) {
  const ts    = rawTs.trim().split(".")[0];
  const parts = ts.split(":");
  if (parts.length === 3) {
    const [h, m, s] = parts.map(Number);
    return `${h * 60 + m}:${String(s).padStart(2, "0")}`;
  }
  if (parts.length === 2) {
    const [m, s] = parts.map(Number);
    return `${m}:${String(s).padStart(2, "0")}`;
  }
  return ts;
}

function parseVtt(vttText, speakerMap) {
  const entries = [];
  const lines   = vttText.split("\n");
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line || /^(WEBVTT|NOTE|STYLE)/.test(line)) { i++; continue; }
    if (/^\d+$/.test(line))                          { i++; continue; }

    if (line.includes("-->")) {
      const timestamp = formatTimestamp(line.split("-->")[0]);
      i++;
      const cue = [];
      while (i < lines.length && lines[i].trim()) { cue.push(lines[i].trim()); i++; }

      const raw        = cue.join(" ");
      const voiceMatch = raw.match(/^<v\s+([^>]+)>([\s\S]*?)(?:<\/v>)?$/);
      let speaker = null, text;

      if (voiceMatch) {
        const code = voiceMatch[1].trim();
        speaker = (speakerMap || {})[code] || code;
        text    = voiceMatch[2].replace(/<[^>]+>/g, "").trim();
      } else {
        text = raw.replace(/<[^>]+>/g, "").trim();
      }

      if (text) entries.push({ timestamp, speaker, text });
      continue;
    }
    i++;
  }
  return entries;
}

// ─── Transcript formatter ─────────────────────────────────────────────────────

function formatTranscript(entries, title) {
  const dateStr = new Date().toISOString().slice(0, 16).replace("T", " ");
  const out = [
    `TRANSCRIPT: ${title}`,
    `Extracted:  ${dateStr}`,
    "=".repeat(60),
    "",
  ];
  let prev = null;
  for (const { timestamp, speaker, text } of entries) {
    if (speaker && speaker !== prev) { out.push("", speaker); prev = speaker; }
    else if (!speaker)               { prev = null; }
    out.push(`  [${timestamp}]  ${text}`);
  }
  return out.join("\n");
}

// ─── LLM prompts ─────────────────────────────────────────────────────────────

const CONCISE_PROMPT = `You are summarising a video transcript in the exact visual style of getrecall.ai.

OUTPUT FORMAT (strict markdown, no preamble or closing remarks):
## Topic Title \`MM:SS\`

- Concise insight statement \`MM:SS\`
- Concise insight statement \`MM:SS\`
- Concise insight statement \`MM:SS\`

## Next Topic \`MM:SS\`
...

RULES:
- Section header timestamp = when that topic starts in the video
- Bullet timestamp = where that specific point is discussed
- 4–7 section headers covering the full video arc
- 3–5 bullets per section, brief and standalone (1–2 sentences max)
- Timestamps in backticks at the END of each line
- Pure markdown only — no intro, no conclusion, no commentary`;

const MAGAZINE_PROMPT = `You are a magazine editor transforming a raw video interview transcript into a polished, publication-ready Q&A feature.

OUTPUT FORMAT (strict markdown):
# [Compelling, specific article title based on the core ideas discussed]

*An interview with [Guest Name]*

[2–3 sentence editorial introduction that frames why this conversation matters and what the reader will get from it]

---

**Q: [Crisp, standalone journalistic question]**

**[Guest Name]:** [Polished answer]

---

**Q: [Next question]**

**[Guest Name]:** [Polished answer]

...

---

*[One-line italicised closing note, e.g. "This interview has been edited for length and clarity."]*

RULES:
- Identify the interviewer (writes the Q lines) and the interviewee (the guest) from the speaker labels in the transcript
- Rewrite each question to be crisp, self-contained, and journalistic — a reader with no context should understand it
- Clean up answers: remove filler words (um, uh, you know, sort of), false starts, repetitions, and tangential chit-chat
- Preserve every substantive idea, example, argument, anecdote, and recommendation — nothing important may be cut
- Combine short back-and-forth exchanges on the same topic into a single Q&A block
- Keep the interviewee's voice, wit, and personality — polish the language without sanitising it
- Order Q&A blocks for narrative flow; you may reorder if it improves readability
- Pure markdown only — no commentary, no preamble outside the format above`;

const LONGREAD_PROMPT = `You are a long-form journalist transforming a raw video interview transcript into a comprehensive, publication-ready feature article in Q&A format.

SCALE RULE (critical): produce approximately 1 full page of polished content (≈450 words of body text) for every 10 minutes of conversation. Estimate the conversation length from the timestamps and scale your output accordingly. A 60-minute interview should yield roughly 6 pages (~2700 words). Do not truncate prematurely.

OUTPUT FORMAT (strict markdown):
# [Specific, compelling article title that names the guest and the core thesis]

*An interview with [Guest Name]*

**By [Interviewer Name]**

[3–4 sentence editorial introduction: who the guest is, why this conversation is timely, and what the reader will take away]

---

**Q: [Journalistic question]**

**[Guest Name]:** [Full, nuanced answer — retain specific examples, data points, named references, anecdotes, direct quotes, and any hedges or qualifications that add colour]

---

**Q: [Next question]**

**[Guest Name]:** [Full answer]

...

---

*[Closing italicised bio note: 1–2 sentences on the guest's current work or where to find them. End with: "This interview has been condensed and edited for clarity."]*

RULES:
- Identify the interviewer and the interviewee from the speaker labels in the transcript
- INCLUDE all substantive exchanges — do not compress or skip topics to save space; this is a long read by design
- Rewrite questions to be crisp, self-contained, and journalistic
- Clean up answers: strip only pure filler (um, uh, false starts) — keep everything else including hedges, qualifications, digressions that add insight or personality
- Retain specific names, book titles, company names, statistics, dates, and direct quotes verbatim where the guest uses them
- Preserve the chronological order of the conversation; only merge consecutive exchanges on the exact same sub-topic
- The interviewee's voice, rhythm, and intellectual personality must be fully intact — this is their words, polished not ghostwritten
- Pure markdown only — no commentary outside the defined format`;

const DETAILED_PROMPT = `You are creating a detailed summary of a video transcript in the exact visual style of getrecall.ai.

OUTPUT FORMAT (strict markdown, no preamble or closing remarks):
## Topic Title \`MM:SS\`

- Detailed insight with context, examples, and specifics \`MM:SS\`
- Detailed insight with context, examples, and specifics \`MM:SS\`

## Next Topic \`MM:SS\`
...

RULES:
- Section header timestamp = when that topic starts in the video
- Bullet timestamp = where that specific point is discussed
- 5–10 section headers covering the full video arc
- 5–8 bullets per section, detailed (2–3 sentences), include examples, quotes, numbers, actionable takeaways
- Timestamps in backticks at the END of each line
- Pure markdown only — no intro, no conclusion, no commentary`;

// ─── LLM callers ─────────────────────────────────────────────────────────────

const MAX_TRANSCRIPT_CHARS = 80000;

function truncate(text) {
  return text.length > MAX_TRANSCRIPT_CHARS
    ? text.slice(0, MAX_TRANSCRIPT_CHARS) + "\n\n[transcript truncated]"
    : text;
}

async function callClaude(apiKey, model, systemPrompt, transcriptText) {
  const resp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type":       "application/json",
      "x-api-key":          apiKey,
      "anthropic-version":  "2023-06-01",
      // Required for direct browser / extension calls
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model,
      max_tokens: 4096,
      system: systemPrompt,
      messages: [{ role: "user", content: `Here is the transcript:\n\n${truncate(transcriptText)}` }],
    }),
  });

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.error?.message || `Claude API error ${resp.status}`);
  }
  const data = await resp.json();
  return data.content[0].text;
}

async function callGemini(apiKey, model, systemPrompt, transcriptText) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents: [{
        role: "user",
        parts: [{ text: `Here is the transcript:\n\n${truncate(transcriptText)}` }],
      }],
      generationConfig: { maxOutputTokens: 4096 },
    }),
  });

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.error?.message || `Gemini API error ${resp.status}`);
  }
  const data = await resp.json();
  return data.candidates[0].content.parts[0].text;
}

// ─── Download helper ──────────────────────────────────────────────────────────

/**
 * Encode text → base64 data URL using TextEncoder so Unicode is handled safely.
 * chrome.downloads.download() accepts data: URLs in MV3 service workers.
 */
function toDataUrl(text, mimeType) {
  const bytes  = new TextEncoder().encode(text);
  const chunks = [];
  for (let i = 0; i < bytes.length; i += 8192) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
  }
  return `data:${mimeType};base64,${btoa(chunks.join(""))}`;
}

async function saveFile(content, filename, mimeType) {
  const url = toDataUrl(content, mimeType);
  return chrome.downloads.download({ url, filename, saveAs: false });
}

// ─── Utility ──────────────────────────────────────────────────────────────────

function safeFilename(title) {
  return title.replace(/[^\w\s\-]/g, "").replace(/\s+/g, "_").slice(0, 60);
}

function notify(title, message) {
  chrome.notifications.create({
    type:    "basic",
    iconUrl: chrome.runtime.getURL("icons/icon-48.png"),
    title,
    message,
  });
}

function sendProgress(tabId, message) {
  // Best-effort — popup may already be closed
  chrome.runtime.sendMessage({ action: "progress", message }).catch(() => {});
}

// ─── Core workflow ────────────────────────────────────────────────────────────

async function getPageData(tabId) {
  try {
    return await chrome.tabs.sendMessage(tabId, { action: "extractTranscript" });
  } catch (_) {
    // Content script not yet injected — inject it programmatically
    await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
    return chrome.tabs.sendMessage(tabId, { action: "extractTranscript" });
  }
}

async function run(type, tabId) {
  // 1. Extract page data
  sendProgress(tabId, "Reading page…");
  const pageData = await getPageData(tabId);

  if (!pageData?.vttUrl) {
    throw new Error("No video transcript found on this page.");
  }

  // 2. Download VTT
  sendProgress(tabId, "Downloading transcript…");
  const vttResp = await fetch(pageData.vttUrl);
  if (!vttResp.ok) throw new Error(`VTT download failed (${vttResp.status})`);
  const vttText = await vttResp.text();

  // 3. Parse
  const entries = parseVtt(vttText, pageData.speakerMap || {});
  if (!entries.length) throw new Error("VTT contained no transcript segments.");

  const { title } = pageData;
  const base      = safeFilename(title);

  // ── Transcript ──────────────────────────────────────────────────────────
  if (type === "transcript") {
    const content = formatTranscript(entries, title);
    await saveFile(content, `${base}_transcript.txt`, "text/plain");
    return { message: `Saved — ${entries.length} segments` };
  }

  // ── Summaries ────────────────────────────────────────────────────────────
  const { anthropicKey, geminiKey, provider = "claude", claudeModel = "claude-sonnet-4-5", geminiModel = "gemini-2.0-flash" } =
    await chrome.storage.local.get(["anthropicKey", "geminiKey", "provider", "claudeModel", "geminiModel"]);

  const useProvider = (provider === "gemini" && geminiKey) ? "gemini"
                    : (provider === "claude"  && anthropicKey) ? "claude"
                    : anthropicKey ? "claude"
                    : geminiKey    ? "gemini"
                    : null;

  if (!useProvider) throw new Error("No API key found. Click ⚙️ to add one.");

  const prompt = type === "concise"  ? CONCISE_PROMPT
               : type === "detailed" ? DETAILED_PROMPT
               : type === "magazine" ? MAGAZINE_PROMPT
               :                      LONGREAD_PROMPT;
  const label  = type === "concise"  ? "concise"
               : type === "detailed" ? "detailed"
               : type === "magazine" ? "magazine_qa"
               :                      "long_read";

  // Build plain transcript for the LLM
  const plainText = entries
    .map(e => `[${e.timestamp}] ${e.speaker ? e.speaker + ": " : ""}${e.text}`)
    .join("\n");

  sendProgress(tabId, `Generating ${label} summary…`);

  let summary;
  if (useProvider === "claude") {
    summary = await callClaude(anthropicKey, claudeModel, prompt, plainText);
  } else {
    summary = await callGemini(geminiKey, geminiModel, prompt, plainText);
  }

  const mdContent = `# ${title}\n\n${summary}`;
  await saveFile(mdContent, `${base}_${label}_summary.md`, "text/markdown");
  return { message: `Saved — ${label} summary (${useProvider})` };
}

// ─── Message listener ─────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.action !== "run") return;

  run(message.type, message.tabId)
    .then(result  => sendResponse({ ok: true,  ...result }))
    .catch(err    => sendResponse({ ok: false, error: err.message }));

  return true; // keep message channel open for async response
});
