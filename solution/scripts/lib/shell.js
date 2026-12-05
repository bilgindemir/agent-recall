'use strict';
// The shell check (ADR 0003, #26): denies, on a best-effort basis, a Bash command that visibly writes to a
// memory path, with a pointer to the supported way (Claude's Write or Edit tool, which the secret guard
// checks). "Visibly" means the target is written out in the command itself: an output redirection, `tee`,
// an in-place edit (`sed -i`, `perl -i`, `ruby -i`), the destination of `cp`, `mv`, `install`, `ln` or
// `rsync`, `dd of=`, the output file of `curl` or `wget`, also inside `sh -c '...'`, `eval` and `$(...)`,
// and after a `cd` in the same command. A write it can't see (a script, an interpreter, a variable, a
// generated name) is not caught here; the file-change watch and the session-start sweep are the defence
// in depth for those. Every other command gets no objection: reads, builds, tests, writes elsewhere.
// It reads no file, writes nothing and makes no model or network calls.

const path = require('node:path');
const { memoryLocation } = require('./locations');

const CONTROL = new Set(['|', '||', '&&', ';', '&', '\n', '(', ')', '|&']);
const OUTPUT_REDIRECT = /^(?:\d*>>?|\d*>\||&>>?|\d*>&)$/;
const PREFIXES = new Set(['sudo', 'command', 'nohup', 'time', 'nice', 'exec', 'builtin', 'doas']);
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh']);
const COPIERS = new Set(['cp', 'mv', 'install', 'ln', 'rsync']);
const IN_PLACE = new Set(['sed', 'gsed', 'perl', 'ruby']);
const MAX_DEPTH = 4;

/**
 * Splits a command into words and operators the way a POSIX shell would, closely enough to find write
 * targets: quotes are removed, `$VAR` and `${VAR}` are expanded from vars (others stay as written),
 * heredoc bodies are skipped, and the bodies of `$(...)` and backticks are collected for checking too.
 */
function tokenize(command, vars, nested) {
  const tokens = [];
  const heredocs = [];
  let i = 0;
  let word = null;
  const push = () => {
    if (word !== null) tokens.push({ word });
    word = null;
  };
  const add = (s) => {
    word = (word || '') + s;
  };
  const expand = (name) => (Object.prototype.hasOwnProperty.call(vars, name) ? vars[name] : `$${name}`);
  const substitution = (open, close) => {
    let depth = 1;
    let j = i;
    while (j < command.length && depth > 0) {
      if (command[j] === open && open !== close) depth++;
      else if (command[j] === close) depth--;
      j++;
    }
    nested.push(command.slice(i, depth === 0 ? j - 1 : j));
    i = j;
    add('$(...)');
  };
  const dollar = () => {
    if (command[i + 1] === '(') {
      i += 2;
      substitution('(', ')');
      return;
    }
    const braced = command[i + 1] === '{' ? /^\$\{([A-Za-z_][A-Za-z0-9_]*)\}/.exec(command.slice(i)) : null;
    const plain = braced ? null : /^\$([A-Za-z_][A-Za-z0-9_]*)/.exec(command.slice(i));
    const m = braced || plain;
    if (m) {
      add(expand(m[1]));
      i += m[0].length;
    } else {
      add('$');
      i++;
    }
  };

  while (i < command.length) {
    const c = command[i];
    if (c === '\n') {
      push();
      tokens.push({ op: '\n' });
      i++;
      while (heredocs.length) {
        const { delimiter, stripTabs } = heredocs.shift();
        while (i < command.length) {
          const end = command.indexOf('\n', i);
          const line = command.slice(i, end === -1 ? command.length : end);
          i = end === -1 ? command.length : end + 1;
          if ((stripTabs ? line.replace(/^\t+/, '') : line) === delimiter) break;
        }
      }
    } else if (c === ' ' || c === '\t') {
      push();
      i++;
    } else if (c === '\\') {
      if (command[i + 1] === '\n') i += 2;
      else {
        add(command[i + 1] || '');
        i += 2;
      }
    } else if (c === "'") {
      const end = command.indexOf("'", i + 1);
      add(command.slice(i + 1, end === -1 ? command.length : end));
      i = end === -1 ? command.length : end + 1;
    } else if (c === '"') {
      i++;
      add('');
      while (i < command.length && command[i] !== '"') {
        if (command[i] === '\\' && '"\\$`\n'.includes(command[i + 1] || '')) {
          add(command[i + 1]);
          i += 2;
        } else if (command[i] === '$') dollar();
        else if (command[i] === '`') {
          i++;
          substitution('`', '`');
        } else {
          add(command[i]);
          i++;
        }
      }
      i++;
    } else if (c === '$') {
      dollar();
    } else if (c === '`') {
      i++;
      substitution('`', '`');
    } else if (c === '#' && word === null) {
      while (i < command.length && command[i] !== '\n') i++;
    } else {
      const rest = command.slice(i);
      const redirect = /^(?:\d*(?:>>|>\||>&|>|<<<|<<-|<<|<&|<>|<)|&>>|&>)/.exec(rest);
      const control = /^(?:\|\||&&|\|&|[|;&()])/.exec(rest);
      const leadingDigits = redirect && /^\d/.test(redirect[0]);
      if (redirect && (!leadingDigits || word === null)) {
        push();
        const op = redirect[0];
        i += op.length;
        if (op === '<<' || op === '<<-') {
          while (command[i] === ' ' || command[i] === '\t') i++;
          const m = /^(?:'([^']*)'|"([^"]*)"|\\?([^\s;&|<>()]+))/.exec(command.slice(i));
          if (m) {
            heredocs.push({ delimiter: m[1] ?? m[2] ?? m[3], stripTabs: op === '<<-' });
            i += m[0].length;
          }
          tokens.push({ op: '<<' });
        } else tokens.push({ redirect: op });
      } else if (control) {
        push();
        tokens.push({ op: control[0] });
        i += control[0].length;
      } else {
        add(c);
        i++;
      }
    }
  }
  push();
  return tokens;
}

/** Splits tokens into simple commands: { words, redirects: [{ op, target }] }. */
function simpleCommands(tokens) {
  const commands = [];
  let current = { words: [], redirects: [] };
  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k];
    if (t.op && CONTROL.has(t.op)) {
      if (current.words.length || current.redirects.length) commands.push(current);
      current = { words: [], redirects: [] };
    } else if (t.redirect) {
      const next = tokens[k + 1];
      if (next && next.word !== undefined) {
        current.redirects.push({ op: t.redirect, target: next.word });
        k++;
      }
    } else if (t.word !== undefined) current.words.push(t.word);
  }
  if (current.words.length || current.redirects.length) commands.push(current);
  return commands;
}

/** The command's name and its arguments, past assignments and wrappers such as `sudo` or `env`. */
function nameAndArgs(words) {
  let k = 0;
  for (;;) {
    while (k < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[k])) k++;
    const name = words[k] !== undefined ? path.basename(words[k]) : '';
    if (PREFIXES.has(name) || name === 'env') {
      k++;
      while (k < words.length && words[k].startsWith('-')) k++;
      continue;
    }
    return { name, args: words.slice(k + 1) };
  }
}

const operands = (args) => args.filter((a) => !a.startsWith('-'));

/** The files a simple command visibly writes, as written, plus inline shell code to check in turn. */
function writeTargets({ words, redirects }) {
  const targets = [];
  const code = [];
  for (const { op, target } of redirects) {
    if (!OUTPUT_REDIRECT.test(op)) continue;
    if (op.endsWith('>&') && /^(?:\d+|-)$/.test(target)) continue;
    targets.push({ file: target });
  }
  const { name, args } = nameAndArgs(words);
  if (name === 'tee') {
    for (const a of operands(args)) targets.push({ file: a });
  } else if (IN_PLACE.has(name) && args.some((a) => /^-[A-Za-z]*i/.test(a) || a.startsWith('--in-place'))) {
    for (const a of operands(args)) targets.push({ file: a });
  } else if (COPIERS.has(name)) {
    const files = operands(args);
    const optionTarget = args
      .map((a, k) => (a === '-t' ? args[k + 1] : /^--target-directory=/.test(a) ? a.split('=')[1] : null))
      .find(Boolean);
    const destination = optionTarget || files[files.length - 1];
    const sources = optionTarget ? files.filter((f) => f !== optionTarget) : files.slice(0, -1);
    if (destination) targets.push({ file: destination, sources });
  } else if (name === 'dd') {
    for (const a of args) if (a.startsWith('of=')) targets.push({ file: a.slice(3) });
  } else if (name === 'curl' || name === 'wget') {
    args.forEach((a, k) => {
      if (/^(?:-o|--output|-O|--output-document)$/.test(a) && args[k + 1]) targets.push({ file: args[k + 1] });
      else if (/^--output(?:-document)?=/.test(a)) targets.push({ file: a.split('=')[1] });
    });
  } else if (SHELLS.has(name)) {
    const k = args.findIndex((a) => /^-[A-Za-z]*c[A-Za-z]*$/.test(a));
    if (k !== -1 && args[k + 1] !== undefined) code.push(args[k + 1]);
  } else if (name === 'eval') {
    code.push(args.join(' '));
  }
  // Files the command removes, moves away or touches (#24, ADR 0006). The memory-write check doesn't use them.
  const changed = [];
  if (['rm', 'rmdir', 'unlink', 'shred', 'touch', 'truncate'].includes(name)) {
    for (const a of operands(args)) if (!/^\d+[KMGkmg]?$/.test(a) || name !== 'truncate') changed.push({ file: a });
  } else if (name === 'mv') {
    const t2 = targets.find((x) => x.sources);
    for (const s of (t2 && t2.sources) || []) changed.push({ file: s });
  } else if (name === 'git' && args[0] === 'rm') {
    for (const a of operands(args.slice(1))) changed.push({ file: a });
  }
  return { targets, code, changed, name, args, cd: name === 'cd' || name === 'pushd' ? operands(args)[0] || null : undefined };
}

/** Whether a written path, resolved from dir, is a memory file (for a copy into a folder, the copied name). */
function isMemoryTarget(projectDir, dir, { file, sources }) {
  if (!file || file.includes('$(...)')) return false;
  const resolved = path.resolve(dir, file.replace(/^~(?=\/|$)/, process.env.HOME || '~'));
  if (memoryLocation(projectDir, resolved)) return true;
  if (!sources) return false;
  return sources.some((source) => memoryLocation(projectDir, path.join(resolved, path.basename(source))));
}

function writesToMemory(command, projectDir, dir, depth) {
  if (depth > MAX_DEPTH) return false;
  const vars = { CLAUDE_PROJECT_DIR: projectDir, PWD: dir };
  const nested = [];
  const commands = simpleCommands(tokenize(command, vars, nested));
  let cwd = dir;
  for (const simple of commands) {
    const { targets, code, cd } = writeTargets(simple);
    if (targets.some((t) => isMemoryTarget(projectDir, cwd, t))) return true;
    if (code.some((c) => writesToMemory(c, projectDir, cwd, depth + 1))) return true;
    if (typeof cd === 'string' && !cd.includes('$')) cwd = path.resolve(cwd, cd.replace(/^~(?=\/|$)/, process.env.HOME || '~'));
  }
  return nested.some((c) => writesToMemory(c, projectDir, cwd, depth + 1));
}

const resolveFrom = (dir, file) => path.resolve(dir, file.replace(/^~(?=\/|$)/, process.env.HOME || '~'));

/**
 * Shared shell parsing (#24, ADR 0006): every simple command a shell command visibly runs, with the directory
 * it runs in, and the absolute paths it visibly writes, removes, moves or touches. Inline shell code
 * (`sh -c`, `eval`, `$(...)`) is followed. Best effort: what it can't see (a script, a variable) isn't here.
 * Each caller keeps its own failure policy.
 */
function shellEffects(command, projectDir, dir, depth = 0) {
  const out = { commands: [], paths: [] };
  if (depth > MAX_DEPTH) return out;
  const vars = { CLAUDE_PROJECT_DIR: projectDir, PWD: dir };
  const nested = [];
  let cwd = dir;
  for (const simple of simpleCommands(tokenize(command, vars, nested))) {
    const { targets, code, changed, name, args, cd } = writeTargets(simple);
    if (name) out.commands.push({ name, args, dir: cwd });
    for (const { file, sources } of [...targets, ...changed]) {
      if (!file || file.includes('$(...)') || file.includes('$')) continue;
      const resolved = resolveFrom(cwd, file);
      out.paths.push(resolved);
      for (const s of sources || []) out.paths.push(path.join(resolved, path.basename(s)));
    }
    for (const c of code) {
      const inner = shellEffects(c, projectDir, cwd, depth + 1);
      out.commands.push(...inner.commands);
      out.paths.push(...inner.paths);
    }
    if (typeof cd === 'string' && !cd.includes('$')) cwd = resolveFrom(cwd, cd);
  }
  for (const c of nested) {
    const inner = shellEffects(c, projectDir, cwd, depth + 1);
    out.commands.push(...inner.commands);
    out.paths.push(...inner.paths);
  }
  return out;
}

/** The shell check: a deny reason when the command visibly writes to a memory path, otherwise null. */
function checkShell(event, env) {
  if (!event || typeof event !== 'object' || !event.tool_input || typeof event.tool_input.command !== 'string') return null;
  const projectDir = path.resolve(env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd());
  const dir = path.resolve(projectDir, typeof event.cwd === 'string' ? event.cwd : '.');
  if (!writesToMemory(event.tool_input.command, projectDir, dir, 0)) return null;
  return {
    deny:
      'Agent Recall: this command writes to a memory file (the plugin block of CLAUDE.md, the plugin\'s rules ' +
      'files or .claude/recall/), so it was not run. Memories are written only with the Write or Edit tool, ' +
      'which checks them for Secrets. Make the change with the Write or Edit tool instead.',
  };
}

module.exports = { checkShell, writesToMemory, shellEffects };
