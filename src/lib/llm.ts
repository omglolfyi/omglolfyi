import Groq from "groq-sdk";

export type LlmTask = "editorial" | "ai-agent";
export type LlmProvider = "groq" | "gemini" | "local";

interface GenerateTextOptions {
  prompt: string;
  system?: string;
  temperature?: number;
  maxTokens?: number;
  json?: boolean;
}

interface GenerateTextResult {
  text: string;
  provider: Exclude<LlmProvider, "local">;
  model: string;
}

interface GeminiGenerateResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
}

const groq = process.env.GROQ_API_KEY
  ? new Groq({
      apiKey: process.env.GROQ_API_KEY,
    })
  : null;

const providerCooldowns = new Map<Exclude<LlmProvider, "local">, number>();
const PROVIDER_COOLDOWN_MS = 10 * 60 * 1000;

function envNameForTask(task: LlmTask): string {
  return task === "editorial" ? "EDITORIAL_PROVIDER" : "AI_AGENT_PROVIDER";
}

function normalizeProvider(value: string | undefined): LlmProvider | null {
  if (!value) {
    return null;
  }

  const normalized = value.trim().toLowerCase();
  if (normalized === "groq" || normalized === "gemini" || normalized === "local") {
    return normalized;
  }

  return null;
}

function isProviderConfigured(provider: Exclude<LlmProvider, "local">): boolean {
  if (provider === "groq") {
    return Boolean(process.env.GROQ_API_KEY);
  }

  return Boolean(process.env.GEMINI_API_KEY);
}

function taskModel(task: LlmTask, provider: Exclude<LlmProvider, "local">): string {
  if (provider === "groq") {
    if (task === "editorial") {
      return process.env.GROQ_EDITORIAL_MODEL || "llama-3.1-8b-instant";
    }

    return process.env.GROQ_AI_AGENT_MODEL || "llama-3.1-8b-instant";
  }

  if (task === "editorial") {
    return process.env.GEMINI_EDITORIAL_MODEL || "gemini-2.5-flash";
  }

  return process.env.GEMINI_AI_AGENT_MODEL || "gemini-2.5-flash-lite";
}

function preferredProvider(task: LlmTask): LlmProvider {
  const taskProvider = normalizeProvider(process.env[envNameForTask(task)]);
  if (taskProvider) {
    return taskProvider;
  }

  const globalProvider = normalizeProvider(process.env.LLM_PROVIDER);
  if (globalProvider) {
    return globalProvider;
  }

  if (process.env.GROQ_API_KEY) {
    return "groq";
  }

  if (process.env.GEMINI_API_KEY) {
    return "gemini";
  }

  return "local";
}

function providerOrder(task: LlmTask): Exclude<LlmProvider, "local">[] {
  const preferred = preferredProvider(task);
  const remoteProviders: Exclude<LlmProvider, "local">[] = ["groq", "gemini"];

  if (preferred === "local") {
    return remoteProviders.filter(isProviderConfigured);
  }

  return [preferred, ...remoteProviders.filter((provider) => provider !== preferred)].filter(
    isProviderConfigured
  );
}

function providerCoolingDown(provider: Exclude<LlmProvider, "local">): boolean {
  return Date.now() < (providerCooldowns.get(provider) ?? 0);
}

function markProviderUnavailable(provider: Exclude<LlmProvider, "local">) {
  providerCooldowns.set(provider, Date.now() + PROVIDER_COOLDOWN_MS);
}

function combinePrompt(system: string | undefined, prompt: string): string {
  return system ? `${system.trim()}\n\n${prompt}` : prompt;
}

async function generateWithGroq(
  task: LlmTask,
  options: GenerateTextOptions
): Promise<GenerateTextResult> {
  if (!groq) {
    throw new Error("Groq is not configured.");
  }

  const completion = await groq.chat.completions.create({
    messages: [
      ...(options.system ? [{ role: "system" as const, content: options.system }] : []),
      { role: "user" as const, content: options.prompt },
    ],
    model: taskModel(task, "groq"),
    temperature: options.temperature,
    max_tokens: options.maxTokens,
    ...(options.json ? { response_format: { type: "json_object" as const } } : {}),
  });

  const text = completion.choices[0]?.message?.content?.trim();
  if (!text) {
    throw new Error("Groq returned an empty response.");
  }

  return {
    text,
    provider: "groq",
    model: taskModel(task, "groq"),
  };
}

async function generateWithGemini(
  task: LlmTask,
  options: GenerateTextOptions
): Promise<GenerateTextResult> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("Gemini is not configured.");
  }

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${taskModel(task, "gemini")}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        ...(options.system
          ? {
              systemInstruction: {
                parts: [{ text: options.system }],
              },
            }
          : {}),
        contents: [
          {
            parts: [{ text: options.prompt }],
          },
        ],
        generationConfig: {
          temperature: options.temperature,
          maxOutputTokens: options.maxTokens,
          ...(options.json ? { responseMimeType: "application/json" } : {}),
        },
      }),
      signal: AbortSignal.timeout(20000),
    }
  );

  if (!response.ok) {
    throw new Error(`Gemini request failed: ${response.status} ${await response.text()}`);
  }

  const data = (await response.json()) as GeminiGenerateResponse;
  const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim();

  if (!text) {
    throw new Error("Gemini returned an empty response.");
  }

  return {
    text,
    provider: "gemini",
    model: taskModel(task, "gemini"),
  };
}

export function hasRemoteLlm(task: LlmTask): boolean {
  return providerOrder(task).length > 0;
}

export function configuredLlmProvider(task: LlmTask): LlmProvider {
  const order = providerOrder(task);
  return order[0] ?? "local";
}

export async function generateText(task: LlmTask, options: GenerateTextOptions): Promise<GenerateTextResult> {
  const providers = providerOrder(task);

  if (providers.length === 0) {
    throw new Error(`No remote LLM provider configured for ${task}.`);
  }

  const errors: string[] = [];

  for (const provider of providers) {
    if (providerCoolingDown(provider)) {
      errors.push(`${provider}: temporarily cooling down`);
      continue;
    }

    try {
      if (provider === "groq") {
        return await generateWithGroq(task, options);
      }

      return await generateWithGemini(task, options);
    } catch (error) {
      markProviderUnavailable(provider);
      errors.push(`${provider}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  throw new Error(
    `All configured LLM providers failed for ${task}. ${combinePrompt(undefined, errors.join(" | "))}`
  );
}
