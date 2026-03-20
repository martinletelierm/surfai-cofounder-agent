import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type {
  ActivityLog,
  DailyActivityEntry,
  DailyNotificationEntry,
  EventCount,
  Granularity,
  PeriodData,
  RecommendationFeedback,
  RetentionAnalysis,
  RetentionCohort,
  SessionDetail,
  SpotDetail,
  UserDetail,
} from "./types.ts";
import type { DashboardSummary } from "./types.ts";

function getSupabase() {
  const url = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  return createClient(url, key);
}

// ─── getDashboardSummary ──────────────────────────────────────────────────────
export async function getDashboardSummary(): Promise<DashboardSummary> {
  const supabase = getSupabase();

  const [usersRes, sessionsRes, notificationsRes, activityRes, sessionsFromRecRes, feedbackRes] =
    await Promise.all([
      supabase.from("users").select("user_id, state"),
      supabase.from("sessions").select("user_id, created_at"),
      supabase.from("notification_analytics").select("created_at, type, spot_id"),
      supabase.from("user_activity_logs").select("user_id"),
      supabase.from("sessions").select("session_id, recommendation_match").eq("from_recommendation", true),
      supabase
        .from("sessions")
        .select("recommendation_match")
        .eq("from_recommendation", true)
        .not("recommendation_match", "is", null),
    ]);

  const allUsers = usersRes.data ?? [];
  const totalRegistered = allUsers.length;
  const waitingSpot = allUsers.filter((u: { state?: string }) => u.state === "waiting_spot").length;
  const active = allUsers.filter((u: { state?: string }) => u.state === "active").length;
  const newUsers = allUsers.filter((u: { state?: string }) => u.state === "new").length;

  const sessionsByUser = new Map<string, number>();
  for (const row of sessionsRes.data ?? []) {
    const r = row as { user_id: string };
    sessionsByUser.set(r.user_id, (sessionsByUser.get(r.user_id) ?? 0) + 1);
  }
  const usersWithMultipleSessions = [...sessionsByUser.values()].filter((c) => c > 1).length;

  const notifications = notificationsRes.data ?? [];
  const notificationsTotal = notifications.length;
  let alertsCount = 0;
  let remindersAddFeedback = 0;
  let remindersCreateSpot = 0;
  for (const r of notifications) {
    const row = r as { type: string; spot_id: string | null };
    if (row.type === "alert") alertsCount++;
    else if (row.type === "reminder") {
      if (row.spot_id === "reminder_create_spot") remindersCreateSpot++;
      else remindersAddFeedback++;
    }
  }

  const activeUserIds = new Set((activityRes.data ?? []).map((row: { user_id: string }) => row.user_id));
  const activeUsersInPeriod = activeUserIds.size;
  const sessionsFromRecommendation = (sessionsFromRecRes.data ?? []).length;

  const feedbackBreakdown = { yes: 0, more_or_less: 0, no: 0 };
  for (const row of feedbackRes.data ?? []) {
    const r = row as { recommendation_match: string | null };
    if (r.recommendation_match === "yes") feedbackBreakdown.yes++;
    else if (r.recommendation_match === "more_or_less") feedbackBreakdown.more_or_less++;
    else if (r.recommendation_match === "no") feedbackBreakdown.no++;
  }

  return {
    totalRegistered,
    waitingSpot,
    active,
    new: newUsers,
    usersWithMultipleSessions,
    notificationsTotal,
    alertsCount,
    remindersAddFeedback,
    remindersCreateSpot,
    activeUsersInPeriod,
    sessionsFromRecommendation,
    feedbackBreakdown,
  };
}

// ─── getTimeSeries ────────────────────────────────────────────────────────────
function getPeriodKey(date: Date, granularity: Granularity): string {
  const year = date.getFullYear();
  const month = date.getMonth();
  const day = date.getDate();

  switch (granularity) {
    case "day":
      return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    case "week": {
      const dayOfWeek = date.getDay();
      const diff = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      const monday = new Date(date);
      monday.setDate(day + diff);
      return `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, "0")}-${String(monday.getDate()).padStart(2, "0")}`;
    }
    case "month":
      return `${year}-${String(month + 1).padStart(2, "0")}-01`;
  }
}

export async function getTimeSeries(granularity: Granularity): Promise<PeriodData[]> {
  const supabase = getSupabase();

  const [usersRes, spotsRes, sessionsRes, scoresRes] = await Promise.all([
    supabase.from("users").select("user_id, created_at"),
    supabase.from("spots").select("created_at"),
    supabase.from("sessions").select("created_at"),
    supabase.from("notification_analytics").select("created_at").eq("type", "alert"),
  ]);

  const periodMap = new Map<string, PeriodData>();
  const usersByPeriod = new Map<string, Set<string>>();

  for (const record of usersRes.data ?? []) {
    const r = record as { user_id: string; created_at: string };
    if (!r.created_at || !r.user_id) continue;
    const key = getPeriodKey(new Date(r.created_at), granularity);
    if (!usersByPeriod.has(key)) usersByPeriod.set(key, new Set());
    usersByPeriod.get(key)!.add(r.user_id);
  }

  const processField = (records: { created_at?: string | null }[] | null, field: "spots" | "sessions" | "scores") => {
    for (const record of records ?? []) {
      if (!record.created_at) continue;
      const key = getPeriodKey(new Date(record.created_at), granularity);
      if (!periodMap.has(key)) periodMap.set(key, { period: key, users: 0, spots: 0, sessions: 0, scores: 0 });
      periodMap.get(key)![field]++;
    }
  };

  processField(spotsRes.data, "spots");
  processField(sessionsRes.data, "sessions");
  processField(scoresRes.data, "scores");

  for (const [key, userSet] of usersByPeriod.entries()) {
    if (!periodMap.has(key)) periodMap.set(key, { period: key, users: 0, spots: 0, sessions: 0, scores: 0 });
    periodMap.get(key)!.users = userSet.size;
  }

  return Array.from(periodMap.values()).sort((a, b) => a.period.localeCompare(b.period));
}

// ─── getDailyActivity ─────────────────────────────────────────────────────────
export async function getDailyActivity(days: number): Promise<DailyActivityEntry[]> {
  const supabase = getSupabase();
  const safedays = Math.min(Math.max(days, 1), 90);
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - safedays);

  const { data } = await supabase
    .from("user_activity_logs")
    .select("user_id, event_type, created_at")
    .gte("created_at", startDate.toISOString())
    .order("created_at", { ascending: true });

  const dailyMap = new Map<string, { users: Set<string>; events: number; byType: Map<string, number> }>();

  for (const record of data ?? []) {
    const r = record as { user_id: string; event_type: string; created_at: string };
    const date = new Date(r.created_at).toISOString().slice(0, 10);
    if (!dailyMap.has(date)) dailyMap.set(date, { users: new Set(), events: 0, byType: new Map() });
    const day = dailyMap.get(date)!;
    day.users.add(r.user_id);
    day.events++;
    day.byType.set(r.event_type, (day.byType.get(r.event_type) ?? 0) + 1);
  }

  const result: DailyActivityEntry[] = [];
  for (let i = 0; i < safedays; i++) {
    const date = new Date();
    date.setDate(date.getDate() - (safedays - 1 - i));
    const dateStr = date.toISOString().slice(0, 10);
    const dayData = dailyMap.get(dateStr);
    const eventsByType: Record<string, number> = {};
    if (dayData) {
      for (const [type, count] of dayData.byType.entries()) eventsByType[type] = count;
    }
    result.push({ date: dateStr, activeUsers: dayData?.users.size ?? 0, totalEvents: dayData?.events ?? 0, eventsByType });
  }
  return result;
}

// ─── getNotificationsBreakdown ────────────────────────────────────────────────
export async function getNotificationsBreakdown(days: number): Promise<DailyNotificationEntry[]> {
  const supabase = getSupabase();
  const safedays = Math.min(Math.max(days, 1), 90);
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - safedays);

  const { data } = await supabase
    .from("notification_analytics")
    .select("created_at, type, spot_id")
    .gte("created_at", startDate.toISOString())
    .order("created_at", { ascending: true });

  const dailyMap = new Map<string, { alerts: number; addSession: number; createSpot: number }>();

  for (const record of data ?? []) {
    const r = record as { created_at: string; type: string; spot_id: string | null };
    const dateStr = new Date(r.created_at).toISOString().slice(0, 10);
    if (!dailyMap.has(dateStr)) dailyMap.set(dateStr, { alerts: 0, addSession: 0, createSpot: 0 });
    const day = dailyMap.get(dateStr)!;
    if (r.type === "alert") day.alerts++;
    else if (r.type === "reminder") {
      if (r.spot_id === "reminder_create_spot") day.createSpot++;
      else day.addSession++;
    }
  }

  const result: DailyNotificationEntry[] = [];
  for (let i = 0; i < safedays; i++) {
    const date = new Date();
    date.setDate(date.getDate() - (safedays - 1 - i));
    const dateStr = date.toISOString().slice(0, 10);
    const d = dailyMap.get(dateStr);
    result.push({ date: dateStr, alerts: d?.alerts ?? 0, addSession: d?.addSession ?? 0, createSpot: d?.createSpot ?? 0 });
  }
  return result;
}

// ─── getUserList ──────────────────────────────────────────────────────────────
export async function getUserList(search?: string): Promise<UserDetail[]> {
  const supabase = getSupabase();

  const usersRes = await supabase.from("users").select("user_id, user_name, state").in("state", ["active", "waiting_spot", "new"]);
  let users = (usersRes.data ?? []) as { user_id: string; user_name?: string; state?: string }[];

  if (search) {
    const q = search.toLowerCase();
    users = users.filter(
      (u) => (u.user_name ?? "").toLowerCase().includes(q) || (u.user_id ?? "").toLowerCase().includes(q)
    );
  }

  const [spotsRes, sessionsRes, alertsRes, activityRes] = await Promise.all([
    supabase.from("spots").select("spot_id, user_id, spot_name, created_at").order("created_at", { ascending: false }),
    supabase
      .from("sessions")
      .select("session_id, user_id, spot_id, surf_date, time_block, session_rating, feedback, from_recommendation, recommendation_match, created_at")
      .order("created_at", { ascending: false }),
    supabase.from("notification_analytics").select("user_id").eq("type", "alert"),
    supabase.from("user_activity_logs").select("id, user_id, event_type, event_metadata, page, created_at").order("created_at", { ascending: false }),
  ]);

  const spotsByUser = new Map<string, SpotDetail[]>();
  const sessionsByUser = new Map<string, SessionDetail[]>();
  const alertsByUser = new Map<string, number>();
  const accessByUser = new Map<string, number>();
  const activityByUser = new Map<string, ActivityLog[]>();
  const spotNames = new Map<string, string>();

  for (const spot of spotsRes.data ?? []) {
    const s = spot as SpotDetail & { user_id: string };
    if (!spotsByUser.has(s.user_id)) spotsByUser.set(s.user_id, []);
    spotsByUser.get(s.user_id)!.push({ spot_id: s.spot_id, spot_name: s.spot_name, created_at: s.created_at });
    spotNames.set(s.spot_id, s.spot_name);
  }

  for (const session of sessionsRes.data ?? []) {
    const s = session as SessionDetail & { user_id: string };
    if (!sessionsByUser.has(s.user_id)) sessionsByUser.set(s.user_id, []);
    sessionsByUser.get(s.user_id)!.push({
      session_id: s.session_id,
      spot_id: s.spot_id,
      spot_name: spotNames.get(s.spot_id) ?? "Spot desconocido",
      surf_date: s.surf_date,
      time_block: s.time_block,
      session_rating: s.session_rating,
      feedback: s.feedback,
      from_recommendation: s.from_recommendation,
      recommendation_match: s.recommendation_match,
      created_at: s.created_at,
    });
  }

  for (const alert of alertsRes.data ?? []) {
    const a = alert as { user_id: string };
    alertsByUser.set(a.user_id, (alertsByUser.get(a.user_id) ?? 0) + 1);
  }

  for (const activity of activityRes.data ?? []) {
    const a = activity as ActivityLog & { user_id: string };
    if (a.event_type === "app_access") accessByUser.set(a.user_id, (accessByUser.get(a.user_id) ?? 0) + 1);
    if (!activityByUser.has(a.user_id)) activityByUser.set(a.user_id, []);
    if (activityByUser.get(a.user_id)!.length < 10) {
      activityByUser.get(a.user_id)!.push({ id: a.id, event_type: a.event_type, event_metadata: a.event_metadata, page: a.page, created_at: a.created_at });
    }
  }

  return users.map((u) => ({
    user_id: u.user_id,
    user_name: u.user_name ?? "Sin nombre",
    state: u.state,
    spots: spotsByUser.get(u.user_id) ?? [],
    sessions: sessionsByUser.get(u.user_id) ?? [],
    alertsCount: alertsByUser.get(u.user_id) ?? 0,
    accessCount: accessByUser.get(u.user_id) ?? 0,
    recentActivity: activityByUser.get(u.user_id) ?? [],
  }));
}

// ─── getRetentionAnalysis ─────────────────────────────────────────────────────
export async function getRetentionAnalysis(): Promise<RetentionAnalysis> {
  const supabase = getSupabase();
  const now = new Date();
  const ago7 = new Date(now); ago7.setDate(now.getDate() - 7);
  const ago30 = new Date(now); ago30.setDate(now.getDate() - 30);

  const [usersRes, sessionsRes, activityRes] = await Promise.all([
    supabase.from("users").select("user_id, created_at"),
    supabase.from("sessions").select("user_id"),
    supabase.from("user_activity_logs").select("user_id, created_at").gte("created_at", ago30.toISOString()),
  ]);

  const usersWithSession = new Set((sessionsRes.data ?? []).map((s: { user_id: string }) => s.user_id));
  const activeLast7 = new Set<string>();
  const activeLast30 = new Set<string>();
  for (const a of activityRes.data ?? []) {
    const r = a as { user_id: string; created_at: string };
    activeLast30.add(r.user_id);
    if (new Date(r.created_at) >= ago7) activeLast7.add(r.user_id);
  }

  // Group users into weekly cohorts
  const cohortMap = new Map<string, { registered: Set<string>; withSession: Set<string>; active7: Set<string>; active30: Set<string> }>();
  for (const u of usersRes.data ?? []) {
    const r = u as { user_id: string; created_at: string };
    if (!r.created_at) continue;
    const weekKey = getPeriodKey(new Date(r.created_at), "week");
    if (!cohortMap.has(weekKey)) {
      cohortMap.set(weekKey, { registered: new Set(), withSession: new Set(), active7: new Set(), active30: new Set() });
    }
    const c = cohortMap.get(weekKey)!;
    c.registered.add(r.user_id);
    if (usersWithSession.has(r.user_id)) c.withSession.add(r.user_id);
    if (activeLast7.has(r.user_id)) c.active7.add(r.user_id);
    if (activeLast30.has(r.user_id)) c.active30.add(r.user_id);
  }

  const cohorts: RetentionCohort[] = Array.from(cohortMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([weekStart, c]) => ({
      weekStart,
      registered: c.registered.size,
      withSession: c.withSession.size,
      activeLast7d: c.active7.size,
      activeLast30d: c.active30.size,
      retentionRate: c.registered.size > 0 ? Math.round((c.withSession.size / c.registered.size) * 100) : 0,
    }));

  const totalUsers = (usersRes.data ?? []).length;
  const overallRetentionRate = totalUsers > 0 ? Math.round((usersWithSession.size / totalUsers) * 100) : 0;

  return { cohorts, overallRetentionRate, activeUsersLast7d: activeLast7.size, activeUsersLast30d: activeLast30.size };
}

// ─── getRecommendationFeedback ────────────────────────────────────────────────
export async function getRecommendationFeedback(): Promise<RecommendationFeedback> {
  const supabase = getSupabase();

  const [totalRes, recRes, feedbackRes] = await Promise.all([
    supabase.from("sessions").select("session_id", { count: "exact" }),
    supabase.from("sessions").select("session_id", { count: "exact" }).eq("from_recommendation", true),
    supabase.from("sessions").select("recommendation_match").eq("from_recommendation", true).not("recommendation_match", "is", null),
  ]);

  const totalSessions = totalRes.count ?? 0;
  const sessionsFromRecommendation = recRes.count ?? 0;
  const fromRecommendationRate = totalSessions > 0 ? Math.round((sessionsFromRecommendation / totalSessions) * 100) : 0;

  const feedbackBreakdown = { yes: 0, more_or_less: 0, no: 0 };
  for (const row of feedbackRes.data ?? []) {
    const r = row as { recommendation_match: string };
    if (r.recommendation_match === "yes") feedbackBreakdown.yes++;
    else if (r.recommendation_match === "more_or_less") feedbackBreakdown.more_or_less++;
    else if (r.recommendation_match === "no") feedbackBreakdown.no++;
  }

  const totalFeedback = feedbackBreakdown.yes + feedbackBreakdown.more_or_less + feedbackBreakdown.no;
  const positiveMatchRate = totalFeedback > 0
    ? Math.round(((feedbackBreakdown.yes + feedbackBreakdown.more_or_less) / totalFeedback) * 100)
    : 0;

  return { totalSessions, sessionsFromRecommendation, fromRecommendationRate, feedbackBreakdown, positiveMatchRate };
}

// ─── getTopEvents ─────────────────────────────────────────────────────────────
export async function getTopEvents(limit = 10): Promise<EventCount[]> {
  const supabase = getSupabase();
  const { data } = await supabase.from("user_activity_logs").select("event_type");

  const counts = new Map<string, number>();
  for (const row of data ?? []) {
    const r = row as { event_type: string };
    counts.set(r.event_type, (counts.get(r.event_type) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .map(([eventType, count]) => ({ eventType, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}
