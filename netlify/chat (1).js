const H = { "content-type": "application/json; charset=utf-8" };
const out = (c, o) => ({ statusCode: c, headers: H, body: JSON.stringify(o) });
const MODELS = (process.env.AI_MODEL || "llama-3.3-70b-versatile,llama-3.1-8b-instant").split(",").map(s => s.trim()).filter(Boolean);
const VISION = process.env.VISION_MODEL || "meta-llama/llama-4-scout-17b-16e-instruct";
const BASE = process.env.AI_BASE_URL || "https://api.groq.com/openai/v1";

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return out(405, { error: "Sadece POST" });
  const KEY = process.env.AI_API_KEY;
  if (!KEY) return out(503, { error: "Yapay zekâ henüz ayarlanmamış (AI_API_KEY yok)." });
  let b;
  try { b = JSON.parse(event.body || "{}"); } catch { return out(400, { error: "Geçersiz istek." }); }
  const msgs = (Array.isArray(b.messages) ? b.messages : []).slice(-20)
    .filter(m => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map(m => ({ role: m.role, content: m.content.slice(0, 30000) }));
  if (!msgs.length || msgs[msgs.length - 1].role !== "user") return out(400, { error: "Geçersiz mesaj." });
  const imgs = (Array.isArray(b.images) ? b.images : []).slice(0, 3)
    .filter(i => i && /^image\/(jpeg|png|webp)$/.test(i.mime) && /^[A-Za-z0-9+/=]+$/.test(i.b64 || ""));
  let models = MODELS;
  if (imgs.length) {
    msgs[msgs.length - 1].content = [{ type: "text", text: msgs[msgs.length - 1].content }]
      .concat(imgs.map(i => ({ type: "image_url", image_url: { url: `data:${i.mime};base64,${i.b64}` } })));
    models = [VISION];
  }
  const system = String(b.system || "").slice(0, 6000);
  const full = (system ? [{ role: "system", content: system }] : []).concat(msgs);
  let r;
  for (const m of models) {
    try {
      r = await fetch(BASE + "/chat/completions", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer " + KEY },
        body: JSON.stringify({ model: m, messages: full, max_tokens: b.svg ? 4096 : 2048 })
      });
    } catch { return out(502, { error: "Yapay zekâ servisine ulaşılamadı." }); }
    if (![404, 429, 503].includes(r.status)) break;
  }
  let j = {};
  try { j = await r.json(); } catch {}
  if (r.status === 429) return out(429, { error: "Şu an çok yoğun, birkaç saniye sonra tekrar dene." });
  if (!r.ok) return out(502, { error: (j.error && j.error.message) || "Yapay zekâ servisi hata verdi." });
  return out(200, { text: (j.choices && j.choices[0] && j.choices[0].message.content) || "" });
};
