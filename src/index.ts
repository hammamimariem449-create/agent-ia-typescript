import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { Agent } from "./agent.js";
import { loadEnvFile } from "./env.js";
import { DemoProvider } from "./providers/demoProvider.js";
import { OpenAICompatibleProvider } from "./providers/openaiCompatible.js";
import { createBuiltinTools } from "./tools/builtinTools.js";
import { ToolRegistry } from "./tools/registry.js";
import { AgentEvent, LLMProvider } from "./types.js";

interface CliArgs {
  demo: boolean;
  prompt?: string;
}

function parseCliArgs(argv: string[]): CliArgs {
  let demo = false;
  let prompt: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--demo") {
      demo = true;
    } else if (arg === "--prompt" && i + 1 < argv.length) {
      prompt = argv[++i];
    }
  }

  return { demo, prompt };
}

function createProvider(forceDemo: boolean): LLMProvider {
  const apiKey = process.env.LLM_API_KEY?.trim() ?? "";
  if (forceDemo || !apiKey) {
    return new DemoProvider();
  }

  return new OpenAICompatibleProvider({
    baseUrl: process.env.LLM_BASE_URL?.trim() || "https://api.openai.com/v1",
    apiKey,
    model: process.env.LLM_MODEL?.trim() || "gpt-4o-mini",
  });
}

function logAgentEvent(event: AgentEvent): void {
  switch (event.type) {
    case "thinking":
      console.log(`\n[Étape ${event.step}] Réflexion de l'agent...`);
      break;
    case "tool_call":
      console.log(
        `  -> Outil appelé : ${event.toolCall.name}(${JSON.stringify(event.toolCall.arguments)})`
      );
      break;
    case "tool_result":
      console.log(`  <- Résultat (${event.observation.name}) : ${event.observation.output}`);
      break;
    case "answer":
      console.log(`\nAssistant :\n${event.content}\n`);
      break;
  }
}

async function main(): Promise<void> {
  loadEnvFile();

  const args = parseCliArgs(process.argv.slice(2));
  const workspaceDir = path.resolve(process.cwd(), "workspace");
  const provider = createProvider(args.demo);
  const registry = new ToolRegistry(createBuiltinTools(workspaceDir));

  const agent = new Agent({
    provider,
    tools: registry,
    onEvent: logAgentEvent,
  });

  console.log("====================================================");
  console.log("  Agent IA TypeScript (VS Code Ready)");
  console.log(`  Provider : ${provider.name}`);
  console.log(`  Workspace: ${workspaceDir}`);
  console.log(`  Outils   : ${registry.list().map((t) => t.name).join(", ")}`);
  console.log("====================================================");

  if (args.prompt) {
    await agent.run(args.prompt);
    return;
  }

  const rl = readline.createInterface({ input, output });
  console.log('Tapez votre question ("/reset" pour vider la mémoire, "exit" pour quitter).\n');

  try {
    while (true) {
      const line = (await rl.question("Vous > ")).trim();
      if (!line) {
        continue;
      }
      if (line.toLowerCase() === "exit" || line.toLowerCase() === "quit") {
        break;
      }
      if (line === "/reset") {
        agent.resetMemory();
        console.log("Mémoire conversationnelle réinitialisée.\n");
        continue;
      }

      try {
        await agent.run(line);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`Erreur : ${message}\n`);
      }
    }
  } finally {
    rl.close();
  }
}

main().catch((error) => {
  console.error("Erreur fatale :", error);
  process.exitCode = 1;
});
