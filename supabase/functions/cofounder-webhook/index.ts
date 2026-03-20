import { orchestrate } from "../_shared/orchestrator.ts";
import { sendMessage, sendTyping } from "../_shared/telegram.ts";
import type { TelegramUpdate } from "../_shared/types.ts";

const ALLOWED_CHAT_IDS = (Deno.env.get("ALLOWED_CHAT_IDS") ?? "")
  .split(",")
  .map((s) => parseInt(s.trim(), 10))
  .filter((n) => !isNaN(n));

Deno.serve(async (req: Request) => {
  // Only accept POST requests from Telegram
  if (req.method !== "POST") {
    return new Response("OK", { status: 200 });
  }

  let update: TelegramUpdate;
  try {
    update = await req.json();
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  const message = update.message;
  if (!message?.text) {
    return new Response("OK", { status: 200 });
  }

  const chatId = message.chat.id;
  const text = message.text.trim();

  // Authorization check
  if (ALLOWED_CHAT_IDS.length > 0 && !ALLOWED_CHAT_IDS.includes(chatId)) {
    console.log(`[webhook] Unauthorized chat_id: ${chatId}`);
    return new Response("OK", { status: 200 });
  }

  // Respond to Telegram immediately (200 OK) to avoid retries,
  // then process asynchronously using waitUntil pattern
  const processMessage = async () => {
    try {
      await sendTyping(chatId);
      const response = await orchestrate(text, chatId);
      await sendMessage(chatId, response);
    } catch (err) {
      console.error("[webhook] Error processing message:", err);
      await sendMessage(chatId, "❌ Error al procesar tu mensaje. Intenta de nuevo.");
    }
  };

  // Use EdgeRuntime.waitUntil to process after returning 200
  // This prevents Telegram from retrying due to slow responses
  if (typeof (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime?.waitUntil === "function") {
    (globalThis as { EdgeRuntime: { waitUntil: (p: Promise<unknown>) => void } }).EdgeRuntime.waitUntil(processMessage());
  } else {
    // Fallback: process synchronously (for local dev)
    await processMessage();
  }

  return new Response("OK", { status: 200 });
});
