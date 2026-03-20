import { runAnalysisAgent } from "./agents/analysis-agent.ts";
import { runMetricsAgent } from "./agents/metrics-agent.ts";
import { runNextStepsAgent } from "./agents/nextsteps-agent.ts";
import { appendToHistory, getHistory } from "./memory.ts";

// Commands that trigger a specific preset question
const COMMAND_PROMPTS: Record<string, string> = {
  "/metrics": "Dame el resumen completo de las métricas actuales del app: usuarios por estado, actividad de los últimos 7 días, sesiones, notificaciones y feedback de recomendaciones.",
  "/insights": "¿Cuál es el insight más importante de los últimos 7 días? Analiza actividad, engagement, retención y notificaciones para identificar el patrón más relevante.",
  "/nextsteps": "Basado en el estado actual del app, ¿cuáles son las 3 acciones más importantes que debería ejecutar esta semana para mejorar la retención y el engagement de los usuarios?",
  "/pasos": "Basado en el estado actual del app, ¿cuáles son las 3 acciones más importantes que debería ejecutar esta semana para mejorar la retención y el engagement de los usuarios?",
  "/usuarios": "Dame un análisis detallado del estado de todos los usuarios: cuántos están en cada estado (new/waiting_spot/active), quiénes son los más activos, quiénes están inactivos y cuántos están estancados en onboarding.",
  "/retencion": "Analiza la retención del app: de los usuarios registrados, ¿cuántos llegaron al estado activo? ¿Cuántos tienen múltiples sesiones? ¿Hay cohortes con mejor o peor retención? ¿Dónde se pierden los usuarios?",
  "/recomendaciones": "Analiza qué tan bien están funcionando las recomendaciones de olas: tasa de match, distribución de feedback yes/more_or_less/no, y cuántas sesiones se generan a partir de alertas.",
  "/start": null, // Handled separately
  "/help": null,  // Handled separately
};

export const HELP_MESSAGE = `👋 Hola! Soy tu co-fundador de SurfAI.

Comandos disponibles:
/metrics — Resumen de métricas actuales
/insights — Insight más importante de la semana
/nextsteps — Próximos pasos priorizados
/usuarios — Estado de todos los usuarios
/retencion — Análisis de retención y cohortes
/recomendaciones — Calidad de las recomendaciones de olas

O simplemente escribime en lenguaje natural:
"¿Cómo estuvo la semana?"
"¿Qué están haciendo los usuarios nuevos?"
"¿En qué nos tenemos que enfocar?"`;

interface OrchestratorResult {
  metrics: string;
  analysis: string;
  nextSteps: string;
  full: string;
}

export async function orchestrate(userMessage: string, chatId: number): Promise<string> {
  // Handle special commands
  const cmd = userMessage.trim().toLowerCase().split(" ")[0];

  if (cmd === "/start") return HELP_MESSAGE;
  if (cmd === "/help") return HELP_MESSAGE;
  if (cmd === "/clear") {
    const { clearHistory } = await import("./memory.ts");
    await clearHistory(chatId);
    return "🗑️ Historial de conversación borrado.";
  }

  // Resolve command to question
  const question = COMMAND_PROMPTS[cmd] !== undefined
    ? COMMAND_PROMPTS[cmd] ?? userMessage
    : userMessage;

  // Get conversation history for context
  const history = await getHistory(chatId);
  const historyContext = history.length > 0
    ? `\nContexto de conversación previa:\n${history.map((m) => `${m.role === "user" ? "Yo" : "CoFounder"}: ${m.content}`).join("\n")}\n`
    : "";

  const fullQuestion = historyContext ? `${historyContext}\nNueva pregunta: ${question}` : question;

  // Step 1: Metrics Agent — decide what to query and fetch data
  const metricsData = await runMetricsAgent(fullQuestion);

  // Step 2: Analysis Agent — interpret the data
  const analysis = await runAnalysisAgent(metricsData, question);

  // Step 3: Next Steps Agent — generate actionable recommendations
  const nextSteps = await runNextStepsAgent(analysis, question);

  // Format final response
  const response = formatResponse(analysis, nextSteps, question);

  // Save to conversation history
  await appendToHistory(chatId, "user", userMessage);
  await appendToHistory(chatId, "model", response);

  return response;
}

function formatResponse(analysis: string, nextSteps: string, question: string): string {
  // For specific commands, format differently than free text
  const isCommand = question.startsWith("/");

  if (isCommand) {
    return `${analysis}\n\n🎯 Próximos pasos:\n${nextSteps}`;
  }

  // For free text, blend naturally
  return `${analysis}\n\n🎯 ${nextSteps}`;
}

// For reports: run agents but return structured parts
export async function orchestrateReport(reportPrompt: string): Promise<OrchestratorResult> {
  const metricsData = await runMetricsAgent(reportPrompt);
  const analysis = await runAnalysisAgent(metricsData, reportPrompt);
  const nextSteps = await runNextStepsAgent(analysis, reportPrompt);
  const full = `${analysis}\n\n🎯 Esta semana:\n${nextSteps}`;
  return { metrics: metricsData, analysis, nextSteps, full };
}
