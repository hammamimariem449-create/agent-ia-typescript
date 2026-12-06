import { LLMProvider, LLMResponse, Message, ToolDefinition } from "../types.js";

/**
 * Fournisseur de démonstration hors-ligne.
 * Simule la réflexion multi-étapes et l'appel d'outils sans clé API,
 * permettant de tester et déboguer toute l'architecture dans VS Code.
 */
export class DemoProvider implements LLMProvider {
  readonly name = "DemoProvider (hors-ligne)";

  async chat(messages: Message[], tools: ToolDefinition[]): Promise<LLMResponse> {
    const available = new Set(tools.map((t) => t.name));
    const lastUserIndex = findLastIndex(messages, (m) => m.role === "user");
    const userPrompt = lastUserIndex >= 0 ? messages[lastUserIndex].content : "";
    const turnMessages = lastUserIndex >= 0 ? messages.slice(lastUserIndex + 1) : [];

    const toolMessages = turnMessages.filter((m) => m.role === "tool");
    const calledTools = new Set(toolMessages.map((m) => m.name ?? ""));
    const lowerPrompt = userPrompt.toLowerCase();

    // 1. Lister les fichiers si demandé et pas encore exécuté dans ce tour
    if (
      available.has("list_files") &&
      !calledTools.has("list_files") &&
      (lowerPrompt.includes("liste") ||
        lowerPrompt.includes("fichiers") ||
        lowerPrompt.includes("workspace"))
    ) {
      return {
        content: "Je commence par lister les fichiers présents dans le workspace.",
        toolCalls: [
          {
            id: `demo_call_${toolMessages.length + 1}`,
            name: "list_files",
            arguments: { directory: "." },
          },
        ],
      };
    }

    // 2. Lire un fichier mentionné (ou notes.txt par défaut)
    const fileMatch = userPrompt.match(/([a-zA-Z0-9_.-]+\.(?:txt|md|json))/i);
    if (
      available.has("read_file") &&
      !calledTools.has("read_file") &&
      (fileMatch !== null || lowerPrompt.includes("lis "))
    ) {
      const targetPath = fileMatch?.[1] ?? "notes.txt";
      return {
        content: `Je vais maintenant lire le fichier "${targetPath}".`,
        toolCalls: [
          {
            id: `demo_call_${toolMessages.length + 1}`,
            name: "read_file",
            arguments: { path: targetPath },
          },
        ],
      };
    }

    // 3. Date / heure actuelle si demandée
    if (
      available.has("get_current_datetime") &&
      !calledTools.has("get_current_datetime") &&
      (lowerPrompt.includes("heure") || lowerPrompt.includes("date"))
    ) {
      return {
        content: "Je récupère la date et l'heure actuelles.",
        toolCalls: [
          {
            id: `demo_call_${toolMessages.length + 1}`,
            name: "get_current_datetime",
            arguments: {},
          },
        ],
      };
    }

    // 4. Calcul arithmétique depuis le prompt ou depuis le contenu du fichier lu
    if (available.has("calculator") && !calledTools.has("calculator")) {
      const exprFromPrompt = extractMathExpression(userPrompt);
      if (exprFromPrompt) {
        return {
          content: `J'utilise la calculatrice pour évaluer "${exprFromPrompt}".`,
          toolCalls: [
            {
              id: `demo_call_${toolMessages.length + 1}`,
              name: "calculator",
              arguments: { expression: exprFromPrompt },
            },
          ],
        };
      }

      if (lowerPrompt.includes("budget") || lowerPrompt.includes("total") || lowerPrompt.includes("calcul")) {
        const readResult = toolMessages.find((m) => m.name === "read_file");
        if (readResult) {
          const sumExpr = buildSumExpressionFromText(readResult.content);
          if (sumExpr) {
            return {
              content: "J'additionne les montants trouvés dans le document.",
              toolCalls: [
                {
                  id: `demo_call_${toolMessages.length + 1}`,
                  name: "calculator",
                  arguments: { expression: sumExpr },
                },
              ],
            };
          }
        }
      }
    }

    // 5. Écrire un fichier si explicitement demandé
    if (
      available.has("write_file") &&
      !calledTools.has("write_file") &&
      (lowerPrompt.includes("écris") || lowerPrompt.includes("ecris") || lowerPrompt.includes("crée"))
    ) {
      const target = fileMatch?.[1] ?? "resume.txt";
      const summary = buildSynthesis(userPrompt, toolMessages);
      return {
        content: `J'enregistre le résultat dans "${target}".`,
        toolCalls: [
          {
            id: `demo_call_${toolMessages.length + 1}`,
            name: "write_file",
            arguments: { path: target, content: summary },
          },
        ],
      };
    }

    // 6. Réponse finale basée sur les observations collectées
    if (toolMessages.length > 0) {
      return {
        content: buildSynthesis(userPrompt, toolMessages),
        finishReason: "stop",
      };
    }

    return {
      content: [
        "Mode Démo hors-ligne actif (aucune clé API configurée).",
        "Essayez une commande utilisant mes outils, par exemple :",
        '- "Liste les fichiers du workspace et lis notes.txt"',
        '- "Calcule (150 + 75) * 1.2"',
        '- "Quelle est la date et l\'heure actuelles ?"',
        "Pour connecter un vrai LLM (OpenAI, Gemini ou Ollama), configurez le fichier .env.",
      ].join("\n"),
      finishReason: "stop",
    };
  }
}

function findLastIndex<T>(items: T[], predicate: (item: T) => boolean): number {
  for (let i = items.length - 1; i >= 0; i--) {
    if (predicate(items[i])) {
      return i;
    }
  }
  return -1;
}

function extractMathExpression(prompt: string): string | null {
  const match = prompt.match(/([(\d][\d\s.+\-*/%^()]{1,}[\d)])/);
  if (!match) {
    return null;
  }
  const candidate = match[1].trim();
  return /[+\-*/%^]/.test(candidate) ? candidate : null;
}

function buildSumExpressionFromText(rawToolOutput: string): string | null {
  let text = rawToolOutput;
  try {
    const parsed = JSON.parse(rawToolOutput) as { content?: string };
    if (typeof parsed.content === "string") {
      text = parsed.content;
    }
  } catch {
    // Utiliser le texte brut si ce n'est pas du JSON
  }

  const matches = Array.from(text.matchAll(/(\d+(?:\.\d+)?)\s*(?:€|EUR|\$)/gi)).map(
    (m) => m[1]
  );
  if (matches.length === 0) {
    return null;
  }
  return matches.join(" + ");
}

function buildSynthesis(_prompt: string, observations: Message[]): string {
  const lines: string[] = ["Voici le résumé des actions effectuées :"];

  for (const obs of observations) {
    try {
      const parsed = JSON.parse(obs.content) as Record<string, unknown>;
      if (obs.name === "list_files" && Array.isArray(parsed.entries)) {
        const names = parsed.entries
          .map((e) => {
            const entry = e as { name: string; type: string };
            return `${entry.name} (${entry.type})`;
          })
          .join(", ");
        lines.push(`- Fichiers dans workspace : ${names || "aucun"}`);
      } else if (obs.name === "read_file") {
        lines.push(`- Contenu de ${String(parsed.path)} :\n${String(parsed.content).trim()}`);
      } else if (obs.name === "calculator") {
        lines.push(`- Calcul : ${String(parsed.expression)} = ${String(parsed.result)}`);
      } else if (obs.name === "get_current_datetime") {
        lines.push(`- Date/heure actuelle : ${String(parsed.local)}`);
      } else if (obs.name === "write_file") {
        lines.push(`- Fichier écrit : ${String(parsed.path)} (${String(parsed.bytesWritten)} octets)`);
      } else {
        lines.push(`- ${obs.name ?? "outil"} : ${obs.content}`);
      }
    } catch {
      lines.push(`- ${obs.name ?? "outil"} : ${obs.content}`);
    }
  }

  return lines.join("\n");
}
