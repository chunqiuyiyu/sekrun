import { readFileSync } from 'node:fs';
import process from 'node:process';
import { loadProjectConfig } from './config.js';
import { chatCompletionsUrl, discoverLocalModel } from './models.js';
import { Agent } from './agent.js';
import { Client } from './deepseek.js';
import { runRepl, runWithStepContinuation } from './repl.js';
import { enforceUpdate, getUpdateStatus, runUpdate } from './update.js';

const currentVersion = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf-8'),
).version;

const usageText = `sekrun v${currentVersion} - coding agent CLI

Usage:
  sekrun [options]              Start interactive REPL
  sekrun [options] "prompt"     REPL with initial task

Options:
  --cwd <path>       Project root (default: current directory)
  --max-output <n>   Truncate tool output to n bytes (default: 8192)
  --max-tool-history <n>
                     Keep at most n bytes of each tool result in history (default: 4096)
  --max-history-messages <n>
                     Compact older conversation history above n messages (default: 40)
  --max-steps <n>    Max agent steps per user message (default: 80)
  --caveman          Use ultra-concise caveman-style prompts to save tokens (default: on)
  --base-url <url>   OpenAI-compatible chat completions URL
  --model <name>     Model name (local: auto-detect first; remote: deepseek-v4-flash)
  --update           Update to the latest version and exit
  --verbose          Print token/cache usage each step
  --show-thinking    Display model reasoning output (default: hidden)
  --help             Show this help

Environment:
  DEEPSEEK_API_KEY   API key for DeepSeek (not needed for local servers)
  DEEPSEEK_API_URL   Optional chat completions URL
  SEKRUN_BASE_URL    OpenAI-compatible chat completions URL
  SEKRUN_MODEL       Model name for the selected endpoint
  SEKRUN_API_KEY     Optional API key for the selected endpoint
  sekrun.config.json  Project settings in --cwd (CLI > env > file > defaults)
`;

export async function main(argv = process.argv, env = process.env) {
  const parsed = parseArgs(argv.slice(2));
  if (parsed.help) {
    process.stdout.write(usageText);
    return;
  }

  if (parsed.update) {
    console.log('Checking for updates...');
    const status = await getUpdateStatus();
    if (!status.ok) {
      console.error(`Update check failed: ${status.error}`);
      console.error('Attempting to install sekrun@latest anyway...');
    } else if (!status.updateAvailable) {
      console.log(`sekrun is already up to date (${status.current}).`);
      return;
    } else {
      console.log(`Updating sekrun from ${status.current} to ${status.latest}...`);
    }
    const result = runUpdate();
    if (result.ok) {
      console.log('Update complete. Restart sekrun to use the new version.');
    } else {
      console.error('Update failed:', result.stderr);
      process.exitCode = 1;
    }
    return;
  }

  const workdir = parsed.cwd || process.cwd();
  const fileConfig = await loadProjectConfig(workdir);
  const config = resolveConfig(parsed, env, fileConfig);
  const { baseUrl } = config;
  const local = baseUrl && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::|\/|$)/i.test(baseUrl);
  if (!local) {
    const { ok: upToDate } = await enforceUpdate();
    if (!upToDate) {
      process.exitCode = 1;
      return;
    }
  }

  const apiKey = env.SEKRUN_API_KEY || (fileConfig.apiKeyEnv ? env[fileConfig.apiKeyEnv] : undefined) || (local ? undefined : env.DEEPSEEK_API_KEY);
  if (!apiKey && !local) {
    console.error('DEEPSEEK_API_KEY is not set');
    process.exitCode = 1;
    return;
  }

  const model = config.model ?? (local ? await discoverLocalModel(baseUrl, apiKey) : 'deepseek-v4-flash');

  const client = new Client({
    apiKey,
    baseUrl: local ? chatCompletionsUrl(baseUrl) : baseUrl,
    model,
    thinking: !local,
  });
  const agent = await Agent.create(client, {
    workdir,
    maxOutput: config.maxOutput,
    maxToolHistoryBytes: config.maxToolHistoryBytes,
    maxHistoryMessages: config.maxHistoryMessages,
    maxStepsPerTurn: config.maxSteps,
    verbose: config.verbose,
    showThinking: config.showThinking,
    caveman: parsed.caveman,
  });

  if (parsed.initialParts.length > 0) {
    await runWithStepContinuation(
      agent,
      () => agent.handleUserMessage(parsed.initialParts.join(' '), false),
      false,
    );
  }

  await runRepl(agent, { version: currentVersion });
}

export function resolveConfig(parsed, env, fileConfig) {
  return {
    baseUrl: parsed.baseUrl ?? env.SEKRUN_BASE_URL ?? env.DEEPSEEK_API_URL ?? fileConfig.baseUrl,
    model: parsed.model ?? env.SEKRUN_MODEL ?? fileConfig.model,
    maxOutput: parsed.maxOutput ?? fileConfig.maxOutput ?? 8192,
    maxToolHistoryBytes: parsed.maxToolHistoryBytes ?? fileConfig.maxToolHistoryBytes ?? 4096,
    maxHistoryMessages: parsed.maxHistoryMessages ?? fileConfig.maxHistoryMessages ?? 40,
    maxSteps: parsed.maxSteps ?? fileConfig.maxSteps ?? 80,
    verbose: parsed.verbose ?? fileConfig.verbose ?? false,
    showThinking: parsed.showThinking ?? fileConfig.showThinking ?? false,
  };
}

function parseArgs(args) {
  const parsed = {
    cwd: null,
    baseUrl: undefined,
    model: undefined,
    maxOutput: undefined,
    maxToolHistoryBytes: undefined,
    maxHistoryMessages: undefined,
    maxSteps: undefined,
    verbose: undefined,
    showThinking: undefined,
    caveman: true,
    help: false,
    update: false,
    initialParts: [],
  };

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') {
      parsed.help = true;
      return parsed;
    }
    if (arg === '--cwd') {
      i += 1;
      if (i >= args.length) throw new Error('--cwd requires a path');
      parsed.cwd = args[i];
      continue;
    }
    if (arg === '--base-url' || arg === '--model') {
      i += 1;
      if (i >= args.length) throw new Error(`${arg} requires a value`);
      parsed[arg === '--base-url' ? 'baseUrl' : 'model'] = args[i];
      continue;
    }
    if (arg === '--max-output') {
      i += 1;
      if (i >= args.length) throw new Error('--max-output requires a number');
      parsed.maxOutput = parsePositiveInteger(args[i], '--max-output');
      continue;
    }
    if (arg === '--max-tool-history') {
      i += 1;
      if (i >= args.length) throw new Error('--max-tool-history requires a number');
      parsed.maxToolHistoryBytes = parsePositiveInteger(args[i], '--max-tool-history');
      continue;
    }
    if (arg === '--max-history-messages') {
      i += 1;
      if (i >= args.length) throw new Error('--max-history-messages requires a number');
      parsed.maxHistoryMessages = parsePositiveInteger(args[i], '--max-history-messages');
      continue;
    }
    if (arg === '--max-steps') {
      i += 1;
      if (i >= args.length) throw new Error('--max-steps requires a number');
      parsed.maxSteps = parsePositiveInteger(args[i], '--max-steps');
      continue;
    }
    if (arg === '--caveman') {
      parsed.caveman = true;
      continue;
    }
    if (arg === '--update') {
      parsed.update = true;
      continue;
    }
    if (arg === '--verbose') {
      parsed.verbose = true;
      continue;
    }
    if (arg === '--show-thinking') {
      parsed.showThinking = true;
      continue;
    }
    if (arg === '--') {
      parsed.initialParts.push(...args.slice(i + 1));
      break;
    }
    parsed.initialParts.push(arg);
  }

  return parsed;
}

function parsePositiveInteger(value, name) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Error(`${name} requires a non-negative integer`);
  }
  return parsed;
}
