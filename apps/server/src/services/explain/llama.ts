/**
 * Local LLM explainer with node-llama-cpp (T092; research R4, FR-017). Runs entirely in this
 * process: no network. The model is loaded lazily on the first request and kept; each request
 * gets a fresh context, generation is capped in tokens and streamed. Requests run one at a time.
 */
import type { Llama, LlamaModel } from 'node-llama-cpp';
import type { Explainer } from './types.js';

export function createLlamaExplainer(opts: {
  modelId: string;
  /** Path of the verified model file, or undefined while it is not installed. */
  modelPath: () => string | undefined;
  contextSize?: number;
}): Explainer {
  let llama: Promise<Llama> | undefined;
  let loaded: { path: string; model: Promise<LlamaModel> } | undefined;
  let queue: Promise<unknown> = Promise.resolve();

  async function model(path: string): Promise<LlamaModel> {
    if (loaded?.path !== path) {
      const previous = loaded;
      llama ??= import('node-llama-cpp').then((m) =>
        // Prebuilt binaries only: never download or compile anything at runtime.
        m.getLlama({ gpu: 'auto', build: 'never', progressLogs: false }),
      );
      loaded = { path, model: llama.then((l) => l.loadModel({ modelPath: path })) };
      if (previous) void previous.model.then((m) => m.dispose()).catch(() => undefined);
    }
    return loaded.model;
  }

  async function run(
    prompt: Parameters<Explainer['explain']>[0],
    onDelta: (text: string) => void,
    signal?: AbortSignal,
  ): Promise<string> {
    const path = opts.modelPath();
    if (!path) throw new Error('explanation model is not installed');
    const { LlamaChatSession } = await import('node-llama-cpp');
    const m = await model(path);
    const context = await m.createContext({ contextSize: opts.contextSize ?? 2048 });
    try {
      const session = new LlamaChatSession({
        contextSequence: context.getSequence(),
        systemPrompt: prompt.system,
      });
      const text = await session.prompt(prompt.user, {
        maxTokens: prompt.maxTokens,
        temperature: 0.3,
        ...(signal ? { signal, stopOnAbortSignal: true } : {}),
        onTextChunk: onDelta,
      });
      return text.trim();
    } finally {
      await context.dispose();
    }
  }

  return {
    modelId: opts.modelId,
    explain(prompt, onDelta, signal) {
      const result = queue.then(() => run(prompt, onDelta, signal));
      queue = result.catch(() => undefined);
      return result;
    },
  };
}
