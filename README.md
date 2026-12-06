# Agent IA TypeScript (prêt pour VS Code)

Projet complet d'**agent IA** avec boucle **ReAct / Tool-Calling** écrit en **TypeScript**, configuré pour être **compilé, exécuté et débogué directement dans VS Code**.

## Fonctionnalités

- **Boucle d'agent autonome (`src/agent.ts`)** : enchaîne réflexion, appels d'outils, observations et mémoire conversationnelle jusqu'à la réponse finale.
- **Outils intégrés sécurisés (`src/tools/builtinTools.ts`)** :
  - `list_files`, `read_file`, `write_file` (confinés dans le dossier `workspace/` via protection contre le path traversal)
  - `calculator` (parseur arithmétique sécurisé sans `eval`)
  - `get_current_datetime`
- **Deux fournisseurs LLM (`src/providers/`)** :
  - `OpenAICompatibleProvider` : compatible **OpenAI**, **Google Gemini** (endpoint OpenAI), **Ollama** (local), **Groq**, **OpenRouter**, etc.
  - `DemoProvider` : mode hors-ligne sans clé API pour compiler, tester et déboguer immédiatement.
- **Intégration VS Code (`.vscode/`)** :
  - `tasks.json` : compilation via `Ctrl+Shift+B` (`npm: build`), mode watch et tests.
  - `launch.json` : lancement et débogage pas-à-pas (`F5`) avec source maps.

## Structure du projet

```text
agent-ia-vscode/
├── .vscode/
│   ├── extensions.json
│   ├── launch.json
│   └── tasks.json
├── src/
│   ├── providers/
│   │   ├── demoProvider.ts
│   │   └── openaiCompatible.ts
│   ├── tools/
│   │   ├── builtinTools.ts
│   │   └── registry.ts
│   ├── agent.ts
│   ├── env.ts
│   ├── index.ts
│   └── types.ts
├── tests/
│   └── agent.test.ts
├── workspace/
│   └── notes.txt
├── .env.example
├── package.json
└── tsconfig.json
```

## Installation et compilation dans VS Code

1. Ouvrez le dossier `agent-ia-vscode` dans **VS Code** (`Fichier > Ouvrir le dossier...`).
2. Ouvrez le terminal intégré (`Ctrl+ù` ou `Ctrl+\``) et installez les dépendances :
   ```bash
   npm install
   ```
3. **Compiler le projet** :
   - Dans VS Code : appuyez sur `Ctrl+Shift+B` (exécute la tâche `npm: build` -> génère `dist/`).
   - Ou en ligne de commande : `npm run build`
4. **Exécuter ou déboguer dans VS Code** :
   - Appuyez sur `F5` (onglet **Exécuter et déboguer**) et choisissez :
     - **Lancer l'Agent IA (Démo hors-ligne)**
     - **Lancer l'Agent IA (Interactif)**
     - **Exécuter les tests (Debug)**
5. **Lancer les tests** :
   ```bash
   npm test
   ```

## Connecter un vrai LLM (optionnel)

Copiez `.env.example` vers `.env` et renseignez votre clé API :

```env
# Exemple Google Gemini
LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
LLM_API_KEY=votre_cle_api
LLM_MODEL=gemini-2.5-flash
```

Ou avec **Ollama** en local :

```env
LLM_BASE_URL=http://localhost:11434/v1
LLM_API_KEY=ollama
LLM_MODEL=llama3.2
```
