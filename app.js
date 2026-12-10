const STORAGE_KEY = "byok_app_config_v2";
const DEFAULT_MIN_QUOTA = 30;

const elements = {
  toggleSettingsBtn: document.getElementById("toggleSettingsBtn"),
  byokPanel: document.getElementById("byokPanel"),
  keyStatusBadge: document.getElementById("keyStatusBadge"),
  providerSelect: document.getElementById("providerSelect"),
  modelInput: document.getElementById("modelInput"),
  baseUrlGroup: document.getElementById("baseUrlGroup"),
  baseUrlInput: document.getElementById("baseUrlInput"),
  apiKeyInput: document.getElementById("apiKeyInput"),
  routeModeSelect: document.getElementById("routeModeSelect"),
  readyModeBox: document.getElementById("readyModeBox"),
  teacherAccessCodeInput: document.getElementById("teacherAccessCodeInput"),
  quotaInfoText: document.getElementById("quotaInfoText"),
  topup25Btn: document.getElementById("topup25Btn"),
  resetQuota30Btn: document.getElementById("resetQuota30Btn"),
  toggleKeyVisibilityBtn: document.getElementById("toggleKeyVisibilityBtn"),
  saveKeyBtn: document.getElementById("saveKeyBtn"),
  clearKeyBtn: document.getElementById("clearKeyBtn"),
  settingsFeedback: document.getElementById("settingsFeedback"),
  presetSelect: document.getElementById("presetSelect"),
  applyPresetBtn: document.getElementById("applyPresetBtn"),
  openGuideBtn: document.getElementById("openGuideBtn"),
  guidePanel: document.getElementById("guidePanel"),
  promptInput: document.getElementById("promptInput"),
  runPromptBtn: document.getElementById("runPromptBtn"),
  copyOutputBtn: document.getElementById("copyOutputBtn"),
  clearOutputBtn: document.getElementById("clearOutputBtn"),
  loadingIndicator: document.getElementById("loadingIndicator"),
  runFeedback: document.getElementById("runFeedback"),
  outputBox: document.getElementById("outputBox"),
  refreshHistoryBtn: document.getElementById("refreshHistoryBtn"),
  historyList: document.getElementById("historyList"),
};

function loadConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch (err) {
    return {};
  }
}

function saveConfig(cfg) {
  const current = loadConfig();
  const merged = { ...current, ...cfg };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  return merged;
}

function getQuotaState(cfg = loadConfig()) {
  const maxQuota = Number.isFinite(Number(cfg.maxQuota)) && Number(cfg.maxQuota) > 0 ? Number(cfg.maxQuota) : DEFAULT_MIN_QUOTA;
  const remainingQuota = Number.isFinite(Number(cfg.remainingQuota)) && Number(cfg.remainingQuota) >= 0 ? Number(cfg.remainingQuota) : DEFAULT_MIN_QUOTA;
  return { maxQuota, remainingQuota };
}

function renderQuotaDisplay(cfg = loadConfig()) {
  const { maxQuota, remainingQuota } = getQuotaState(cfg);
  elements.quotaInfoText.textContent = `Sisa Kuota: ${remainingQuota} / ${maxQuota} generate`;
}

function updateBadge(cfg = loadConfig()) {
  const mode = cfg.routeMode || elements.routeModeSelect.value || "direct";
  const hasKey = Boolean(cfg.apiKey && cfg.apiKey.trim());

  elements.keyStatusBadge.classList.remove("connected", "ready-mode");

  if (mode === "ready_managed") {
    const { remainingQuota } = getQuotaState(cfg);
    elements.keyStatusBadge.textContent = `Mode Siap Pakai (${remainingQuota}x)`;
    elements.keyStatusBadge.classList.add("ready-mode");
  } else if (hasKey) {
    elements.keyStatusBadge.textContent = "API Key Tersimpan";
    elements.keyStatusBadge.classList.add("connected");
  } else {
    elements.keyStatusBadge.textContent = "API Key Belum Diatur";
  }
}

function syncModeAndProviderUI() {
  const isOpenAICompat = elements.providerSelect.value === "openai_compatible";
  elements.baseUrlGroup.classList.toggle("hidden", !isOpenAICompat);

  const isReadyManaged = elements.routeModeSelect.value === "ready_managed";
  elements.readyModeBox.classList.toggle("hidden", !isReadyManaged);

  if (isOpenAICompat && (!elements.modelInput.value || elements.modelInput.value.startsWith("gemini"))) {
    elements.modelInput.value = "gpt-4o-mini";
  } else if (!isOpenAICompat && (!elements.modelInput.value || elements.modelInput.value.startsWith("gpt"))) {
    elements.modelInput.value = "gemini-2.5-flash";
  }

  updateBadge(loadConfig());
}

function setFeedback(el, message, isError = false) {
  el.textContent = message;
  el.className = "feedback " + (message ? (isError ? "err" : "ok") : "");
}

function populatePresets() {
  const presets = Array.isArray(window.TEACHER_PRESETS) ? window.TEACHER_PRESETS : [];
  presets.forEach((item) => {
    const opt = document.createElement("option");
    opt.value = item.id;
    opt.textContent = item.label;
    elements.presetSelect.appendChild(opt);
  });
}

async function callGeminiDirect(apiKey, model, prompt) {
  const cleanModel = encodeURIComponent(model || "gemini-2.5-flash");
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
    }),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error?.message || `HTTP ${response.status}`);
  }
  const text = data?.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || "")
    .join("")
    .trim();
  return text || "(Respons kosong diterima dari model)";
}

async function callOpenAICompatibleDirect(apiKey, baseUrl, model, prompt) {
  const endpoint = (baseUrl || "https://api.openai.com/v1/chat/completions").trim();
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: model || "gpt-4o-mini",
      messages: [{ role: "user", content: prompt }],
    }),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error?.message || `HTTP ${response.status}`);
  }
  const text = data?.choices?.[0]?.message?.content?.trim();
  return text || "(Respons kosong diterima dari model)";
}

async function callViaBackend({ apiKey, provider, model, baseUrl, prompt, accessCode, useManagedKey }) {
  const response = await fetch("/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ apiKey, provider, model, baseUrl, prompt, accessCode, useManagedKey }),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error || `HTTP ${response.status}`);
  }
  return data.text || "(Respons kosong diterima dari server)";
}

async function saveHistoryToBackend({ provider, model, prompt, responseText }) {
  try {
    await fetch("/api/history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, model, prompt, responseText }),
    });
    await loadHistory();
  } catch (_) {
    // Jika dibuka sebagai file statis tanpa server aktif, abaikan penyimpanan riwayat server
  }
}

async function loadHistory() {
  try {
    const res = await fetch("/api/history");
    if (!res.ok) throw new Error("Server tidak merespons");
    const data = await res.json();
    const items = Array.isArray(data.items) ? data.items : [];
    if (items.length === 0) {
      elements.historyList.innerHTML = '<div class="muted">Belum ada riwayat tersimpan di backend.</div>';
      return;
    }
    elements.historyList.innerHTML = items
      .slice()
      .reverse()
      .map((item) => {
        const safePrompt = String(item.prompt || "").replace(/</g, "&lt;");
        const safeResp = String(item.responseText || "").replace(/</g, "&lt;");
        const safeMeta = `${item.provider || "-"} • ${item.model || "-"} • ${item.createdAt || ""}`;
        return `
          <div class="history-item">
            <div class="history-meta">${safeMeta}</div>
            <div class="history-prompt">${safePrompt}</div>
            <div class="history-preview">${safeResp}</div>
          </div>
        `;
      })
      .join("");
  } catch (_) {
    elements.historyList.innerHTML =
      '<div class="muted">Riwayat backend aktif saat aplikasi dijalankan melalui server Node.js (<code>npm start</code>).</div>';
  }
}

function init() {
  populatePresets();
  const cfg = loadConfig();
  if (cfg.provider) elements.providerSelect.value = cfg.provider;
  if (cfg.model) elements.modelInput.value = cfg.model;
  if (cfg.baseUrl) elements.baseUrlInput.value = cfg.baseUrl;
  if (cfg.routeMode) elements.routeModeSelect.value = cfg.routeMode;
  if (cfg.apiKey) elements.apiKeyInput.value = cfg.apiKey;
  if (cfg.accessCode) elements.teacherAccessCodeInput.value = cfg.accessCode;

  if (!Number.isFinite(Number(cfg.maxQuota)) || !Number.isFinite(Number(cfg.remainingQuota))) {
    saveConfig({ maxQuota: DEFAULT_MIN_QUOTA, remainingQuota: DEFAULT_MIN_QUOTA });
  }

  syncModeAndProviderUI();
  renderQuotaDisplay(loadConfig());
  loadHistory();
}

elements.toggleSettingsBtn.addEventListener("click", () => {
  const willHide = !elements.byokPanel.classList.contains("hidden");
  elements.byokPanel.classList.toggle("hidden", willHide);
  elements.toggleSettingsBtn.setAttribute("aria-expanded", String(!willHide));
});

elements.providerSelect.addEventListener("change", syncModeAndProviderUI);
elements.routeModeSelect.addEventListener("change", syncModeAndProviderUI);

elements.toggleKeyVisibilityBtn.addEventListener("click", () => {
  const isPassword = elements.apiKeyInput.type === "password";
  elements.apiKeyInput.type = isPassword ? "text" : "password";
  elements.toggleKeyVisibilityBtn.textContent = isPassword ? "Sembunyikan" : "Tampilkan";
});

elements.topup25Btn.addEventListener("click", () => {
  const { maxQuota, remainingQuota } = getQuotaState();
  const updated = saveConfig({
    maxQuota: maxQuota + 25,
    remainingQuota: remainingQuota + 25,
  });
  renderQuotaDisplay(updated);
  updateBadge(updated);
  setFeedback(elements.settingsFeedback, "Kuota ditambah +25x generate.", false);
});

elements.resetQuota30Btn.addEventListener("click", () => {
  const updated = saveConfig({
    maxQuota: DEFAULT_MIN_QUOTA,
    remainingQuota: DEFAULT_MIN_QUOTA,
  });
  renderQuotaDisplay(updated);
  updateBadge(updated);
  setFeedback(elements.settingsFeedback, "Kuota direset ke batas minimal 30x generate.", false);
});

elements.saveKeyBtn.addEventListener("click", () => {
  const apiKey = elements.apiKeyInput.value.trim();
  const provider = elements.providerSelect.value;
  const model = elements.modelInput.value.trim();
  const baseUrl = elements.baseUrlInput.value.trim();
  const routeMode = elements.routeModeSelect.value;
  const accessCode = elements.teacherAccessCodeInput.value.trim();

  if (routeMode !== "ready_managed" && !apiKey) {
    setFeedback(elements.settingsFeedback, "Silakan isi API key untuk mode BYOK, atau pilih Mode Siap Pakai jika tidak memakai API key sendiri.", true);
    updateBadge(loadConfig());
    return;
  }

  const saved = saveConfig({ provider, model, baseUrl, routeMode, apiKey, accessCode });
  updateBadge(saved);
  renderQuotaDisplay(saved);
  setFeedback(elements.settingsFeedback, "Pengaturan berhasil disimpan di browser.", false);
});

elements.clearKeyBtn.addEventListener("click", () => {
  const current = loadConfig();
  delete current.apiKey;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  elements.apiKeyInput.value = "";
  updateBadge(loadConfig());
  setFeedback(elements.settingsFeedback, "API key berhasil dihapus dari penyimpanan lokal.", false);
});

elements.applyPresetBtn.addEventListener("click", () => {
  const selectedId = elements.presetSelect.value;
  const found = (window.TEACHER_PRESETS || []).find((p) => p.id === selectedId);
  if (!found) {
    setFeedback(elements.runFeedback, "Pilih salah satu template prompt guru terlebih dahulu.", true);
    return;
  }
  elements.promptInput.value = found.prompt;
  setFeedback(elements.runFeedback, `Template "${found.label}" diterapkan.`, false);
});

elements.openGuideBtn.addEventListener("click", () => {
  elements.guidePanel.classList.toggle("hidden");
});

elements.runPromptBtn.addEventListener("click", async () => {
  const cfg = loadConfig();
  const apiKey = (elements.apiKeyInput.value || cfg.apiKey || "").trim();
  const provider = elements.providerSelect.value || cfg.provider || "gemini";
  const model = (elements.modelInput.value || cfg.model || "").trim();
  const baseUrl = (elements.baseUrlInput.value || cfg.baseUrl || "").trim();
  const routeMode = elements.routeModeSelect.value || cfg.routeMode || "direct";
  const accessCode = (elements.teacherAccessCodeInput.value || cfg.accessCode || "").trim();
  const prompt = elements.promptInput.value.trim();

  setFeedback(elements.runFeedback, "", false);

  if (!prompt) {
    setFeedback(elements.runFeedback, "Silakan tulis instruksi/prompt terlebih dahulu.", true);
    return;
  }

  if (routeMode === "ready_managed") {
    const { remainingQuota } = getQuotaState(cfg);
    if (remainingQuota <= 0) {
      setFeedback(elements.runFeedback, "Kuota paket siap pakai sudah habis. Silakan top-up kuota atau gunakan BYOK.", true);
      return;
    }
  } else if (!apiKey) {
    setFeedback(elements.runFeedback, "API key belum diatur. Buka Pengaturan BYOK atau pilih Mode Siap Pakai.", true);
    return;
  }

  elements.runPromptBtn.disabled = true;
  elements.loadingIndicator.classList.remove("hidden");
  elements.outputBox.textContent = "Sedang menghubungi API...";

  try {
    let result = "";
    if (routeMode === "ready_managed") {
      result = await callViaBackend({
        apiKey,
        provider,
        model,
        baseUrl,
        prompt,
        accessCode,
        useManagedKey: true,
      });
      const { maxQuota, remainingQuota } = getQuotaState(loadConfig());
      const nextCfg = saveConfig({
        maxQuota,
        remainingQuota: Math.max(0, remainingQuota - 1),
      });
      renderQuotaDisplay(nextCfg);
      updateBadge(nextCfg);
    } else if (routeMode === "backend") {
      result = await callViaBackend({ apiKey, provider, model, baseUrl, prompt, accessCode, useManagedKey: false });
    } else if (provider === "openai_compatible") {
      result = await callOpenAICompatibleDirect(apiKey, baseUrl, model, prompt);
    } else {
      result = await callGeminiDirect(apiKey, model, prompt);
    }

    elements.outputBox.textContent = result;
    setFeedback(elements.runFeedback, "Respons berhasil diterima.", false);
    await saveHistoryToBackend({ provider, model, prompt, responseText: result });
  } catch (err) {
    elements.outputBox.textContent = "Terjadi kesalahan saat memanggil API.";
    setFeedback(elements.runFeedback, `Error: ${err.message}`, true);
  } finally {
    elements.runPromptBtn.disabled = false;
    elements.loadingIndicator.classList.add("hidden");
  }
});

elements.copyOutputBtn.addEventListener("click", async () => {
  const text = elements.outputBox.textContent || "";
  if (!text.trim()) return;
  try {
    await navigator.clipboard.writeText(text);
    setFeedback(elements.runFeedback, "Hasil berhasil disalin ke clipboard.", false);
  } catch (err) {
    setFeedback(elements.runFeedback, "Gagal menyalin hasil secara otomatis.", true);
  }
});

elements.clearOutputBtn.addEventListener("click", () => {
  elements.outputBox.textContent = "";
  setFeedback(elements.runFeedback, "", false);
});

elements.refreshHistoryBtn.addEventListener("click", loadHistory);

init();
