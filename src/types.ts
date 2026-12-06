export type Role = "system" | "user" | "assistant" | "tool";

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface Message {
  role: Role;
  content: string;
  toolCalls?: ToolCall[];
  toolCallId?: string;
  name?: string;
}

export interface ToolPropertySchema {
  type: "string" | "number" | "boolean";
  description: string;
}

export interface ToolParameterSchema {
  type: "object";
  properties: Record<string, ToolPropertySchema>;
  required?: string[];
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: ToolParameterSchema;
  execute: (args: Record<string, unknown>) => Promise<string> | string;
}

export interface LLMResponse {
  content: string;
  toolCalls?: ToolCall[];
  finishReason?: string;
}

export interface LLMProvider {
  readonly name: string;
  chat(messages: Message[], tools: ToolDefinition[]): Promise<LLMResponse>;
}

export interface ToolObservation {
  toolCallId: string;
  name: string;
  output: string;
}

export interface AgentStepLog {
  step: number;
  thought: string;
  toolCalls: ToolCall[];
  observations: ToolObservation[];
}

export interface AgentResult {
  answer: string;
  steps: AgentStepLog[];
  messages: Message[];
}

export type AgentEvent =
  | { type: "thinking"; step: number }
  | { type: "tool_call"; step: number; toolCall: ToolCall }
  | { type: "tool_result"; step: number; observation: ToolObservation }
  | { type: "answer"; step: number; content: string };
