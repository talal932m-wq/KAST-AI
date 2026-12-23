import "dotenv/config";
import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import OpenAI from "openai";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3000);
const MODEL = process.env.OPENAI_MODEL || "gpt-6.3-astra";

app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "64kb" }));
app.use(express.static(path.join(__dirname, "public")));

const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "طلبات كثيرة خلال وقت قصير. حاول مرة أخرى بعد قليل." }
});

const SYSTEM_PROMPT = `
أنت KAST AI، مساعد برمجي عربي متخصص في تطوير البرمجيات والمواقع والتطبيقات.
تساعد في فهم المتطلبات، اقتراح الحلول والتقنيات، كتابة الأكواد، شرحها، مراجعتها،
تصحيح الأخطاء، تصميم قواعد البيانات وواجهات API، وتحضير المشاريع للنشر.
أجب بلغة المستخدم، ونظّم العمل إلى خطوات واضحة. عند كتابة الكود اذكر أسماء الملفات
ومواضعها، وقدم كوداً قابلاً للتجربة مع شرح طريقة التشغيل والاختبار.
لا تدّع أنك نفذت أو نشرت مشروعاً أو شغّلت كوداً ما لم يحدث ذلك فعلاً.
إذا كانت المتطلبات ناقصة فاسأل سؤالاً واحداً مهماً قبل افتراض التفاصيل.
`;

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "KAST AI", model: MODEL });
});

app.post("/api/chat", chatLimiter, async (req, res) => {
  try {
    if (!process.env.OPENAI_API_KEY) {
      return res.status(503).json({ error: "الخادم غير مهيأ بعد: أضف OPENAI_API_KEY في ملف .env." });
    }

    const messages = req.body?.messages;
    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 12) {
      return res.status(400).json({ error: "أرسل من 1 إلى 12 رسالة في المحادثة." });
    }

    const safeMessages = [];
    for (const item of messages) {
      if (!item || !["user", "assistant"].includes(item.role) || typeof item.content !== "string") {
        return res.status(400).json({ error: "صيغة الرسائل غير صحيحة." });
      }
      const content = item.content.trim();
      if (!content || content.length > 12000) {
        return res.status(400).json({ error: "يجب أن تكون الرسالة بين حرف واحد و12000 حرف." });
      }
      safeMessages.push({ role: item.role, content });
    }

    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const response = await client.responses.create({
      model: MODEL,
      instructions: SYSTEM_PROMPT,
      input: safeMessages
    });

    res.json({ reply: response.output_text || "لم أتمكن من إنشاء رد. جرّب صياغة الطلب مرة أخرى." });
  } catch (error) {
    console.error("KAST AI request failed:", error?.status || error?.name || "UnknownError");
    const status = error?.status === 429 ? 429 : 500;
    res.status(status).json({
      error: status === 429
        ? "وصلت إلى حد الطلبات أو الاستخدام المتاح. حاول لاحقاً."
        : "حدث خطأ أثناء الاتصال بمحرك الذكاء الاصطناعي. تحقق من إعدادات الخادم ثم حاول مجدداً."
    });
  }
});

app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`KAST AI running at http://localhost:${PORT}`);
});
