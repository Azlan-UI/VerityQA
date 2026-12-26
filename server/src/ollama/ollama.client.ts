import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CircuitBreaker, CircuitOpenError } from '../common/circuit-breaker';
import { isObject } from '../common/evidence-cleaner';
import { RedisService } from '../common/redis/redis.service';

/** A problem with the model whose message is safe to show. */
export class OllamaError extends Error {}

const STATUS_TIMEOUT_MS = 3000;
const MAX_ANSWER_CHARS = 200_000;
/** Where the worker tells the API whether its own Ollama is ready. */
export const WORKER_AI_KEY = 'worker-ai-status';
const NO_WORKER = 'No computer that runs the AI model is connected right now.';

export interface AiStatus {
  /** Whether Ollama answers and has the model. */
  ready: boolean;
  model: string;
  problem: string | null;
}

export interface ChatRequest {
  system: string;
  user: string;
  /** A JSON schema that the answer has to follow. */
  schema: object;
  contextTokens: number;
  maxTokens: number;
  signal: AbortSignal;
}

/** Talks to the local Ollama server. Nothing is sent to an outside service. */
@Injectable()
export class OllamaClient {
  private readonly baseUrl: string;
  private readonly breaker = new CircuitBreaker(3, 10_000);
  /** The API and Ollama are on different computers. */
  private readonly isRemote: boolean;
  readonly model: string;

  constructor(
    config: ConfigService,
    private readonly redis: RedisService,
  ) {
    this.isRemote = config.get('AI_ON_WORKER') === 'true';
    this.baseUrl = (
      config.get<string>('OLLAMA_BASE_URL') || 'http://localhost:11434'
    ).replace(/\/+$/, '');
    this.model = config.get<string>('OLLAMA_MODEL') || 'qwen3.5:4b';
  }

  /** For the API, which does not talk to the model itself. */
  async status(): Promise<AiStatus> {
    if (!this.isRemote) return this.check();
    const saved = await this.redis.try((redis) => redis.get(WORKER_AI_KEY));
    return saved
      ? (JSON.parse(saved) as AiStatus)
      : { ready: false, model: this.model, problem: NO_WORKER };
  }

  /** Asks the Ollama server of this computer. */
  async check(): Promise<AiStatus> {
    const problem = await this.findProblem();
    return { ready: problem === null, model: this.model, problem };
  }

  /** Returns the answer's text. Streams, so a cancelled run stops at once. */
  async chat(request: ChatRequest): Promise<string> {
    const response = await this.send('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: request.signal,
      body: JSON.stringify({
        model: this.model,
        messages: [
          { role: 'system', content: request.system },
          { role: 'user', content: request.user },
        ],
        format: request.schema,
        stream: true,
        // Long reasoning would use up the small context.
        think: false,
        options: {
          num_ctx: request.contextTokens,
          num_predict: request.maxTokens,
          temperature: 0.2,
        },
      }),
    });
    if (response.status === 404) throw new OllamaError(this.notInstalled());
    if (!response.ok || !response.body) {
      throw new Error(`Ollama answered with HTTP ${response.status}`);
    }

    let answer = '';
    let buffer = '';
    const decoder = new TextDecoder();
    const readLine = (line: string) => {
      if (!line.trim()) return;
      const part: unknown = JSON.parse(line);
      if (!isObject(part)) return;
      if (typeof part.error === 'string') {
        throw new Error(`Ollama failed: ${part.error}`);
      }
      if (isObject(part.message) && typeof part.message.content === 'string') {
        answer += part.message.content;
      }
    };
    for await (const chunk of response.body) {
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      lines.forEach(readLine);
      if (answer.length > MAX_ANSWER_CHARS) {
        throw new Error('The answer is too long');
      }
    }
    readLine(buffer);
    return answer;
  }

  private async findProblem(): Promise<string | null> {
    try {
      const response = await this.send('/api/tags', {
        signal: AbortSignal.timeout(STATUS_TIMEOUT_MS),
      });
      const body: unknown = await response.json();
      const models =
        isObject(body) && Array.isArray(body.models) ? body.models : [];
      const wanted = this.model.includes(':')
        ? this.model
        : `${this.model}:latest`;
      return models.some((item) => isObject(item) && item.name === wanted)
        ? null
        : this.notInstalled();
    } catch {
      return 'Ollama is not running on the server.';
    }
  }

  private async send(path: string, init: RequestInit): Promise<Response> {
    try {
      // A cancelled run says nothing about Ollama; no answer in time does.
      return await this.breaker.run(
        () => fetch(this.baseUrl + path, init),
        (error) =>
          !init.signal?.aborted ||
          (error instanceof Error && error.name === 'TimeoutError'),
      );
    } catch (error) {
      if (init.signal?.aborted && !(error instanceof CircuitOpenError)) {
        throw error;
      }
      throw new OllamaError('Ollama is not running on the server.');
    }
  }

  private notInstalled(): string {
    return `The AI model is not installed. Run "ollama pull ${this.model}" on the server.`;
  }
}
