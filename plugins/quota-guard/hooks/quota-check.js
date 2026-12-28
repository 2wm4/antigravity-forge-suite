#!/usr/bin/env node
/**
 * quota-check.js (quota-guard v1.3.0)
 *
 * Antigravity PreInvocation + PostToolUse deterministic local hook (zero external deps, ~15ms):
 *   1. PreInvocation (invocationNum === 0) — Zero-Token UI Warning Cards (metadata.user_markdown, 30-min cooldown):
 *      - Active conversation .db >= 10 MB (default tightened from 20 MB).
 *      - Recent HTTP 429 in language_server.log (last 15 min).
 *      - Session high-res image read_file count >= 6 (encourages medium + 2x2 contact sheets during iteration).
 *      - Session cumulative tool calls >= 60 (warns about O(T^2) replay & recommends fresh thread at next milestone).
 *   2. PostToolUse (edit_file | write_file | run_command | read_file | call_mcp_tool):
 *      - Tracks numeric-stripped edit region fingerprints per file.
 *      - Tracks external DCC/engine cold launches + normalized error fingerprints.
 *      - Tracks desktop CUA GUI actions, high-res image reads, and cumulative session tool steps.
 *   3. PreInvocation (invocationNum >= 1) — Region & Error-Aware Soft Circuit Breakers:
 *      - Strong Breaker:
 *          * Same numeric-stripped code region edited >= 3 times (constant-tweaking loop)
 *          * Same external DCC/engine error fingerprint repeated >= 3 times (or opaque retries >= 5)
 *          * Desktop CUA GUI actions >= 8 in one turn
 *      - Gentle Checkpoint:
 *          * Distinct progressive regions on one file >= 6 edits
 *          * Distinct progressive error stages on one external DCC/engine >= 8 launches
 *
 * Strictly emits valid camelCase protojson matching Antigravity PreInvocationHookResult / PostToolUse contract.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const DB_WARN_MB = Number(process.env.QUOTA_GUARD_DB_WARN_MB || 10);
const HIGH_IMG_WARN = Number(process.env.QUOTA_GUARD_HIGH_IMG_WARN || 6);
const STEP_WARN = Number(process.env.QUOTA_GUARD_STEP_WARN || 60);
const SAME_REGION_LOOP_THRESHOLD = Number(process.env.QUOTA_GUARD_SAME_REGION_LOOP || 3);
const PROGRESSIVE_FILE_THRESHOLD = Number(process.env.QUOTA_GUARD_FILE_LOOP || 6);
const DCC_SAME_ERR_THRESHOLD = Number(process.env.QUOTA_GUARD_DCC_SAME_ERR || 3);
const DCC_OPAQUE_LOOP_THRESHOLD = Number(process.env.QUOTA_GUARD_DCC_LOOP || 5);
const DCC_PROGRESSIVE_THRESHOLD = Number(process.env.QUOTA_GUARD_DCC_PROGRESSIVE || 8);
const CUA_LOOP_THRESHOLD = Number(process.env.QUOTA_GUARD_CUA_LOOP || 8);
const UI_ALERT_COOLDOWN_MS = 30 * 60 * 1000; // 30 minutes
const RECENT_429_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOG_TAIL_BYTES = 64 * 1024;

const HEAVY_DCC_RE = /\b(blender(?:\.exe)?|UnrealEditor(?:-Cmd)?(?:\.exe)?|UE4Editor(?:-Cmd)?(?:\.exe)?|DAZStudio\d*(?:\.exe)?|3dsmax(?:batch)?(?:\.exe)?|maya(?:batch)?(?:\.exe)?|hython(?:\.exe)?|houdini(?:\.exe)?|godot(?:_console)?(?:\.exe)?|Unity(?:\.exe)?|foamRun|simpleFoam|interFoam)\b/i;
const CUA_ACT_RE = /\b(win_cua_tool\.py\s+(?:click|double_click|right_click|type|hotkey|drag)|pyautogui\.(?:click|moveTo|write|hotkey)|SendInput)\b/i;
const IMG_EXT_RE = /\.(?:png|jpe?g|webp|heic|heif)$/i;

function fnv1aHex(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

function normalizeCodeRegion(text) {
  return String(text || '')
    .replace(/0x[0-9a-fA-F]+/g, '#')
    .replace(/-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/g, '#')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200);
}

function extractEditRegionSig(name, args) {
  if (name === 'write_file') {
    const content = String(args.Content || args.content || '');
    return content ? `w:${fnv1aHex(normalizeCodeRegion(content.slice(0, 600)))}` : 'w:empty';
  }
  const parts = [];
  if (typeof args.Target === 'string' && args.Target.trim()) {
    parts.push(normalizeCodeRegion(args.Target));
  } else if (Array.isArray(args.Edits)) {
    for (const e of args.Edits) {
      if (e && typeof e.Target === 'string' && e.Target.trim()) {
        parts.push(normalizeCodeRegion(e.Target));
      }
    }
  }
  if (parts.length === 0) return 'e:unknown';
  return `e:${fnv1aHex(parts.sort().join('||'))}`;
}

function extractCommandErrorFingerprint(payload) {
  const candidates = [
    payload.toolResponse,
    payload.result,
    payload.output,
    payload.error,
    payload.toolCall && payload.toolCall.output,
  ];
  let blob = '';
  for (const c of candidates) {
    if (!c) continue;
    if (typeof c === 'string') blob += '\n' + c;
    else if (typeof c === 'object') {
      try {
        blob += '\n' + JSON.stringify(c);
      } catch {
        // ignore
      }
    }
  }
  if (!blob.trim()) return null;
  const tail = blob.slice(-8192);

  const errPatterns = [
    /(?:TypeError|AttributeError|SyntaxError|RuntimeError|ValueError|KeyError|IndexError|NameError|ImportError|RecursionError|AssertionError|ZeroDivisionError):[^\r\n]{0,160}/i,
    /maximum recursion depth exceeded[^\r\n]{0,120}/i,
    /Failed to compile Material[^\r\n]{0,160}/i,
    /Fatal error[^\r\n]{0,160}/i,
    /LogPython:\s*Error:[^\r\n]{0,160}/i,
    /ERROR:[^\r\n]{0,160}/,
  ];
  for (const re of errPatterns) {
    const m = tail.match(re);
    if (m) {
      const cleaned = m[0]
        .replace(/0x[0-9a-fA-F]+/g, '#')
        .replace(/\bline\s+\d+\b/gi, 'line #')
        .replace(/\d{2}:\d{2}:\d{2}(?:\.\d+)?/g, 'TS')
        .replace(/\s+/g, ' ')
        .trim();
      return `err:${fnv1aHex(cleaned)}`;
    }
  }
  if (/Command exited with code 0\b|"exitCode":\s*0\b/i.test(tail)) {
    return 'ok:0';
  }
  return null;
}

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
    sessionToolCount: 0,
    sessionHighImgCount: 0,
    sessionTotalImgCount: 0,
    turnFileCounts: {},
    turnFileRegions: {},
    turnDccCounts: {},
    turnDccErrors: {},
    turnDccDistinctErrors: {},
    turnCuaCount: 0,
    turnAlerted: {},
    displayNames: {},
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

  state.sessionToolCount = (state.sessionToolCount || 0) + 1;

  if (name === 'read_file') {
    const rawPath = String(args.Path || args.path || '');
    if (IMG_EXT_RE.test(rawPath)) {
      state.sessionTotalImgCount = (state.sessionTotalImgCount || 0) + 1;
      const imgOpts = args.ImageOptions || args.imageOptions || {};
      const res = String(imgOpts.MediaResolution || imgOpts.mediaResolution || 'high').toLowerCase();
      if (res === 'high') {
        state.sessionHighImgCount = (state.sessionHighImgCount || 0) + 1;
      }
    }
  } else if (name === 'edit_file' || name === 'write_file') {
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

      state.turnFileRegions = state.turnFileRegions || {};
      state.turnFileRegions[norm] = state.turnFileRegions[norm] || {};
      const sig = extractEditRegionSig(name, args);
      state.turnFileRegions[norm][sig] = (state.turnFileRegions[norm][sig] || 0) + 1;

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

      const errFp = extractCommandErrorFingerprint(payload);
      if (errFp && errFp.startsWith('err:')) {
        state.turnDccErrors = state.turnDccErrors || {};
        state.turnDccErrors[binKey] = state.turnDccErrors[binKey] || {};
        state.turnDccErrors[binKey][errFp] = (state.turnDccErrors[binKey][errFp] || 0) + 1;

        state.turnDccDistinctErrors = state.turnDccDistinctErrors || {};
        const arr = state.turnDccDistinctErrors[binKey] || [];
        if (!arr.includes(errFp)) arr.push(errFp);
        state.turnDccDistinctErrors[binKey] = arr;
      } else if (errFp === 'ok:0') {
        state.turnDccDistinctErrors = state.turnDccDistinctErrors || {};
        const arr = state.turnDccDistinctErrors[binKey] || [];
        arr.push(`ok:${state.turnDccCounts[binKey]}`);
        state.turnDccDistinctErrors[binKey] = arr;
      }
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
  state.turnFileRegions = state.turnFileRegions || {};
  state.turnDccCounts = state.turnDccCounts || {};
  state.turnDccErrors = state.turnDccErrors || {};
  state.turnDccDistinctErrors = state.turnDccDistinctErrors || {};
  state.turnAlerted = state.turnAlerted || {};
  state.displayNames = state.displayNames || {};

  if (invNum === 0) {
    state.turnFileCounts = {};
    state.turnFileRegions = {};
    state.turnDccCounts = {};
    state.turnDccErrors = {};
    state.turnDccDistinctErrors = {};
    state.turnCuaCount = 0;
    state.turnAlerted = {};
    if (nowMs - (state.lastUpdatedMs || 0) > 2 * 60 * 60 * 1000) {
      state.lastEditedFile = '';
      state.consecutiveFileCount = 0;
    }

    // 1. Zero-token UI warning if active .db >= DB_WARN_MB (default 10 MB)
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
              user_markdown: `> **Quota Guard**: Active conversation \`.db\` is **${dbMB.toFixed(1)} MB** (threshold: ${DB_WARN_MB} MB). Consider running \`/compact\` or opening a fresh thread at the next milestone (and avoid mid-thread model switching) to preserve Prompt Cache.`,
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
              user_markdown: `> **Quota Guard**: Detected **${recent429} HTTP 429** rate-limit event(s) in \`language_server.log\` within the last 15 minutes. Prefer batched scripts and lean single-purpose tool calls.`,
            },
          },
        });
      }
    }

    // 3. Zero-token UI warning if session accumulated >= HIGH_IMG_WARN high-res image reads
    const highImgs = state.sessionHighImgCount || 0;
    if (highImgs >= HIGH_IMG_WARN) {
      const imgBucket = Math.floor(highImgs / HIGH_IMG_WARN) * HIGH_IMG_WARN;
      const lastImgAlert = state.lastUiAlertMs[`img_${imgBucket}`] || 0;
      if (nowMs - lastImgAlert > UI_ALERT_COOLDOWN_MS) {
        state.lastUiAlertMs[`img_${imgBucket}`] = nowMs;
        injectSteps.push({
          systemMessage: {
            systemMessage: '',
            metadata: {
              user_markdown: `> **Quota Guard**: This session has loaded **${highImgs} high-resolution images** (${state.sessionTotalImgCount || highImgs} total). Use \`MediaResolution: "medium"\` + \`2x2\` contact sheets during iteration and reserve \`"high"\` for P2 material parity & final sign-off.`,
            },
          },
        });
      }
    }

    // 4. Zero-token UI warning if session reached >= STEP_WARN cumulative tool calls (O(T^2) replay guard)
    const steps = state.sessionToolCount || 0;
    if (steps >= STEP_WARN) {
      const stepBucket = Math.floor(steps / STEP_WARN) * STEP_WARN;
      const lastStepAlert = state.lastUiAlertMs[`steps_${stepBucket}`] || 0;
      if (nowMs - lastStepAlert > UI_ALERT_COOLDOWN_MS) {
        state.lastUiAlertMs[`steps_${stepBucket}`] = nowMs;
        injectSteps.push({
          systemMessage: {
            systemMessage: '',
            metadata: {
              user_markdown: `> **Quota Guard**: This session has accumulated **${steps} tool calls**. Long serial loops amplify $O(T^2)$ replay and uncached thinking tokens—prefer consolidated scripts returning concise JSON summaries and start a fresh thread for the next milestone.`,
            },
          },
        });
      }
    }
  } else {
    // A. File Edit Circuit Breaker (Region-Aware)
    for (const [normPath, turnCount] of Object.entries(state.turnFileCounts)) {
      const fname = state.displayNames[normPath] || path.basename(normPath);
      const regionMap = state.turnFileRegions[normPath] || {};
      const maxSameRegion = Math.max(0, ...Object.values(regionMap));

      const prevRegionNotified = state.turnAlerted[`file_region:${normPath}`] || 0;
      if (maxSameRegion >= SAME_REGION_LOOP_THRESHOLD && maxSameRegion >= prevRegionNotified + SAME_REGION_LOOP_THRESHOLD) {
        state.turnAlerted[`file_region:${normPath}`] = maxSameRegion;
        injectSteps.push({
          systemMessage: {
            systemMessage: `[quota-guard Circuit Breaker] The same code block in '${fname}' has been edited ${maxSameRegion} times consecutively (numeric-stripped match). STOP tweaking local constants: derive the first-order root cause mathematically/structurally and switch paradigm or escalate.`,
          },
        });
        continue;
      }

      const prevProgNotified = state.turnAlerted[`file_prog:${normPath}`] || 0;
      if (turnCount >= PROGRESSIVE_FILE_THRESHOLD && turnCount >= prevProgNotified + PROGRESSIVE_FILE_THRESHOLD) {
        state.turnAlerted[`file_prog:${normPath}`] = turnCount;
        const distinctRegions = Object.keys(regionMap).length;
        injectSteps.push({
          systemMessage: {
            systemMessage: `[quota-guard Checkpoint] '${fname}' has received ${turnCount} edits across ${distinctRegions} distinct regions this turn. If each edit resolved a distinct verified error, batch remaining fixes into one cohesive edit pass; if stuck on one defect, stop and change approach.`,
          },
        });
      }
    }

    // B. External DCC/Engine Launch Circuit Breaker (Error-Fingerprint Aware)
    for (const [binKey, dccCount] of Object.entries(state.turnDccCounts)) {
      const errMap = state.turnDccErrors[binKey] || {};
      const maxSameErr = Math.max(0, ...Object.values(errMap));
      const distinctStages = (state.turnDccDistinctErrors[binKey] || []).length;

      const prevSameErr = state.turnAlerted[`dcc_same_err:${binKey}`] || 0;
      if (maxSameErr >= DCC_SAME_ERR_THRESHOLD && maxSameErr >= prevSameErr + DCC_SAME_ERR_THRESHOLD) {
        state.turnAlerted[`dcc_same_err:${binKey}`] = maxSameErr;
        injectSteps.push({
          systemMessage: {
            systemMessage: `[quota-guard Circuit Breaker] External software '${binKey}' hit the SAME error ${maxSameErr} times in this turn. STOP blind retries: diagnose the exact API/engine root cause or switch paradigm.`,
          },
        });
        continue;
      }

      const isProgressing = distinctStages >= 2 && maxSameErr < DCC_SAME_ERR_THRESHOLD;
      const threshold = isProgressing ? DCC_PROGRESSIVE_THRESHOLD : DCC_OPAQUE_LOOP_THRESHOLD;
      const prevDcc = state.turnAlerted[`dcc:${binKey}`] || 0;
      if (dccCount >= threshold && dccCount >= prevDcc + threshold) {
        state.turnAlerted[`dcc:${binKey}`] = dccCount;
        const msg = isProgressing
          ? `[quota-guard Checkpoint] '${binKey}' has been launched ${dccCount} times across ${distinctStages} distinct stages this turn. Prefer consolidating remaining stages or switching to incremental/live MCP verification to save wall-clock time.`
          : `[quota-guard Circuit Breaker] External software '${binKey}' has been cold-launched ${dccCount} times in this turn without distinguishable stage progress. STOP blind retry loops: inspect exact error/visual outputs or switch paradigm.`;
        injectSteps.push({ systemMessage: { systemMessage: msg } });
      }
    }

    // C. Desktop CUA GUI Action Loop Breaker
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
