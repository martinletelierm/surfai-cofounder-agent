import { GoogleGenerativeAI, type FunctionDeclaration, SchemaType } from "npm:@google/generative-ai";
import {
  getDailyActivity,
  getDashboardSummary,
  getNotificationsBreakdown,
  getRecommendationFeedback,
  getRetentionAnalysis,
  getTimeSeries,
  getTopEvents,
  getUserList,
} from "../queries.ts";
import { METRICS_AGENT_PROMPT } from "../prompts.ts";

const TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "get_dashboard_summary",
    description: "Retorna el resumen general del app: usuarios por estado, sesiones, notificaciones, feedback de recomendaciones.",
    parameters: { type: SchemaType.OBJECT, properties: {} },
  },
  {
    name: "get_time_series",
    description: "Retorna series de tiempo con usuarios nuevos, spots, sesiones y alertas por período.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        granularity: {
          type: SchemaType.STRING,
          enum: ["day", "week", "month"],
          description: "Granularidad del período. Usa 'week' para tendencias semanales, 'day' para los últimos días, 'month' para vista general.",
        },
      },
      required: ["granularity"],
    },
  },
  {
    name: "get_daily_activity",
    description: "Retorna actividad diaria: usuarios activos, total de eventos y desglose por tipo de evento por día.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        days: { type: SchemaType.NUMBER, description: "Número de días. Usa 7 para semana, 14 para comparar semanas, 30 para visión mensual." },
      },
      required: ["days"],
    },
  },
  {
    name: "get_notifications_breakdown",
    description: "Retorna cuántas alertas de olas y recordatorios se enviaron por día.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        days: { type: SchemaType.NUMBER, description: "Número de días." },
      },
      required: ["days"],
    },
  },
  {
    name: "get_user_list",
    description: "Retorna detalle de todos los usuarios: estado, spots, sesiones, alertas recibidas y actividad reciente.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        search: { type: SchemaType.STRING, description: "Filtro opcional por nombre o user_id." },
      },
    },
  },
  {
    name: "get_retention_analysis",
    description: "Retorna análisis de retención por cohortes semanales: cuántos usuarios registrados tienen sesión, activos en 7d y 30d.",
    parameters: { type: SchemaType.OBJECT, properties: {} },
  },
  {
    name: "get_recommendation_feedback",
    description: "Retorna qué tan bien están funcionando las recomendaciones de olas: tasa de match yes/more_or_less/no.",
    parameters: { type: SchemaType.OBJECT, properties: {} },
  },
  {
    name: "get_top_events",
    description: "Retorna los eventos de actividad más frecuentes en el app.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        limit: { type: SchemaType.NUMBER, description: "Máximo de tipos de eventos a retornar (default 10)." },
      },
    },
  },
];

async function executeTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  switch (name) {
    case "get_dashboard_summary": return getDashboardSummary();
    case "get_time_series": return getTimeSeries((args.granularity as string) as "day" | "week" | "month");
    case "get_daily_activity": return getDailyActivity(Number(args.days) || 7);
    case "get_notifications_breakdown": return getNotificationsBreakdown(Number(args.days) || 7);
    case "get_user_list": return getUserList(args.search as string | undefined);
    case "get_retention_analysis": return getRetentionAnalysis();
    case "get_recommendation_feedback": return getRecommendationFeedback();
    case "get_top_events": return getTopEvents(Number(args.limit) || 10);
    default: return { error: `Unknown tool: ${name}` };
  }
}

export async function runMetricsAgent(userQuestion: string): Promise<string> {
  const genAI = new GoogleGenerativeAI(Deno.env.get("GEMINI_API_KEY")!);
  const model = genAI.getGenerativeModel({
    model: "gemini-1.5-flash",
    systemInstruction: METRICS_AGENT_PROMPT,
    tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
  });

  const chat = model.startChat();
  let response = await chat.sendMessage(userQuestion);

  // Tool use loop
  while (true) {
    const candidate = response.response.candidates?.[0];
    const parts = candidate?.content?.parts ?? [];
    const functionCalls = parts.filter((p) => p.functionCall).map((p) => p.functionCall!);

    if (functionCalls.length === 0) break;

    // Execute all tool calls in parallel
    const results = await Promise.all(
      functionCalls.map(async (call) => {
        const result = await executeTool(call.name, (call.args ?? {}) as Record<string, unknown>);
        return { functionResponse: { name: call.name, response: { result } } };
      })
    );

    response = await chat.sendMessage(results);
  }

  return response.response.text();
}
