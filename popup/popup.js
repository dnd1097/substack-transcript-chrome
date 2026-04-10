const statusEl   = document.getElementById("status");
const btnAll     = [...document.querySelectorAll(".action-btn")];
const btnSummary = [...document.querySelectorAll(".needs-key")];

// ── On load: check for API keys, grey-out summary buttons if missing ──────────

async function checkKeys() {
  const { anthropicKey, geminiKey } = await chrome.storage.local.get(["anthropicKey", "geminiKey"]);
  const hasKey = !!(anthropicKey?.trim() || geminiKey?.trim());

  btnSummary.forEach(btn => {
    if (hasKey) {
      btn.classList.remove("no-key");
      btn.disabled = false;
    } else {
      btn.classList.add("no-key");
      btn.disabled = false; // keep clickable so we can show the hint
    }
  });

  if (!hasKey) {
    // Show hint below buttons
    let hint = document.querySelector(".no-key-hint");
    if (!hint) {
      hint = document.createElement("p");
      hint.className = "no-key-hint";
      hint.innerHTML = '🔒 <a id="hintLink">Add API key in Settings</a> to unlock summaries';
      document.querySelector(".buttons").after(hint);
      hint.querySelector("#hintLink").addEventListener("click", openSettings);
    }
  }

  return hasKey;
}

checkKeys();

// ── Helpers ───────────────────────────────────────────────────────────────────

function setStatus(html, type = "") {
  statusEl.className = "status " + type;
  statusEl.innerHTML = html;
}

function setLoading(msg) {
  btnAll.forEach(b => b.disabled = true);
  setStatus(`<span class="spinner"></span>${msg}`, "loading");
}

function resetButtons() {
  // Restore buttons, then re-apply key check
  btnAll.forEach(b => b.disabled = false);
  checkKeys();
}

function openSettings() {
  chrome.runtime.openOptionsPage();
}

document.getElementById("openSettings").addEventListener("click", openSettings);

// ── Progress messages from service worker ─────────────────────────────────────

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === "progress") {
    setStatus(`<span class="spinner"></span>${msg.message}`, "loading");
  }
});

// ── Button clicks ─────────────────────────────────────────────────────────────

async function run(type) {
  const hasKey = await checkKeys();

  // Guard: summary buttons clicked without a key → open settings
  if ((type === "concise" || type === "detailed") && !hasKey) {
    chrome.runtime.openOptionsPage();
    return;
  }

  const labels = {
    transcript: "Reading page…",
    concise:    "Reading page…",
    detailed:   "Reading page…",
  };
  setLoading(labels[type]);

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (!tab?.url?.match(/https?:\/\/[^/]+\.substack\.com\/p\//)) {
      setStatus("Open a Substack video post first.", "error");
      resetButtons();
      return;
    }

    const result = await chrome.runtime.sendMessage({ action: "run", type, tabId: tab.id });

    if (result?.ok) {
      setStatus("✓ " + result.message, "success");
    } else {
      setStatus(result?.error || "Something went wrong.", "error");
    }
  } catch (err) {
    setStatus(err.message || "Unexpected error.", "error");
  } finally {
    resetButtons();
  }
}

btnAll.forEach(btn => {
  btn.addEventListener("click", () => run(btn.dataset.type));
});
