# Sekrun CLI

**sekrun** is a coding agent CLI powered by a configurable model. It runs entirely on Node.js with **zero npm dependencies** — just the standard library.

It can read, write, search, and edit files, execute shell commands, and interact with the user across multiple turns through an OpenAI-compatible Chat Completions API.

![preview](preview.webp)

## Install

```bash
npm install -g sekrun
```

After installation, the command `sekrun` is available globally.

## Requirements

- **Node.js** >= 18 (native `fetch` support required)
- A **DeepSeek API key**, or a local server offering an OpenAI-compatible Chat Completions endpoint with tool calling

## Quick start

```bash
# Set your API key
export DEEPSEEK_API_KEY=sk-your-key-here

# Run a one-shot task
sekrun "implement a fizzbuzz function in Python"

# Or start an interactive REPL session
sekrun
```

### Local model

Start your local model server, then pass its Chat Completions endpoint and model name:

```bash
sekrun --base-url http://127.0.0.1:11434/v1/chat/completions --model your-model
```

For a local server, no API key is required. The selected model must support tool calling for file and shell actions. You can also set `SEKRUN_BASE_URL` and `SEKRUN_MODEL` instead of passing flags. If your server requires authentication, set `SEKRUN_API_KEY`.

In the interactive prompt, enter `commit` or `/commit` to stage all current changes with `git add -A`, generate a commit message from the diff, and commit them.

### Options

| Option | Default | Description |
|---|---|---|
| `--cwd <path>` | current directory | Project root directory |
| `--max-output <n>` | 8192 | Truncate tool output to n bytes |
| `--max-tool-history <n>` | 4096 | Keep at most n bytes of each tool result in conversation history |
| `--max-history-messages <n>` | 40 | Compact older history above n messages |
| `--max-steps <n>` | 80 | Max agent steps per user message |
| `--show-thinking` | false | Show model reasoning output; `/thinking` toggles it in the REPL |
| `--base-url <url>` | DeepSeek API | Chat Completions endpoint URL |
| `--model <name>` | deepseek-v4-flash | Model to request |
| `--verbose` | false | Print token/cache usage after each step |
| `--help` | — | Show help |

## How it works

1. The CLI sends your request to the configured model endpoint with a set of available tools.
2. The model responds with tool calls (read file, write file, search, shell, etc.).
3. Each tool call is executed locally and the result is fed back to the model.
4. The loop continues until the model produces a final answer or the step limit is reached.

## License

MIT
