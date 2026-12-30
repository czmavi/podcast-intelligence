import { answerGenerationApiKey, type Config } from "../shared/config.ts";
import { type AnswerGenerationProvider, OpenAiCompatibleAnswerProvider } from "./answer.ts";

export const openAiAnswerModels = [
  { id: "gpt-6.3-astra", label: "GPT-6.3 Astra", minimumReasoningEffort: "low" },
  { id: "gpt-6.2-sol", label: "GPT-6.2 Sol", minimumReasoningEffort: "low" },
  { id: "gpt-6.1-terra", label: "GPT-6.1 Terra", minimumReasoningEffort: "none" },
  { id: "gpt-6-luna", label: "GPT-6 Luna", minimumReasoningEffort: "none" },
  { id: "gpt-6.2-astra", label: "GPT-6.2 Astra", minimumReasoningEffort: "low" },
  { id: "gpt-6.1-sol", label: "GPT-6.1 Sol", minimumReasoningEffort: "low" },
  { id: "gpt-6-astra", label: "GPT-6 Astra", minimumReasoningEffort: "low" },
  { id: "gpt-6-sol", label: "GPT-6 Sol", minimumReasoningEffort: "none" },
  { id: "gpt-5.6-sol", label: "GPT-5.6 Sol", minimumReasoningEffort: "none" },
  { id: "gpt-5.6-terra", label: "GPT-5.6 Terra", minimumReasoningEffort: "none" },
  { id: "gpt-5.6-luna", label: "GPT-5.6 Luna", minimumReasoningEffort: "none" },
] as const;

export const answerProviderIds = [
  "thinking-cap",
  ...openAiAnswerModels.map((model) => model.id),
] as const;
export type AnswerProviderId = typeof answerProviderIds[number];

export function createAnswerProviders(config: Config, fetcher: typeof fetch = fetch) {
  const providers = new Map<AnswerProviderId, AnswerGenerationProvider | null>();
  const localApiKey = answerGenerationApiKey(config);
  providers.set(
    "thinking-cap",
    config.ANSWER_GENERATION_PROVIDER === "openai-compatible" &&
      config.ANSWER_GENERATION_BASE_URL
      ? new OpenAiCompatibleAnswerProvider({
        baseUrl: config.ANSWER_GENERATION_BASE_URL,
        model: config.ANSWER_GENERATION_MODEL,
        ...(localApiKey ? { apiKey: localApiKey } : {}),
        timeoutMs: config.ANSWER_GENERATION_TIMEOUT_MS,
        maxTokens: config.ANSWER_GENERATION_MAX_TOKENS,
        reasoningEffort: config.ANSWER_GENERATION_REASONING_EFFORT,
        thinkingTokenBudget: config.ANSWER_GENERATION_THINKING_TOKEN_BUDGET,
        responseStyle: "quotes",
        protocol: "vllm",
      }, fetcher)
      : null,
  );
  for (const entry of openAiAnswerModels) {
    // Zachování původní konfigurace starší volby; nové volby mají vlastní pevné API ID.
    const model = entry.id === "gpt-5.6-luna" ? config.OPENAI_ANSWER_MODEL : entry.id;
    const minimumReasoningEffort = openAiAnswerModels.find((item) => item.id === model)
      ?.minimumReasoningEffort ?? "none";
    providers.set(
      entry.id,
      config.OPENAI_API_KEY
        ? new OpenAiCompatibleAnswerProvider({
          baseUrl: "https://api.openai.com/v1",
          model,
          apiKey: config.OPENAI_API_KEY,
          timeoutMs: config.OPENAI_ANSWER_TIMEOUT_MS,
          maxTokens: config.OPENAI_ANSWER_MAX_TOKENS,
          reasoningEffort: config.OPENAI_ANSWER_REASONING_EFFORT === "none"
            ? minimumReasoningEffort
            : config.OPENAI_ANSWER_REASONING_EFFORT,
          minimumReasoningEffort,
          thinkingTokenBudget: 0,
          protocol: "openai",
        }, fetcher)
        : null,
    );
  }
  return providers;
}
