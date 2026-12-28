#!/usr/bin/env node
/**
 * quota-check.js (quota-guard v1.2.0)
 *
 * Antigravity PreInvocation + PostToolUse deterministic local hook (zero external deps, ~15ms):
 *   1. PreInvocation (invocationNum === 0):
 *      - Active conversation .db >= 20 MB -> UI-only warning card (0 model tokens).
 *      - Recent HTTP 429 in language_server.log (last 15 min) -> UI-only warning card (0 model tokens).
 *   2. PostToolUse (edit_file | write_file | run_command):
 *      - Tracks consecutive edits per file path and heavy external DCC/engine cold launches.
 *   3. PreInvocation (invocationNum >= 1):
 *      - Soft Circuit Breaker: injects ONE concise systemMessage when the same file is edited >= 4 times
 *        in a streak or the same external DCC/engine binary is cold-launched >= 5 times in one turn.
 *
 * Strictly emits valid camelCase protojson matching Antigravity PreInvocationHookResult / PostToolUse contract.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const DB_WARN_MB = Number(process.env.QUOTA_GUARD_DB_WARN_MB || 20);
const FILE_LOOP_THRESHOLD = Number(process.env.QUOTA_GUARD_FILE_LOOP || 4);
const DCC_LOOP_THRESHOLD = Number(process.env.QUOTA_GUARD_DCC_LOOP || 5);
const CUA_LOOP_THRESHOLD = Number(process.env.QUOTA_GUARD_CUA_LOOP || 8);
const UI_ALERT_COOLDOWN_MS = 30 * 60 * 1000; // 30 minutes
const RECENT_429_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOG_TAIL_BYTES = 64 * 1024;

const HEAVY_DCC_RE = /\b(blender(?:\.exe)?|UnrealEditor(?:-Cmd)?(?:\.exe)?|UE4Editor(?:-Cmd)?(?:\.exe)?|DAZStudio\d*(?:\.exe)?|3dsmax(?:batch)?(?:\.exe)?|maya(?:batch)?(?:\.exe)?|hython(?:\.exe)?|houdini(?:\.exe)?|godot(?:_console)?(?:\.exe)?|Unity(?:\.exe)?|foamRun|simpleFoam|interFoam)\b/i;
const CUA_ACT_RE = /\b(win_cua_tool\.py\s+(?:click|double_click|right_click|type|hotkey|drag)|pyautogui\.(?:click|moveTo|write|hotkey)|SendInput)\b/i;

function safeStat(p) {
  try {
    return fs.statSync(p);
  } catch {
    return null;
  }
}

function getStatePath(payload) {
  const artDir = payload.artifactDirectoryPath;
  if (artDir && typeof artDir === 'string') {
    const scratch = path.join(artDir, 'scratch');
    try {
      fs.mkdirSync(scratch, { recursive: true });
      return path.join(scratch, '.quota_loop_state.json');
    } catch {
      // Fall through to tmpdir
    }
  }
  const convId = (payload.conversationId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  return path.join(os.tmpdir(), `agy_quota_guard_${convId}.json`);
}

function loadState(statePath) {
  try {
    const raw = fs.readFileSync(statePath, 'utf8');
    const obj = JSON.parse(raw);
    if (obj && typeof obj === 'object') return obj;
  } catch {
    // Fresh state
  }
  return {
    lastUpdatedMs: 0,
    lastUiAlertMs: {},
    lastEditedFile: '',
    consecutiveFileCount: 0,
    turnFileCounts: {},
    turnDccCounts: {},
    turnCuaCount: 0,
    turnAlerted: {},
  };
}

function saveState(statePath, state) {
  try {
    state.lastUpdatedMs = Date.now();
    fs.writeFileSync(statePath, JSON.stringify(state), 'utf8');
  } catch {
    // Fail open
  }
}

function findConversationDbSizeMB(conversationId) {
  if (!conversationId) return 0;
  const home = os.homedir();
  const candidates = [
    path.join(home, '.gemini', 'antigravity', 'conversations', `${conversationId}.db`),
    path.join(home, '.gemini', 'antigravity-ide', 'conversations', `${conversationId}.db`),
    path.join(home, '.gemini', 'antigravity-cli', 'conversations', `${conversationId}.db`),
  ];
  for (const fp of candidates) {
    const st = safeStat(fp);
    if (st && st.isFile()) {
      return st.size / (1024 * 1024);
    }
  }
  return 0;
}

function countRecent429InLog() {
  const home = os.homedir();
  const candidates = process.platform === 'win32'
    ? [path.join(home, 'AppData', 'Roaming', 'Antigravity', 'logs', 'language_server.log')]
    : [
        path.join(home, '.config', 'Antigravity', 'logs', 'language_server.log'),
        path.join(home, 'Library', 'Application Support', 'Antigravity', 'logs', 'language_server.log'),
      ];

  const now = new Date();
  const year = now.getFullYear();
  const nowMs = now.getTime();
  let recentCount = 0;

  for (const logPath of candidates) {
    const st = safeStat(logPath);
    if (!st || !st.isFile() || st.size === 0) continue;
    // Fast skip if log wasn't modified in the last 15 min
    if (nowMs - st.mtimeMs > RECENT_429_WINDOW_MS + 60000) continue;
    try {
      const readLen = Math.min(st.size, LOG_TAIL_BYTES);
      const fd = fs.openSync(logPath, 'r');
      const buf = Buffer.alloc(readLen);
      fs.readSync(fd, buf, 0, readLen, st.size - readLen);
      fs.closeSync(fd);
      const lines = buf.toString('utf8').split(/\r?\n/);
      for (const line of lines) {
        if (!/HTTP\s+429|ResourceExhausted.*429|status[:=]\s*429/i.test(line)) continue;
        const m = line.match(/[IWEF](\d{2})(\d{2})\s+(\d{2}):(\d{2}):(\d{2})/);
        if (m) {
          const dt = new Date(year, Number(m[1]) - 1, Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]));
          const diff = nowMs - dt.getTime();
          if (diff >= -60000 && diff <= RECENT_429_WINDOW_MS) {
            recentCount++;
          }
        } else {
          // If line lacks standard glog timestamp but file mtime is fresh, count conservatively
          recentCount++;
        }
      }
    } catch {
      // Ignore read errors
    }
  }
  return recentCount;
}

function handlePostToolUse(payload, state, statePath) {
  const tc = payload.toolCall || {};
  const name = String(tc.name || '').toLowerCase();
  const args = (tc.args && typeof tc.args === 'object') ? tc.args : {};

  if (name === 'edit_file' || name === 'write_file') {
    const rawPath = args.Path || args.path || args.TargetFile || '';
    if (rawPath && typeof rawPath === 'string') {
      const norm = path.normalize(rawPath).toLowerCase();
      if (state.lastEditedFile === norm) {
        state.consecutiveFileCount = (state.consecutiveFileCount || 0) + 1;
      } else {
        state.lastEditedFile = norm;
        state.consecutiveFileCount = 1;
      }
      state.turnFileCounts = state.turnFileCounts || {};
      state.turnFileCounts[norm] = (state.turnFileCounts[norm] || 0) + 1;
      state.displayNames = state.displayNames || {};
      state.displayNames[norm] = path.basename(rawPath);
    }
  } else if (name === 'run_command') {
    const cmd = String(args.CommandLine || args.commandLine || '');
    const m = cmd.match(HEAVY_DCC_RE);
    if (m) {
      const binKey = m[1].toLowerCase().replace(/\.exe$/i, '');
      state.turnDccCounts = state.turnDccCounts || {};
      state.turnDccCounts[binKey] = (state.turnDccCounts[binKey] || 0) + 1;
    }
    if (CUA_ACT_RE.test(cmd)) {
      state.turnCuaCount = (state.turnCuaCount || 0) + 1;
    }
  }

  saveState(statePath, state);
  return {};
}

function handlePreInvocation(payload, state, statePath) {
  const invNum = Number(payload.invocationNum || 0);
  const nowMs = Date.now();
  const injectSteps = [];

  state.lastUiAlertMs = state.lastUiAlertMs || {};
  state.turnFileCounts = state.turnFileCounts || {};
  state.turnDccCounts = state.turnDccCounts || {};
  state.turnAlerted = state.turnAlerted || {};
  state.displayNames = state.displayNames || {};

  if (invNum === 0) {
    // New user turn: reset per-turn counters; preserve consecutiveFileCount if recent (< 2h) to catch cross-turn loops!
    state.turnFileCounts = {};
    state.turnDccCounts = {};
    state.turnCuaCount = 0;
    state.turnAlerted = {};
    if (nowMs - (state.lastUpdatedMs || 0) > 2 * 60 * 60 * 1000) {
      state.lastEditedFile = '';
      state.consecutiveFileCount = 0;
    }

    // 1. Zero-token UI warning if active .db >= DB_WARN_MB
    const dbMB = findConversationDbSizeMB(payload.conversationId);
    const dbBucket = dbMB >= DB_WARN_MB ? Math.floor(dbMB / 10) * 10 : 0;
    if (dbMB >= DB_WARN_MB) {
      const lastDbAlert = state.lastUiAlertMs[`db_${dbBucket}`] || 0;
      if (nowMs - lastDbAlert > UI_ALERT_COOLDOWN_MS) {
        state.lastUiAlertMs[`db_${dbBucket}`] = nowMs;
        injectSteps.push({
          systemMessage: {
            systemMessage: '',
            metadata: {
              user_markdown: `> **Quota Guard**: Active conversation \`.db\` is **${dbMB.toFixed(1)} MB** (threshold: ${DB_WARN_MB} MB). Consider running \`/compact\` or starting a fresh thread to prevent heavy context replay.`,
            },
          },
        });
      }
    }

    // 2. Zero-token UI warning if recent HTTP 429 detected in language_server.log
    const recent429 = countRecent429InLog();
    if (recent429 > 0) {
      const last429Alert = state.lastUiAlertMs.http429 || 0;
      if (nowMs - last429Alert > UI_ALERT_COOLDOWN_MS) {
        state.lastUiAlertMs.http429 = nowMs;
        injectSteps.push({
          systemMessage: {
            systemMessage: '',
            metadata: {
              user_markdown: `> **Quota Guard**: Detected **${recent429} HTTP 429** rate-limit event(s) in \`language_server.log\` within the last 15 minutes. Prefer batched edits and lean single-purpose tool calls.`,
            },
          },
        });
      }
    }
  } else {
    // Mid-turn soft circuit breaker (fires ONCE per threshold bucket; never spams or hard-blocks!)
    for (const [normPath, turnCount] of Object.entries(state.turnFileCounts)) {
      const streak = state.lastEditedFile === normPath ? Math.max(turnCount, state.consecutiveFileCount || 0) : turnCount;
      const prevNotified = state.turnAlerted[`file:${normPath}`] || 0;
      if (streak >= FILE_LOOP_THRESHOLD && streak >= prevNotified + FILE_LOOP_THRESHOLD) {
        state.turnAlerted[`file:${normPath}`] = streak;
        const fname = state.displayNames[normPath] || path.basename(normPath);
        injectSteps.push({
          systemMessage: {
            systemMessage: `[quota-guard Circuit Breaker] '${fname}' has been edited ${streak} times consecutively without settling. STOP tweaking local constants: state the first-order algorithmic/geometric root cause first, then switch engineering paradigm or escalate if the current approach is structurally blocked.`,
          },
        });
      }
    }

    for (const [binKey, dccCount] of Object.entries(state.turnDccCounts)) {
      const prevNotified = state.turnAlerted[`dcc:${binKey}`] || 0;
      if (dccCount >= DCC_LOOP_THRESHOLD && dccCount >= prevNotified + DCC_LOOP_THRESHOLD) {
        state.turnAlerted[`dcc:${binKey}`] = dccCount;
        injectSteps.push({
          systemMessage: {
            systemMessage: `[quota-guard Circuit Breaker] External software '${binKey}' has been cold-launched ${dccCount} times in this turn. STOP blind retry loops: inspect exact error/visual outputs, switch to incremental/live MCP verification or a different paradigm, or report the blocker.`,
          },
        });
      }
    }

    const cuaCount = state.turnCuaCount || 0;
    const prevCua = state.turnAlerted['cua:actions'] || 0;
    if (cuaCount >= CUA_LOOP_THRESHOLD && cuaCount >= prevCua + CUA_LOOP_THRESHOLD) {
      state.turnAlerted['cua:actions'] = cuaCount;
      injectSteps.push({
        systemMessage: {
          systemMessage: `[quota-guard Circuit Breaker] ${cuaCount} desktop GUI input actions executed in this turn. Pause and re-verify window focus, DPI scaling, and UIA tree / screenshot state (or switch to a CLI/API path) before continuing.`,
        },
      });
    }
  }

  saveState(statePath, state);
  if (injectSteps.length === 0) return {};
  return { injectSteps, terminationBehavior: '' };
}

function main() {
  let raw = '';
  try {
    raw = fs.readFileSync(0, 'utf8');
  } catch {
    process.stdout.write('{}');
    return;
  }

  let payload = {};
  try {
    payload = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    process.stdout.write('{}');
    return;
  }

  const statePath = getStatePath(payload);
  const state = loadState(statePath);
  const ev = String(payload.hookEventName || '');

  let out = {};
  if (ev === 'PostToolUse') {
    out = handlePostToolUse(payload, state, statePath);
  } else if (ev === 'PreInvocation') {
    out = handlePreInvocation(payload, state, statePath);
  }

  process.stdout.write(JSON.stringify(out));
}

try {
  main();
} catch {
  process.stdout.write('{}');
}
