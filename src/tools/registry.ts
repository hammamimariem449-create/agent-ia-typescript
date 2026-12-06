import { ToolCall, ToolDefinition } from "../types.js";

/**
 * Registre centralisant les outils disponibles pour l'agent IA.
 */
export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition>();

  constructor(initialTools: ToolDefinition[] = []) {
    for (const tool of initialTools) {
      this.register(tool);
    }
  }

  register(tool: ToolDefinition): void {
    if (this.tools.has(tool.name)) {
      throw new Error(`L'outil "${tool.name}" est déjà enregistré.`);
    }
    this.tools.set(tool.name, tool);
  }

  get(name: string): ToolDefinition | undefined {
    return this.tools.get(name);
  }

  list(): ToolDefinition[] {
    return Array.from(this.tools.values());
  }

  /**
   * Exécute un appel d'outil en capturant proprement les erreurs
   * afin que l'agent puisse observer l'échec et s'adapter.
   */
  async execute(toolCall: ToolCall): Promise<string> {
    const tool = this.tools.get(toolCall.name);
    if (!tool) {
      return `Erreur : outil inconnu "${toolCall.name}".`;
    }

    const required = tool.parameters.required ?? [];
    for (const field of required) {
      if (toolCall.arguments[field] === undefined || toolCall.arguments[field] === null) {
        return `Erreur de validation : le paramètre requis "${field}" est manquant pour "${toolCall.name}".`;
      }
    }

    try {
      const output = await tool.execute(toolCall.arguments);
      return output;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return `Erreur lors de l'exécution de "${toolCall.name}" : ${message}`;
    }
  }
}
