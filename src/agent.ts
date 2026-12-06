import { ToolRegistry } from "./tools/registry.js";
import {
  AgentEvent,
  AgentResult,
  AgentStepLog,
  LLMProvider,
  Message,
  ToolObservation,
} from "./types.js";

export interface AgentOptions {
  provider: LLMProvider;
  tools: ToolRegistry;
  systemPrompt?: string;
  maxSteps?: number;
  onEvent?: (event: AgentEvent) => void;
}

const DEFAULT_SYSTEM_PROMPT = [
  "Tu es un assistant IA autonome et précis.",
  "Tu disposes d'outils pour inspecter les fichiers du workspace, calculer des expressions et consulter l'heure.",
  "Utilise les outils dès que nécessaire avant de répondre, et appuie-toi uniquement sur les observations obtenues.",
  "Réponds clairement en français.",
].join(" ");

/**
 * Agent IA implémentant une boucle ReAct / Tool-Calling avec mémoire conversationnelle.
 */
export class Agent {
  private readonly provider: LLMProvider;
  private readonly tools: ToolRegistry;
  private readonly maxSteps: number;
  private readonly onEvent?: (event: AgentEvent) => void;
  private readonly history: Message[];

  constructor(options: AgentOptions) {
    this.provider = options.provider;
    this.tools = options.tools;
    this.maxSteps = options.maxSteps ?? 8;
    this.onEvent = options.onEvent;
    this.history = [
      {
        role: "system",
        content: options.systemPrompt ?? DEFAULT_SYSTEM_PROMPT,
      },
    ];
  }

  getMessages(): readonly Message[] {
    return this.history;
  }

  resetMemory(): void {
    const systemMessage = this.history[0];
    this.history.length = 0;
    this.history.push(systemMessage);
  }

  async run(userInput: string): Promise<AgentResult> {
    this.history.push({ role: "user", content: userInput });
    const steps: AgentStepLog[] = [];
    const registeredTools = this.tools.list();

    for (let step = 1; step <= this.maxSteps; step++) {
      this.onEvent?.({ type: "thinking", step });

      const response = await this.provider.chat(this.history, registeredTools);
      const toolCalls = response.toolCalls ?? [];

      this.history.push({
        role: "assistant",
        content: response.content,
        toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      });

      if (toolCalls.length === 0) {
        const answer = response.content.trim();
        this.onEvent?.({ type: "answer", step, content: answer });
        return {
          answer,
          steps,
          messages: [...this.history],
        };
      }

      const observations: ToolObservation[] = [];
      for (const toolCall of toolCalls) {
        this.onEvent?.({ type: "tool_call", step, toolCall });
        const output = await this.tools.execute(toolCall);
        const observation: ToolObservation = {
          toolCallId: toolCall.id,
          name: toolCall.name,
          output,
        };
        observations.push(observation);
        this.onEvent?.({ type: "tool_result", step, observation });

        this.history.push({
          role: "tool",
          toolCallId: toolCall.id,
          name: toolCall.name,
          content: output,
        });
      }

      steps.push({
        step,
        thought: response.content,
        toolCalls,
        observations,
      });
    }

    const fallback = `Limite de ${this.maxSteps} étapes atteinte sans réponse finale.`;
    this.onEvent?.({ type: "answer", step: this.maxSteps, content: fallback });
    return {
      answer: fallback,
      steps,
      messages: [...this.history],
    };
  }
}
