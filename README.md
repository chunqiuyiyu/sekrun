# Sekrun CLI

**sekrun** is a coding agent CLI powered by a configurable model. It runs entirely on Node.js with **zero npm dependencies** — just the standard library.

It can read, write, search, and edit files, execute shell commands, and interact with the user across multiple turns through an OpenAI-compatible Chat Completions API.

![preview](preview.webp)

## Install

```bash
npm install -g sekrun
```

After installation, the command `sekrun` is available globally.


## Configuration
Project-specific configurations can be defined in `sekrun.config.json`. This allows for persistent settings without relying solely on environment variables or command-line flags.
The file is read from the project directory (`--cwd`, or the current directory). CLI options override environment variables, which override file settings. Set `apiKeyEnv` to the name of an environment variable containing the key; keep the key itself out of the file.

**Example `sekrun.config.json`:**
```json
{
  "baseUrl": "https://my-custom-api.com/v1/chat/completions",
  "model": "my-local-model",
  "apiKeyEnv": "MY_API_KEY"
}
```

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
sekrun --base-url http://127.0.0.1:11434/v1
```

For a local server, no API key is required. The selected model must support tool calling for file and shell actions. You can also set `SEKRUN_BASE_URL` and `SEKRUN_MODEL` instead of passing flags. If your server requires authentication, set `SEKRUN_API_KEY`.
If you omit `--model` and `SEKRUN_MODEL` (and do not set `model` in `sekrun.config.json`), sekrun selects the first model returned by the local server's `/v1/models` endpoint. A local `baseUrl` may be `/v1` or the full `/v1/chat/completions` URL.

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
| `--model <name>` | local: first available; remote: deepseek-v4-flash | Model to request |
| `--verbose` | false | Print token/cache usage after each step |
| `--help` | — | Show help |

## How it works

1. The CLI sends your request to the configured model endpoint with a set of available tools.
2. The model responds with tool calls (read file, write file, search, shell, etc.).
3. Each tool call is executed locally and the result is fed back to the model.
4. The loop continues until the model produces a final answer or the step limit is reached.

## License

MIT
