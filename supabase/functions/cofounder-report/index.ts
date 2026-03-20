import { evaluateAlerts } from "../_shared/alerts.ts";
import { orchestrateReport } from "../_shared/orchestrator.ts";
import { DAILY_REPORT_PROMPT, WEEKLY_REPORT_PROMPT } from "../_shared/prompts.ts";
import { sendMessage } from "../_shared/telegram.ts";

const ADMIN_CHAT_ID = parseInt(Deno.env.get("ADMIN_CHAT_ID") ?? "0", 10);

function getTodayStr(): string {
  return new Date().toLocaleDateString("es-CL", {
    timeZone: "America/Santiago",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function isMonday(): boolean {
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Santiago" }));
  return now.getDay() === 1;
}

function getWeekRange(): { start: string; end: string } {
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Santiago" }));
  const dayOfWeek = now.getDay();
  const startOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() + startOffset - 7); // previous week start
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekStart.getDate() + 6);

  const fmt = (d: Date) => d.toLocaleDateString("es-CL", { day: "2-digit", month: "2-digit", year: "numeric" });
  return { start: fmt(weekStart), end: fmt(weekEnd) };
}

Deno.serve(async (req: Request) => {
  // Allow manual invocation via GET or POST
  // Supabase cron calls via POST with service role authorization

  if (!ADMIN_CHAT_ID) {
    console.error("[report] ADMIN_CHAT_ID not set");
    return new Response(JSON.stringify({ error: "ADMIN_CHAT_ID not configured" }), { status: 500 });
  }

  try {
    const today = getTodayStr();
    const monday = isMonday();

    let reportText: string;

    if (monday) {
      // Weekly report on Mondays
      const { start, end } = getWeekRange();
      const prompt = WEEKLY_REPORT_PROMPT(start, end);
      const result = await orchestrateReport(prompt);
      reportText = result.full;
    } else {
      // Daily report on other days
      const prompt = DAILY_REPORT_PROMPT(today);
      const result = await orchestrateReport(prompt);
      reportText = result.full;
    }

    // Send report to admin
    await sendMessage(ADMIN_CHAT_ID, reportText);

    // Evaluate and send alerts
    const alerts = await evaluateAlerts();
    for (const alert of alerts) {
      await sendMessage(ADMIN_CHAT_ID, alert.message);
    }

    return new Response(JSON.stringify({ ok: true, type: monday ? "weekly" : "daily", alerts: alerts.length }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("[report] Error:", err);
    const errorMessage = err instanceof Error ? err.message : String(err);
    await sendMessage(ADMIN_CHAT_ID, `❌ Error generando reporte: ${errorMessage}`).catch(() => {});
    return new Response(JSON.stringify({ error: errorMessage }), { status: 500 });
  }
});
