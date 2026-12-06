import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { Agent } from "../src/agent.js";
import { DemoProvider } from "../src/providers/demoProvider.js";
import {
  createBuiltinTools,
  evaluateMathExpression,
  resolveWorkspacePath,
} from "../src/tools/builtinTools.js";
import { ToolRegistry } from "../src/tools/registry.js";
import { LLMProvider, LLMResponse, Message, ToolDefinition } from "../src/types.js";

test("evaluateMathExpression évalue les expressions avec priorité des opérateurs", () => {
  assert.equal(evaluateMathExpression("2 + 3 * 4"), 14);
  assert.equal(evaluateMathExpression("(2 + 3) * 4"), 20);
  assert.equal(evaluateMathExpression("2 ^ 3 + 1"), 9);
  assert.equal(evaluateMathExpression("-5 + 12.5"), 7.5);
});

test("evaluateMathExpression rejette la division par zéro et les caractères invalides", () => {
  assert.throws(() => evaluateMathExpression("10 / 0"), /zéro/i);
  assert.throws(() => evaluateMathExpression("process.exit(1)"), /non autorisé/i);
});

test("resolveWorkspacePath empêche de sortir du dossier workspace", () => {
  const root = path.resolve(os.tmpdir(), "agent-ia-sandbox-test");
  const inside = resolveWorkspacePath(root, "sous-dossier/notes.txt");
  assert.equal(inside, path.resolve(root, "sous-dossier/notes.txt"));

  assert.throws(() => resolveWorkspacePath(root, "../secret.txt"), /Accès refusé/i);
});

test("ToolRegistry valide les paramètres requis et capture les erreurs", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-tools-"));
  try {
    const registry = new ToolRegistry(createBuiltinTools(tempDir));

    const missingArg = await registry.execute({
      id: "call_1",
      name: "read_file",
      arguments: {},
    });
    assert.match(missingArg, /paramètre requis "path"/i);

    const unknownTool = await registry.execute({
      id: "call_2",
      name: "non_existent",
      arguments: {},
    });
    assert.match(unknownTool, /outil inconnu/i);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Agent exécute une boucle multi-étapes complète avec DemoProvider", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-demo-"));
  try {
    fs.writeFileSync(
      path.join(tempDir, "notes.txt"),
      "Serveur: 30 EUR\nBase de données: 20.5 EUR\n",
      "utf8"
    );

    const registry = new ToolRegistry(createBuiltinTools(tempDir));
    const agent = new Agent({
      provider: new DemoProvider(),
      tools: registry,
    });

    const result = await agent.run(
      "Liste les fichiers du workspace, lis notes.txt et calcule le budget total."
    );

    assert.equal(result.steps.length, 3);
    assert.equal(result.steps[0].toolCalls[0].name, "list_files");
    assert.equal(result.steps[1].toolCalls[0].name, "read_file");
    assert.equal(result.steps[2].toolCalls[0].name, "calculator");
    assert.match(result.answer, /50\.5/);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Agent gère l'écriture/lecture de fichier avec un provider mocké", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agent-mock-"));
  try {
    const registry = new ToolRegistry(createBuiltinTools(tempDir));

    let turn = 0;
    const mockProvider: LLMProvider = {
      name: "MockProvider",
      async chat(_messages: Message[], _tools: ToolDefinition[]): Promise<LLMResponse> {
        turn++;
        if (turn === 1) {
          return {
            content: "J'écris un fichier de test.",
            toolCalls: [
              {
                id: "t1",
                name: "write_file",
                arguments: { path: "rapport.txt", content: "OK-42" },
              },
            ],
          };
        }
        if (turn === 2) {
          return {
            content: "Je vérifie le fichier écrit.",
            toolCalls: [
              {
                id: "t2",
                name: "read_file",
                arguments: { path: "rapport.txt" },
              },
            ],
          };
        }
        return {
          content: "Le fichier rapport.txt a bien été créé avec le contenu OK-42.",
        };
      },
    };

    const agent = new Agent({ provider: mockProvider, tools: registry });
    const result = await agent.run("Crée un rapport.");

    assert.equal(result.steps.length, 2);
    assert.match(result.answer, /OK-42/);
    assert.equal(fs.readFileSync(path.join(tempDir, "rapport.txt"), "utf8"), "OK-42");
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
