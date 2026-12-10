const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const MANAGED_API_KEY = (process.env.MANAGED_API_KEY || "").trim();
const PUBLIC_DIR = path.join(__dirname, "..", "public");
const DATA_DIR = path.join(__dirname, "data");
const HISTORY_FILE = path.join(DATA_DIR, "history.json");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function ensureStorage() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(HISTORY_FILE)) {
    fs.writeFileSync(HISTORY_FILE, JSON.stringify({ items: [] }, null, 2), "utf-8");
  }
}

function readHistory() {
  ensureStorage();
  try {
    const raw = fs.readFileSync(HISTORY_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed.items) ? parsed.items : [];
  } catch (_) {
    return [];
  }
}

function writeHistory(items) {
  ensureStorage();
  const capped = items.slice(-100);
  fs.writeFileSync(HISTORY_FILE, JSON.stringify({ items: capped }, null, 2), "utf-8");
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk.toString("utf-8");
      if (body.length > 2 * 1024 * 1024) {
        reject(new Error("Ukuran payload terlalu besar"));
      }
    });
    req.on("end", () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (err) {
        reject(new Error("Format JSON tidak valid"));
      }
    });
    req.on("error", reject);
  });
}

async function handleGenerate({ apiKey, provider, model, baseUrl, prompt, useManagedKey }) {
  const effectiveKey = useManagedKey ? (MANAGED_API_KEY || apiKey) : apiKey;

  if (!effectiveKey || !prompt) {
    throw new Error(
      useManagedKey
        ? "Mode Siap Pakai belum memiliki MANAGED_API_KEY di server atau API key cadangan."
        : "apiKey dan prompt wajib diisi"
    );
  }

  if (provider === "openai_compatible") {
    const endpoint = (baseUrl || "https://api.openai.com/v1/chat/completions").trim();
    const resp = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${effectiveKey}`,
      },
      body: JSON.stringify({
        model: model || "gpt-4o-mini",
        messages: [{ role: "user", content: prompt }],
      }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data?.error?.message || `HTTP ${resp.status}`);
    }
    return data?.choices?.[0]?.message?.content?.trim() || "(Respons kosong diterima dari model)";
  }

  const cleanModel = encodeURIComponent(model || "gemini-2.5-flash");
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent?key=${encodeURIComponent(effectiveKey)}`;
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
    }),
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data?.error?.message || `HTTP ${resp.status}`);
  }
  return (
    data?.candidates?.[0]?.content?.parts
      ?.map((part) => part.text || "")
      .join("")
      .trim() || "(Respons kosong diterima dari model)"
  );
}

function serveStatic(req, res) {
  const urlPath = (req.url || "/").split("?")[0];
  const safePath = urlPath === "/" ? "/index.html" : urlPath;
  const fullPath = path.normalize(path.join(PUBLIC_DIR, safePath));

  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Akses ditolak");
    return;
  }

  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("File tidak ditemukan");
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
    res.end(content);
  });
}

ensureStorage();

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || "/").split("?")[0];

  if (req.method === "GET" && urlPath === "/api/health") {
    return sendJson(res, 200, { status: "ok", timestamp: new Date().toISOString() });
  }

  if (req.method === "GET" && urlPath === "/api/history") {
    return sendJson(res, 200, { items: readHistory() });
  }

  if (req.method === "POST" && urlPath === "/api/history") {
    try {
      const body = await parseBody(req);
      const items = readHistory();
      items.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        provider: body.provider || "gemini",
        model: body.model || "",
        prompt: body.prompt || "",
        responseText: body.responseText || "",
        createdAt: new Date().toLocaleString("id-ID"),
      });
      writeHistory(items);
      return sendJson(res, 201, { ok: true });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === "POST" && urlPath === "/api/generate") {
    try {
      const body = await parseBody(req);
      const text = await handleGenerate(body);
      return sendJson(res, 200, { text });
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  }

  return serveStatic(req, res);
});

server.listen(PORT, () => {
  console.log(`Server berjalan di http://localhost:${PORT}`);
});
