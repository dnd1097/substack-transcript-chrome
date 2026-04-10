// ── Load saved values ─────────────────────────────────────────────────────────

chrome.storage.local.get(
  ["anthropicKey", "geminiKey", "provider", "claudeModel", "geminiModel"],
  ({ anthropicKey, geminiKey, provider, claudeModel, geminiModel }) => {
    if (anthropicKey) document.getElementById("anthropicKey").value = anthropicKey;
    if (geminiKey)    document.getElementById("geminiKey").value    = geminiKey;
    if (claudeModel)  document.getElementById("claudeModel").value  = claudeModel;
    if (geminiModel)  document.getElementById("geminiModel").value  = geminiModel;

    const pref = provider || "claude";
    document.querySelector(`input[name="provider"][value="${pref}"]`).checked = true;
  }
);

// ── Eye (show/hide) buttons ───────────────────────────────────────────────────

document.querySelectorAll(".eye-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    const input = document.getElementById(btn.dataset.target);
    input.type  = input.type === "password" ? "text" : "password";
    btn.textContent = input.type === "password" ? "👁" : "🙈";
  });
});

// ── Save ──────────────────────────────────────────────────────────────────────

document.getElementById("save").addEventListener("click", async () => {
  const anthropicKey = document.getElementById("anthropicKey").value.trim();
  const geminiKey    = document.getElementById("geminiKey").value.trim();
  const claudeModel  = document.getElementById("claudeModel").value;
  const geminiModel  = document.getElementById("geminiModel").value;
  const provider     = document.querySelector('input[name="provider"]:checked').value;

  await chrome.storage.local.set({ anthropicKey, geminiKey, provider, claudeModel, geminiModel });

  const msg = document.getElementById("savedMsg");
  msg.textContent = "✓ Saved";
  msg.classList.add("visible");
  setTimeout(() => msg.classList.remove("visible"), 2500);
});
