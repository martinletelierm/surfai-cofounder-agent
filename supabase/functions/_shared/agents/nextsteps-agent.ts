import { GoogleGenerativeAI } from "npm:@google/generative-ai";
import { NEXTSTEPS_AGENT_PROMPT } from "../prompts.ts";

export async function runNextStepsAgent(analysis: string, userQuestion: string): Promise<string> {
  const genAI = new GoogleGenerativeAI(Deno.env.get("GEMINI_API_KEY")!);
  const model = genAI.getGenerativeModel({
    model: "gemini-1.5-flash",
    systemInstruction: NEXTSTEPS_AGENT_PROMPT,
  });

  const prompt = `Pregunta original del fundador: "${userQuestion}"

Análisis del app:
${analysis}

¿Cuáles son los próximos pasos concretos?`;

  const result = await model.generateContent(prompt);
  return result.response.text();
}
