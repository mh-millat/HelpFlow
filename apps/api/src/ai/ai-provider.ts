import { ServiceUnavailableException } from '@nestjs/common';

export type ChatUsage = { promptTokens: number; completionTokens: number };
export type ChatResult = { content: unknown; usage: ChatUsage };
type ProviderPayload = {
  data?: Array<{ embedding?: unknown }>;
  choices?: Array<{ message?: { content?: unknown } }>;
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
};

export interface AiProvider {
  readonly name: string;
  readonly chatModel: string;
  readonly embeddingModel: string;
  embed(inputs: string[]): Promise<number[][]>;
  complete(system: string, user: string): Promise<ChatResult>;
}

export class OpenAiCompatibleProvider implements AiProvider {
  readonly name = process.env.AI_PROVIDER!;
  readonly chatModel = process.env.AI_CHAT_MODEL!;
  readonly embeddingModel = process.env.AI_EMBEDDING_MODEL!;
  private readonly base = process.env.AI_API_BASE_URL!.replace(/\/$/, '');
  private readonly key = process.env.AI_API_KEY!;

  async embed(inputs: string[]): Promise<number[][]> {
    const payload = await this.post('/embeddings', { model: this.embeddingModel, input: inputs });
    if (!Array.isArray(payload.data))
      throw new ServiceUnavailableException('AI provider returned invalid embeddings.');
    const vectors: unknown[] = payload.data.map((row) => row.embedding);
    if (
      vectors.some(
        (vector: unknown) =>
          !Array.isArray(vector) ||
          vector.some((item: unknown) => typeof item !== 'number' || !Number.isFinite(item)),
      )
    ) {
      throw new ServiceUnavailableException('AI provider returned invalid embeddings.');
    }
    return vectors as number[][];
  }

  async complete(system: string, user: string): Promise<ChatResult> {
    const payload = await this.post('/chat/completions', {
      model: this.chatModel,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    });
    const choice = Array.isArray(payload.choices) ? payload.choices[0] : undefined;
    const content = choice?.message?.content;
    const usage = payload.usage ?? {};
    if (typeof content !== 'string')
      throw new ServiceUnavailableException('AI provider returned an invalid answer.');
    return {
      content,
      usage: {
        promptTokens:
          typeof usage.prompt_tokens === 'number' &&
          Number.isInteger(usage.prompt_tokens) &&
          usage.prompt_tokens >= 0
            ? usage.prompt_tokens
            : 0,
        completionTokens:
          typeof usage.completion_tokens === 'number' &&
          Number.isInteger(usage.completion_tokens) &&
          usage.completion_tokens >= 0
            ? usage.completion_tokens
            : 0,
      },
    };
  }

  private async post(path: string, body: unknown): Promise<ProviderPayload> {
    try {
      const response = await fetch(`${this.base}${path}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${this.key}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error('provider request failed');
      return (await response.json()) as ProviderPayload;
    } catch {
      throw new ServiceUnavailableException('AI provider is temporarily unavailable.');
    }
  }
}

export function configuredAiProvider(): AiProvider | undefined {
  if (
    process.env.AI_PROVIDER_APPROVED !== 'true' ||
    process.env.AI_CUSTOMER_DATA_APPROVED !== 'true' ||
    !process.env.AI_PROVIDER ||
    !process.env.AI_API_BASE_URL ||
    !process.env.AI_API_KEY ||
    !process.env.AI_CHAT_MODEL ||
    !process.env.AI_EMBEDDING_MODEL
  )
    return undefined;
  return new OpenAiCompatibleProvider();
}
