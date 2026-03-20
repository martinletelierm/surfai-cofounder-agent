import { GoogleGenerativeAI } from "npm:@google/generative-ai";
import { ANALYSIS_AGENT_PROMPT } from "../prompts.ts";

export async function runAnalysisAgent(metricsData: string, userQuestion: string): Promise<string> {
  const genAI = new GoogleGenerativeAI(Deno.env.get("GEMINI_API_KEY")!);
  const model = genAI.getGenerativeModel({
    model: "gemini-1.5-flash",
    systemInstruction: ANALYSIS_AGENT_PROMPT,
  });

  const prompt = `Pregunta del fundador: "${userQuestion}"

Datos del app:
${metricsData}

Analiza estos datos y proporciona tus observaciones.`;

  const result = await model.generateContent(prompt);
  return result.response.text();
}
