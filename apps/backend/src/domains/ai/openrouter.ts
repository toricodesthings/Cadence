import { createOpenRouter } from "@openrouter/ai-sdk-provider";

export const openrouter = (apiKey: string | undefined) => createOpenRouter({ apiKey: apiKey || "dummy" });
