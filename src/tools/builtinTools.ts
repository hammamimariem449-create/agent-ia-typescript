import fs from "node:fs";
import path from "node:path";
import { ToolDefinition } from "../types.js";

/**
 * Résout un chemin relatif en garantissant qu'il reste confiné
 * à l'intérieur du dossier workspace autorisé.
 */
export function resolveWorkspacePath(workspaceDir: string, relativePath: string): string {
  const root = path.resolve(workspaceDir);
  const candidate = path.resolve(root, relativePath);
  const rel = path.relative(root, candidate);

  if (rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel))) {
    return candidate;
  }

  throw new Error(
    `Accès refusé : le chemin "${relativePath}" sort du dossier workspace autorisé.`
  );
}

/**
 * Évalue une expression mathématique sans utiliser eval() ni Function().
 * Supporte +, -, *, /, %, ^, les parenthèses et les nombres décimaux.
 */
export function evaluateMathExpression(expression: string): number {
  const tokens = tokenizeMath(expression);
  if (tokens.length === 0) {
    throw new Error("Expression mathématique vide.");
  }

  let cursor = 0;
  const peek = (): string | undefined => tokens[cursor];
  const consume = (): string => tokens[cursor++];

  const parseExpression = (): number => {
    let left = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = consume();
      const right = parseTerm();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (peek() === "*" || peek() === "/" || peek() === "%") {
      const op = consume();
      const right = parsePower();
      if (op === "*") {
        left *= right;
      } else if (op === "/") {
        if (right === 0) {
          throw new Error("Division par zéro impossible.");
        }
        left /= right;
      } else {
        if (right === 0) {
          throw new Error("Modulo par zéro impossible.");
        }
        left %= right;
      }
    }
    return left;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    if (peek() === "^") {
      consume();
      const exponent = parsePower();
      return Math.pow(base, exponent);
    }
    return base;
  };

  const parseUnary = (): number => {
    if (peek() === "+") {
      consume();
      return parseUnary();
    }
    if (peek() === "-") {
      consume();
      return -parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    const token = peek();
    if (token === undefined) {
      throw new Error("Fin d'expression inattendue.");
    }

    if (token === "(") {
      consume();
      const value = parseExpression();
      if (consume() !== ")") {
        throw new Error("Parenthèse fermante manquante.");
      }
      return value;
    }

    if (/^\d+(?:\.\d+)?$/.test(token)) {
      consume();
      return Number(token);
    }

    throw new Error(`Jeton mathématique invalide : "${token}".`);
  };

  const result = parseExpression();
  if (cursor < tokens.length) {
    throw new Error(`Jeton inattendu en fin d'expression : "${tokens[cursor]}".`);
  }
  if (!Number.isFinite(result)) {
    throw new Error("Le résultat n'est pas un nombre fini.");
  }

  return result;
}

function tokenizeMath(input: string): string[] {
  const tokens: string[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if ("+-*/%^()".includes(ch)) {
      tokens.push(ch);
      i++;
      continue;
    }

    if (/\d|\./.test(ch)) {
      let num = "";
      let dotCount = 0;
      while (i < input.length && /[\d.]/.test(input[i])) {
        if (input[i] === ".") {
          dotCount++;
          if (dotCount > 1) {
            throw new Error(`Nombre invalide près de "${num}.".`);
          }
        }
        num += input[i];
        i++;
      }
      if (num === ".") {
        throw new Error('Jeton "." invalide.');
      }
      tokens.push(num);
      continue;
    }

    throw new Error(`Caractère non autorisé dans l'expression : "${ch}".`);
  }

  return tokens;
}

/**
 * Construit les outils standards mis à disposition de l'agent IA.
 */
export function createBuiltinTools(workspaceDir: string): ToolDefinition[] {
  fs.mkdirSync(workspaceDir, { recursive: true });

  return [
    {
      name: "get_current_datetime",
      description: "Retourne la date et l'heure actuelles du système.",
      parameters: {
        type: "object",
        properties: {},
      },
      execute: () => {
        const now = new Date();
        return JSON.stringify({
          iso: now.toISOString(),
          local: now.toLocaleString("fr-FR", {
            dateStyle: "full",
            timeStyle: "medium",
          }),
        });
      },
    },
    {
      name: "calculator",
      description:
        "Évalue une expression arithmétique sécurisée (+, -, *, /, %, ^, parenthèses).",
      parameters: {
        type: "object",
        properties: {
          expression: {
            type: "string",
            description: "L'expression mathématique à calculer, ex: (120 + 45) * 1.2",
          },
        },
        required: ["expression"],
      },
      execute: (args) => {
        const expression = String(args.expression ?? "").trim();
        const result = evaluateMathExpression(expression);
        return JSON.stringify({ expression, result });
      },
    },
    {
      name: "list_files",
      description:
        "Liste les fichiers et sous-dossiers dans le dossier workspace autorisé.",
      parameters: {
        type: "object",
        properties: {
          directory: {
            type: "string",
            description: "Sous-dossier relatif à inspecter (par défaut '.' pour la racine).",
          },
        },
      },
      execute: (args) => {
        const relativeDir = typeof args.directory === "string" && args.directory.trim()
          ? args.directory.trim()
          : ".";
        const targetDir = resolveWorkspacePath(workspaceDir, relativeDir);

        if (!fs.existsSync(targetDir)) {
          throw new Error(`Le dossier "${relativeDir}" n'existe pas.`);
        }

        const entries = fs.readdirSync(targetDir, { withFileTypes: true }).map((entry) => ({
          name: entry.name,
          type: entry.isDirectory() ? "directory" : "file",
        }));

        return JSON.stringify({ directory: relativeDir, entries });
      },
    },
    {
      name: "read_file",
      description: "Lit le contenu texte UTF-8 d'un fichier situé dans workspace/.",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Chemin relatif du fichier dans workspace/, ex: notes.txt",
          },
        },
        required: ["path"],
      },
      execute: (args) => {
        const relativePath = String(args.path ?? "").trim();
        const targetFile = resolveWorkspacePath(workspaceDir, relativePath);

        if (!fs.existsSync(targetFile)) {
          throw new Error(`Le fichier "${relativePath}" est introuvable.`);
        }

        const stat = fs.statSync(targetFile);
        if (stat.isDirectory()) {
          throw new Error(`"${relativePath}" est un dossier, pas un fichier.`);
        }

        const content = fs.readFileSync(targetFile, "utf8");
        return JSON.stringify({ path: relativePath, content });
      },
    },
    {
      name: "write_file",
      description:
        "Crée ou met à jour un fichier texte UTF-8 à l'intérieur du dossier workspace/.",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Chemin relatif du fichier à écrire, ex: rapport.md",
          },
          content: {
            type: "string",
            description: "Contenu texte complet à écrire dans le fichier.",
          },
        },
        required: ["path", "content"],
      },
      execute: (args) => {
        const relativePath = String(args.path ?? "").trim();
        const content = String(args.content ?? "");
        const targetFile = resolveWorkspacePath(workspaceDir, relativePath);

        fs.mkdirSync(path.dirname(targetFile), { recursive: true });
        fs.writeFileSync(targetFile, content, "utf8");

        return JSON.stringify({
          path: relativePath,
          bytesWritten: Buffer.byteLength(content, "utf8"),
          status: "saved",
        });
      },
    },
  ];
}
