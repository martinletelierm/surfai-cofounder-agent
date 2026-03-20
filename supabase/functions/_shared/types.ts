// ─── Dashboard Summary ────────────────────────────────────────────────────────
export interface DashboardSummary {
  totalRegistered: number;
  waitingSpot: number;
  active: number;
  new: number;
  usersWithMultipleSessions: number;
  notificationsTotal: number;
  alertsCount: number;
  remindersAddFeedback: number;
  remindersCreateSpot: number;
  activeUsersInPeriod: number;
  sessionsFromRecommendation: number;
  feedbackBreakdown: { yes: number; more_or_less: number; no: number };
}

// ─── Time Series ──────────────────────────────────────────────────────────────
export interface PeriodData {
  period: string;
  users: number;
  spots: number;
  sessions: number;
  scores: number; // alerts sent
}

export type Granularity = "day" | "week" | "month";

// ─── Daily Activity ───────────────────────────────────────────────────────────
export interface DailyActivityEntry {
  date: string;
  activeUsers: number;
  totalEvents: number;
  eventsByType: Record<string, number>;
}

// ─── Notifications Daily ──────────────────────────────────────────────────────
export interface DailyNotificationEntry {
  date: string;
  alerts: number;
  addSession: number;
  createSpot: number;
}

// ─── User Details ─────────────────────────────────────────────────────────────
export interface SpotDetail {
  spot_id: string;
  spot_name: string;
  created_at: string;
}

export interface SessionDetail {
  session_id: string;
  spot_id: string;
  spot_name: string;
  surf_date?: string;
  time_block?: string;
  session_rating?: number;
  feedback?: string;
  from_recommendation?: boolean;
  recommendation_match?: "yes" | "more_or_less" | "no" | null;
  created_at: string;
}

export interface ActivityLog {
  id: string;
  event_type: string;
  event_metadata?: Record<string, unknown>;
  page?: string;
  created_at: string;
}

export interface UserDetail {
  user_id: string;
  user_name: string;
  state?: string; // 'new' | 'waiting_spot' | 'active'
  spots: SpotDetail[];
  sessions: SessionDetail[];
  alertsCount: number;
  accessCount: number;
  recentActivity: ActivityLog[];
}

// ─── Top Events ───────────────────────────────────────────────────────────────
export interface EventCount {
  eventType: string;
  count: number;
}

// ─── Retention ────────────────────────────────────────────────────────────────
export interface RetentionCohort {
  weekStart: string;
  registered: number;
  withSession: number;
  activeLast7d: number;
  activeLast30d: number;
  retentionRate: number; // % with session
}

export interface RetentionAnalysis {
  cohorts: RetentionCohort[];
  overallRetentionRate: number;
  activeUsersLast7d: number;
  activeUsersLast30d: number;
}

// ─── Recommendation Feedback ──────────────────────────────────────────────────
export interface RecommendationFeedback {
  totalSessions: number;
  sessionsFromRecommendation: number;
  fromRecommendationRate: number; // %
  feedbackBreakdown: { yes: number; more_or_less: number; no: number };
  positiveMatchRate: number; // % of yes+more_or_less
}

// ─── Conversation Memory ──────────────────────────────────────────────────────
export interface ConversationMessage {
  role: "user" | "model";
  content: string;
}

// ─── Telegram ─────────────────────────────────────────────────────────────────
export interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    from?: { id: number; username?: string; first_name?: string };
    chat: { id: number };
    text?: string;
    date: number;
  };
}
