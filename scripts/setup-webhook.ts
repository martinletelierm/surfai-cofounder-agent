/**
 * setup-webhook.ts
 *
 * Run once to register the Telegram webhook pointing to your Supabase Edge Function.
 *
 * Usage:
 *   TELEGRAM_BOT_TOKEN=xxx SUPABASE_PROJECT_REF=yyy deno run --allow-net scripts/setup-webhook.ts
 *
 * Or set values directly below:
 */

const BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "8608405953:AAF2NtYwkkbeIHJuKRhZeooYTrdLhfkzIjQ";
const SUPABASE_PROJECT_REF = Deno.env.get("SUPABASE_PROJECT_REF") ?? ""; // e.g. "abcdefghijklmnop"

if (!SUPABASE_PROJECT_REF) {
  console.error("❌ Set SUPABASE_PROJECT_REF to your project ref (found in Supabase dashboard URL)");
  Deno.exit(1);
}

const WEBHOOK_URL = `https://${SUPABASE_PROJECT_REF}.supabase.co/functions/v1/cofounder-webhook`;

console.log(`📡 Registrando webhook en: ${WEBHOOK_URL}`);

const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/setWebhook`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    url: WEBHOOK_URL,
    allowed_updates: ["message"],
    drop_pending_updates: true,
  }),
});

const result = await res.json();

if (result.ok) {
  console.log("✅ Webhook registrado correctamente!");
  console.log(`   URL: ${WEBHOOK_URL}`);
} else {
  console.error("❌ Error registrando webhook:", result);
}

// Also print current webhook info
const infoRes = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getWebhookInfo`);
const info = await infoRes.json();
console.log("\n📋 Webhook info actual:", JSON.stringify(info.result, null, 2));
