import process from 'node:process';
import { readLine, Suggester } from './line_editor.js';
import { formatDuration } from './timer.js';
import { formatToolUsageStats } from './agent.js';
import { confirmDefaultYes } from './approve.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export async function runRepl(agent, opts = {}) {
  const versionSuffix = opts.version ? ` v${opts.version}` : '';
  console.error(`sekrun${versionSuffix} - coding agent (${agent.client.model || 'deepseek-v4-flash'})
Project: ${agent.workspaceRoot()}
Type a task, /ask for read-only Q&A, or /help /exit
`);

  let askMode = false;
  const suggester = new Suggester();

  try {
    while (true) {
      const prompt = askMode ? 'ask> ' : '> ';
      const line = await readLine(prompt, {
        workspaceRoot: agent.workspaceRoot(),
        suggester,
      });

      // Ctrl+C / Ctrl+D — exit
      if (line === '') break;

      const trimmed = line.trim();
      if (trimmed.length === 0) continue;

      if (trimmed === '/exit' || trimmed === '/quit') break;
      if (trimmed === '/help') {
        printHelp();
        continue;
      }
      if (trimmed === '/stats') {
        printStats(agent);
        continue;
      }
      if (trimmed === '/thinking') {
        agent.config.showThinking = !agent.config.showThinking;
        console.error(`(thinking output ${agent.config.showThinking ? 'ON' : 'OFF'})`);
        continue;
      }
      if (trimmed === '/ask') {
        askMode = true;
        console.error('(read-only ask mode - /agent to switch back)');
        continue;
      }
      if (trimmed === '/agent') {
        askMode = false;
        console.error('(agent mode)');
        continue;
      }
      if (trimmed === 'commit' || trimmed === '/commit') {
        await commitStagedChanges(agent.workspaceRoot(), agent.client);
        continue;
      }
      if (trimmed === '/caveman') {
        const wasCaveman = agent.config.caveman;
        const { CAVEMAN_PROMPT, FULL_PROMPT } = await import('./agent.js');
        agent.config.caveman = !wasCaveman;
        agent.messages[0] = {
          role: 'system',
          content: `${agent.config.caveman ? CAVEMAN_PROMPT : FULL_PROMPT}\nModel: ${agent.client.model || 'deepseek-v4-flash'}`,
        };
        console.error(`(caveman mode ${agent.config.caveman ? 'ON' : 'OFF'})`);
        continue;
      }
      if (trimmed.startsWith('/ask ')) {
        const question = trimmed.slice('/ask '.length).trim();
        if (question.length === 0) {
          console.error('Usage: /ask <question>');
          continue;
        }
        await runWithStepContinuation(agent, () => agent.handleUserMessage(question, true), true);
        continue;
      }

      await runWithStepContinuation(agent, () => agent.handleUserMessage(trimmed, askMode), askMode);
    }
  } catch (error) {
    if (error?.name === 'AbortError') {
      // Ctrl+D or signal
    } else {
      throw error;
    }
  }
}

export async function commitStagedChanges(cwd, client) {
  const git = async (...args) => execFileAsync('git', args, { cwd, windowsHide: true });
  try {
    await git('add', '-A');
    const { stdout: staged } = await git('diff', '--cached', '--name-only');
    const files = staged.trim().split(/\r?\n/).filter(Boolean);
    if (files.length === 0) {
      console.error('Nothing to commit.');
      return false;
    }
    const { stdout: diff } = await git('diff', '--cached', '--no-ext-diff', '--stat');
    const { stdout: patch } = await git('diff', '--cached', '--no-ext-diff', '--', ...files);
    const summary = await generateCommitMessage(client, files, diff, patch);
    const { stdout, stderr } = await git('commit', '-m', summary);
    console.error((stdout || stderr).trim());
    return true;
  } catch (error) {
    console.error(`Commit failed: ${(error.stderr || error.message).trim()}`);
    return false;
  }
}

export async function generateCommitMessage(client, files, stat, patch) {
  const fallback = files.length === 1 ? `Update ${files[0]}` : `Update ${files.length} files`;
  if (!client?.query) return fallback;
  try {
    const result = await client.query([
      { role: 'system', content: 'Write one concise, meaningful Git commit subject in English. Describe the purpose of the changes. Output only the subject, no quotes, markdown, or explanation. Do not call tools. Keep it under 72 characters.' },
      { role: 'user', content: `Changed files:\n${files.join('\n')}\n\nDiff stat:\n${stat}\n\nPatch (possibly truncated):\n${patch.slice(0, 16000)}` },
    ]);
    if (result.tool_calls?.length) return fallback;
    const subject = result.content?.trim().split(/\r?\n/)[0].replace(/^['"`]|['"`]$/g, '').trim();
    return subject && subject.length <= 72 ? subject : fallback;
  } catch {
    return fallback;
  }
}

export async function runWithStepContinuation(agent, fn, askMode) {
  const cycleLimit = 10;
  for (let cycle = 1; cycle <= cycleLimit; cycle += 1) {
    const result = await fn();
    const { status, stats } = result;
    if (status === 'finished') {
      if (stats && stats.usage) {
        const u = stats.usage;
        const cacheTotal = u.prompt_cache_hit_tokens + u.prompt_cache_miss_tokens;
        const hitRate = cacheTotal > 0 ? (u.prompt_cache_hit_tokens * 100) / cacheTotal : 0;
        console.error(`\x1b[2m-- step: tokens=${u.total_tokens} (output=${u.completion_tokens}), cache hit rate=${hitRate.toFixed(1)}% --\x1b[22m`);
      }
      return result;
    }
    if (status === 'need_more_steps') {
      if (stats && stats.usage) {
        const u = stats.usage;
        const cacheTotal = u.prompt_cache_hit_tokens + u.prompt_cache_miss_tokens;
        const hitRate = cacheTotal > 0 ? (u.prompt_cache_hit_tokens * 100) / cacheTotal : 0;
        console.error(`\x1b[2m-- step: tokens=${u.total_tokens} (output=${u.completion_tokens}), cache hit rate=${hitRate.toFixed(1)}% --\x1b[22m`);
      }
      if (cycle >= cycleLimit) {
        await confirmDefaultYes('Continue?', async () => {
          // already reached limit
        });
      }
      continue;
    }
    if (status === 'awaiting_confirmation') {
      const confirmed = await confirmDefaultYes(result.confirmationText, async () => {
        // empty
      });
      if (confirmed) {
        agent.pendingConfirmation = true;
      } else {
        agent.pendingConfirmation = false;
      }
      continue;
    }
    return result;
  }

  return await fn();
}

function printHelp() {
  console.error(`Commands:
  /exit, /quit    Exit
  /help           Show this help
  /stats          Show token usage stats
  /thinking       Toggle display of model reasoning (default: hidden)
  /ask            Enter read-only ask mode (agent doesn't edit files)
  /agent          Switch back to agent mode
  /commit         Stage and commit all changes (also: commit)
  /caveman        Toggle caveman-style prompting on/off
  /ask <q>        Ask one question in read-only mode
  <task>          Describe what you want the agent to do

Line editing:
  \ + Enter    Continue on next line (backslash continuation)
  Alt+Enter    Insert newline at cursor
  Shift+Enter  Insert newline (CSI-u terminals)
  Tab          Complete command / file path (press twice for list)
  @            Trigger file path completion (press Tab to complete)
  Up/Down      History navigation
  Ctrl+F / →   Accept suggestion character
  Ctrl+E / End Accept full suggestion
  Ctrl+A / Home Go to line start
  Ctrl+U       Delete whole line
  Ctrl+W       Delete word before cursor
  Ctrl+K       Delete after cursor

Step limit:
  Enter        Continue another max-steps chunk when prompted
`);
}

function printStats(agent) {
  const u = agent.stats.usage;
  const cacheTotal = u.prompt_cache_hit_tokens + u.prompt_cache_miss_tokens;
  const hitRate = cacheTotal > 0 ? (u.prompt_cache_hit_tokens * 100) / cacheTotal : 0;
  const outputTokens = u.completion_tokens;
  const total = u.total_tokens;
  console.error(`\x1b[2m-- session end: tokens=${total} (output=${outputTokens}), cache hit rate=${hitRate.toFixed(1)}% --\x1b[22m`);
}
