import { getDailyActivity, getDashboardSummary, getRecommendationFeedback, getTimeSeries } from "./queries.ts";

const THRESHOLDS = {
  DAILY_ACTIVE_DROP_PCT: 0.40,   // 40% drop vs 7-day avg
  NO_NEW_USERS_DAYS: 3,          // 3 consecutive days with 0 new users
  ACTIVITY_SPIKE_MULTIPLIER: 3.0, // 3x the 7-day avg
  FEEDBACK_NO_RATE_MAX: 0.50,    // >50% "no" feedback
};

export interface Alert {
  type: string;
  message: string;
}

export async function evaluateAlerts(): Promise<Alert[]> {
  const alerts: Alert[] = [];

  try {
    const [activity8d, timeSeries] = await Promise.all([
      getDailyActivity(8),
      getTimeSeries("day"),
    ]);

    // --- Activity drop alert ---
    const last8 = activity8d.slice(-8);
    const yesterday = last8[last8.length - 2]; // yesterday
    const prior7 = last8.slice(0, 7);
    const avg7dUsers = prior7.reduce((s, d) => s + d.activeUsers, 0) / 7;

    if (avg7dUsers > 0 && yesterday && yesterday.activeUsers < avg7dUsers * (1 - THRESHOLDS.DAILY_ACTIVE_DROP_PCT)) {
      const pct = Math.round(((avg7dUsers - yesterday.activeUsers) / avg7dUsers) * 100);
      alerts.push({
        type: "USER_DROP",
        message: `⚠️ Alerta: actividad baja ayer. ${yesterday.activeUsers} usuarios activos vs promedio de ${Math.round(avg7dUsers)} en los últimos 7 días (${pct}% menos)`,
      });
    }

    // --- Activity spike alert ---
    const avg7dEvents = prior7.reduce((s, d) => s + d.totalEvents, 0) / 7;
    if (yesterday && avg7dEvents > 0 && yesterday.totalEvents > avg7dEvents * THRESHOLDS.ACTIVITY_SPIKE_MULTIPLIER) {
      const mult = (yesterday.totalEvents / avg7dEvents).toFixed(1);
      alerts.push({
        type: "ACTIVITY_SPIKE",
        message: `📈 Spike de actividad: ${yesterday.totalEvents} eventos ayer (${mult}x el promedio de ${Math.round(avg7dEvents)})`,
      });
    }

    // --- No new users alert ---
    const recent = timeSeries.slice(-THRESHOLDS.NO_NEW_USERS_DAYS);
    if (recent.length === THRESHOLDS.NO_NEW_USERS_DAYS && recent.every((p) => p.users === 0)) {
      alerts.push({
        type: "NO_NEW_USERS",
        message: `⚠️ Sin nuevos usuarios en ${THRESHOLDS.NO_NEW_USERS_DAYS} días consecutivos`,
      });
    }

    // --- Feedback quality drop ---
    const feedback = await getRecommendationFeedback();
    const totalFeedback = feedback.feedbackBreakdown.yes + feedback.feedbackBreakdown.more_or_less + feedback.feedbackBreakdown.no;
    if (totalFeedback > 5) {
      const noRate = feedback.feedbackBreakdown.no / totalFeedback;
      if (noRate > THRESHOLDS.FEEDBACK_NO_RATE_MAX) {
        alerts.push({
          type: "FEEDBACK_QUALITY",
          message: `⚠️ Calidad de recomendaciones baja: ${Math.round(noRate * 100)}% de feedback negativo ("no match") sobre ${totalFeedback} respuestas`,
        });
      }
    }

    // --- Dashboard summary check ---
    const summary = await getDashboardSummary();
    if (summary.active > 5 && summary.usersWithMultipleSessions < summary.active * 0.2) {
      alerts.push({
        type: "LOW_SESSIONS",
        message: `💡 Insight: ${summary.active} usuarios activos pero solo ${summary.usersWithMultipleSessions} con múltiples sesiones. Pocos usuarios están usando el feedback regularmente.`,
      });
    }
  } catch (err) {
    console.error("[alerts] Error evaluating:", err);
  }

  return alerts;
}
