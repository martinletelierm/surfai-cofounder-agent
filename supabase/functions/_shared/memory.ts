import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { ConversationMessage } from "./types.ts";

const MAX_HISTORY = 10; // Keep last 10 message pairs

function getSupabase() {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
}

export async function getHistory(chatId: number): Promise<ConversationMessage[]> {
  const supabase = getSupabase();
  const { data } = await supabase
    .from("cofounder_conversations")
    .select("messages")
    .eq("chat_id", chatId)
    .single();

  if (!data) return [];
  return (data.messages ?? []) as ConversationMessage[];
}

export async function appendToHistory(chatId: number, role: "user" | "model", content: string): Promise<void> {
  const supabase = getSupabase();
  const history = await getHistory(chatId);
  history.push({ role, content });

  // Keep only last MAX_HISTORY messages
  const trimmed = history.slice(-MAX_HISTORY * 2);

  await supabase.from("cofounder_conversations").upsert(
    { chat_id: chatId, messages: trimmed, updated_at: new Date().toISOString() },
    { onConflict: "chat_id" }
  );
}

export async function clearHistory(chatId: number): Promise<void> {
  const supabase = getSupabase();
  await supabase.from("cofounder_conversations").upsert(
    { chat_id: chatId, messages: [], updated_at: new Date().toISOString() },
    { onConflict: "chat_id" }
  );
}
