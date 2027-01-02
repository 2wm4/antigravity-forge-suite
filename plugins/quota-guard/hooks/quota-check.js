#!/usr/bin/env node
/**
 * quota-check.js (quota-guard v1.4.0)
 *
 * Antigravity PreInvocation + PostToolUse deterministic local hook (zero external deps, <5ms):
 *   1. PreInvocation (invocationNum === 0) — Cache-Safe Zero-Token UI Card (max 1 merged card/turn):
 *      - Reads tail 64 KB of transcript.jsonl to detect /compact CHECKPOINT resets & exact active context
 *        tokens (input_tokens + cache_read_tokens) instead of stale un-vacuumed SQLite .db file size!
 *      - Monotonic one-shot per bucket (no 30-min nag loops):
 *          * Active context >= 150K (soft) / >= 250K (high — prevents 400K TTL expiry cliff)
 *          * Cold cache TTL miss (cache_read === 0 && input_tokens >= 120K)
 *          * Post-compact active high-res images >= 6 / 12 and active tool steps >= 60 / 120
 *          * Deduplicated HTTP 429 clusters (3s window, year-rollover safe) in last 15 min
 *          * Raw .db >= 30 MB reported AT MOST ONCE per conversation (informational only)
 *   2. PostToolUse (edit_file | write_file | run_command | read_file | call_mcp_tool):
 *      - Tracks edit region fingerprints, edits-since-last-DCC, DCC stage signatures (cmd+flags),
 *        error fingerprints (from payload.error), large >400-line script writes (5m0s SSE timeout guard),
 *        high-res image reads, and active tool count.
 *   3. PreInvocation (invocationNum >= 1) — Region & Stage-Aware Soft Circuit Breakers:
 *      - Same numeric-stripped code region edited >= 3x -> Strong Breaker
 *      - Distinct regions on same file >= 6x -> Gentle batch checkpoint
 *      - Same DCC error >= 3x OR same DCC stage re-run >= 4x with 0 intervening edits -> Strong Breaker
 *      - Progressive distinct DCC stages >= 8x -> Gentle consolidation checkpoint
 *      - Desktop CUA GUI actions >= 8x in one turn -> Strong Breaker
 *      - Monolithic script write (>400 lines) -> Gentle split reminder (prevents 5m0s SSE idle timeout)
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const ACTIVE_CTX_SOFT = Number(process.env.QUOTA_GUARD_CTX_SOFT || 150000);
const ACTIVE_CTX_HIGH = Number(process.env.QUOTA_GUARD_CTX_HIGH || 250000);
const COLD_MISS_WARN = Number(process.env.QUOTA_GUARD_COLD_MISS || 120000);
const DB_INFO_MB = Number(process.env.QUOTA_GUARD_DB_INFO_MB || 30);
const HIGH_IMG_WARN = Number(process.env.QUOTA_GUARD_HIGH_IMG_WARN || 6);
const STEP_WARN = Number(process.env.QUOTA_GUARD_STEP_WARN || 60);
const LARGE_WRITE_LINES = Number(process.env.QUOTA_GUARD_LARGE_WRITE_LINES || 400);

const SAME_REGION_LOOP_THRESHOLD = Number(process.env.QUOTA_GUARD_SAME_REGION_LOOP || 3);
const PROGRESSIVE_FILE_THRESHOLD = Number(process.env.QUOTA_GUARD_FILE_LOOP || 6);
const DCC_SAME_ERR_THRESHOLD = Number(process.env.QUOTA_GUARD_DCC_SAME_ERR || 3);
const DCC_NOEDIT_REPEAT_THRESHOLD = Number(process.env.QUOTA_GUARD_DCC_NOEDIT || 4);
const DCC_PROGRESSIVE_THRESHOLD = Number(process.env.QUOTA_GUARD_DCC_PROGRESSIVE || 8);
const CUA_LOOP_THRESHOLD = Number(process.env.QUOTA_GUARD_CUA_LOOP || 8);

const RECENT_429_WINDOW_MS = 15 * 60 * 1000;
const LOG_TAIL_BYTES = 64 * 1024;
const TRANSCRIPT_TAIL_BYTES = 64 * 1024;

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

function safeStat(p) {
  try {
    return fs.statSync(p);
  } catch {
    return null;
  }
}

function readTailText(filePath, maxBytes) {
  const st = safeStat(filePath);
  if (!st || !st.isFile() || st.size === 0) return { text: '', size: 0 };
  try {
    const readLen = Math.min(st.size, maxBytes);
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(readLen);
    fs.readSync(fd, buf, 0, readLen, st.size - readLen);
    fs.closeSync(fd);
    return { text: buf.toString('utf8'), size: st.size };
  } catch {
    return { text: '', size: st.size };
  }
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

function extractDccStageSig(cmd) {
  const scripts = (cmd.match(/[A-Za-z0-9_.-]+\.(?:py|ps1|bat|sh|blend|uproject)/gi) || []).slice(-2);
  const flags = (cmd.match(/--[a-zA-Z0-9_-]+(?:=[^\s"']+|\s+[a-zA-Z0-9_.-]+)?/g) || []).slice(0, 4);
  const sig = [...scripts, ...flags].join('|').toLowerCase().trim();
  return sig ? `stage:${fnv1aHex(sig)}` : `stage:${fnv1aHex(normalizeCodeRegion(cmd.slice(0, 300)))}`;
}

function extractErrorFingerprint(payload) {
  const rawErr = payload.error || (payload.toolCall && payload.toolCall.error);
  if (!rawErr) return null;
  const txt = typeof rawErr === 'string' ? rawErr : JSON.stringify(rawErr);
  if (!txt || !txt.trim()) return null;
  const cleaned = txt
    .slice(-1024)
    .replace(/0x[0-9a-fA-F]+/g, '#')
    .replace(/\bline\s+\d+\b/gi, 'line #')
    .replace(/\d{2}:\d{2}:\d{2}(?:\.\d+)?/g, 'TS')
    .replace(/\s+/g, ' ')
    .trim();
  return `err:${fnv1aHex(cleaned)}`;
}

function getStatePath(payload) {
  const artDir = payload.artifactDirectoryPath;
  if (artDir && typeof artDir === 'string') {
    const scratch = path.join(artDir, 'scratch');
    try {
      fs.mkdirSync(scratch, { recursive: true });
      return path.join(scratch, '.quota_loop_state.json');
    } catch {
      // fall through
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
    // fresh state
  }
  return {
    version: '1.4.0',
    lastUpdatedMs: 0,
    lastCheckpointStep: -1,
    activeToolCount: 0,
    activeHighImgCount: 0,
    activeTotalImgCount: 0,
    activeAlerted: {},
    dbNotifiedOnce: false,
    lastColdMissStep: -1,
    last429AlertTs: 0,
    editsSinceLastDcc: 0,
    lastDccStage: {},
    consecutiveSameStageNoEdit: {},
    turnFileCounts: {},
    turnFileRegions: {},
    turnDccCounts: {},
    turnDccErrors: {},
    turnDccDistinctStages: {},
    turnLargeWrites: [],
    turnCuaCount: 0,
    turnAlerted: {},
    displayNames: {},
  };
}

function saveState(statePath, state) {
  try {
    state.version = '1.4.0';
    state.lastUpdatedMs = Date.now();
    fs.writeFileSync(statePath, JSON.stringify(state), 'utf8');
  } catch {
    // fail open
  }
}

function resolveTranscriptPath(payload) {
  if (payload.transcriptPath && typeof payload.transcriptPath === 'string' && safeStat(payload.transcriptPath)) {
    return payload.transcriptPath;
  }
  const artDir = payload.artifactDirectoryPath;
  if (artDir && typeof artDir === 'string') {
    const p = path.join(artDir, '.system_generated', 'logs', 'transcript.jsonl');
    if (safeStat(p)) return p;
  }
  if (payload.conversationId) {
    const home = os.homedir();
    const p = path.join(home, '.gemini', 'antigravity', 'brain', payload.conversationId, '.system_generated', 'logs', 'transcript.jsonl');
    if (safeStat(p)) return p;
  }
  return null;
}

function inspectTranscriptTail(payload) {
  const res = {
    latestCheckpointStep: -1,
    latestCtxTokens: 0,
    latestInputTokens: 0,
    latestCacheReadTokens: 0,
    latestPlannerStep: -1,
  };
  const tp = resolveTranscriptPath(payload);
  if (!tp) return res;
  const { text } = readTailText(tp, TRANSCRIPT_TAIL_BYTES);
  if (!text) return res;
  const lines = text.split(/\r?\n/);
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line[0] !== '{') continue;
    let obj;
    try {
      obj = JSON.parse(line);
    } catch {
      continue;
    }
    const step = Number(obj.step ?? obj.step_idx ?? obj.index ?? -1);
    const typ = String(obj.type || '');
    if (typ === 'CHECKPOINT' || typ === 'CORTEX_STEP_TYPE_CHECKPOINT') {
      if (step >= 0 && step > res.latestCheckpointStep) {
        res.latestCheckpointStep = step;
      }
    }
    const inp = Number(obj.input_tokens ?? obj.inputTokens ?? obj.usage?.input_tokens ?? 0);
    const cr = Number(obj.cache_read_tokens ?? obj.cacheReadTokens ?? obj.usage?.cache_read_tokens ?? 0);
    if (inp > 0 || cr > 0) {
      res.latestInputTokens = inp;
      res.latestCacheReadTokens = cr;
      res.latestCtxTokens = inp + cr;
      res.latestPlannerStep = step;
    }
  }
  return res;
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
    if (st && st.isFile()) return st.size / (1024 * 1024);
  }
  return 0;
}

function countRecent429ClustersInLog() {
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
  const hitTimestamps = [];

  for (const logPath of candidates) {
    const st = safeStat(logPath);
    if (!st || !st.isFile() || st.size === 0) continue;
    if (nowMs - st.mtimeMs > RECENT_429_WINDOW_MS + 60000) continue;
    const { text } = readTailText(logPath, LOG_TAIL_BYTES);
    if (!text) continue;
    for (const line of text.split(/\r?\n/)) {
      if (!/HTTP\s+429|ResourceExhausted.*429|status[:=]\s*429/i.test(line)) continue;
      const m = line.match(/[IWEF](\d{2})(\d{2})\s+(\d{2}):(\d{2}):(\d{2})/);
      if (m) {
        const dt = new Date(year, Number(m[1]) - 1, Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]));
        // Dec 31 -> Jan 1 year rollover guard
        if (dt.getTime() - nowMs > 24 * 3600 * 1000) {
          dt.setFullYear(year - 1);
        }
        const diff = nowMs - dt.getTime();
        if (diff >= -60000 && diff <= RECENT_429_WINDOW_MS) {
          hitTimestamps.push(dt.getTime());
        }
      } else {
        hitTimestamps.push(nowMs);
      }
    }
  }
  if (hitTimestamps.length === 0) return { clusters: 0, latestTs: 0 };
  hitTimestamps.sort((a, b) => a - b);
  let clusters = 1;
  let last = hitTimestamps[0];
  for (let i = 1; i < hitTimestamps.length; i++) {
    if (hitTimestamps[i] - last > 3000) {
      clusters++;
    }
    last = hitTimestamps[i];
  }
  return { clusters, latestTs: hitTimestamps[hitTimestamps.length - 1] };
}

function handlePostToolUse(payload, state, statePath) {
  const tc = payload.toolCall || {};
  const name = String(tc.name || '').toLowerCase();
  const args = (tc.args && typeof tc.args === 'object') ? tc.args : {};

  state.activeToolCount = (state.activeToolCount || 0) + 1;

  if (name === 'read_file') {
    const rawPath = String(args.Path || args.path || '');
    if (IMG_EXT_RE.test(rawPath)) {
      state.activeTotalImgCount = (state.activeTotalImgCount || 0) + 1;
      const imgOpts = args.ImageOptions || args.imageOptions || {};
      const res = String(imgOpts.MediaResolution || imgOpts.mediaResolution || 'high').toLowerCase();
      if (res === 'high') {
        state.activeHighImgCount = (state.activeHighImgCount || 0) + 1;
      }
    }
  } else if (name === 'edit_file' || name === 'write_file') {
    const rawPath = args.Path || args.path || args.TargetFile || '';
    if (rawPath && typeof rawPath === 'string') {
      const norm = path.normalize(rawPath).toLowerCase();
      state.editsSinceLastDcc = (state.editsSinceLastDcc || 0) + 1;
      state.turnFileCounts = state.turnFileCounts || {};
      state.turnFileCounts[norm] = (state.turnFileCounts[norm] || 0) + 1;

      state.turnFileRegions = state.turnFileRegions || {};
      state.turnFileRegions[norm] = state.turnFileRegions[norm] || {};
      const sig = extractEditRegionSig(name, args);
      state.turnFileRegions[norm][sig] = (state.turnFileRegions[norm][sig] || 0) + 1;

      state.displayNames = state.displayNames || {};
      state.displayNames[norm] = path.basename(rawPath);

      if (name === 'write_file') {
        const content = String(args.Content || args.content || '');
        const lineCount = content ? content.split(/\r?\n/).length : 0;
        if (lineCount > LARGE_WRITE_LINES && /\.(?:py|js|ts|cpp|cs|hlsl|glsl|ps1)$/i.test(rawPath)) {
          state.turnLargeWrites = state.turnLargeWrites || [];
          state.turnLargeWrites.push({ file: path.basename(rawPath), lines: lineCount });
        }
      }
    }
  } else if (name === 'run_command') {
    const cmd = String(args.CommandLine || args.commandLine || '');
    const m = cmd.match(HEAVY_DCC_RE);
    if (m) {
      const binKey = m[1].toLowerCase().replace(/\.exe$/i, '');
      state.turnDccCounts = state.turnDccCounts || {};
      state.turnDccCounts[binKey] = (state.turnDccCounts[binKey] || 0) + 1;

      const stageSig = extractDccStageSig(cmd);
      state.turnDccDistinctStages = state.turnDccDistinctStages || {};
      const stages = state.turnDccDistinctStages[binKey] || [];
      if (!stages.includes(stageSig)) stages.push(stageSig);
      state.turnDccDistinctStages[binKey] = stages;

      state.lastDccStage = state.lastDccStage || {};
      state.consecutiveSameStageNoEdit = state.consecutiveSameStageNoEdit || {};
      if (state.lastDccStage[binKey] === stageSig && (state.editsSinceLastDcc || 0) === 0) {
        state.consecutiveSameStageNoEdit[binKey] = (state.consecutiveSameStageNoEdit[binKey] || 1) + 1;
      } else {
        state.lastDccStage[binKey] = stageSig;
        state.consecutiveSameStageNoEdit[binKey] = 1;
      }
      state.editsSinceLastDcc = 0;

      const errFp = extractErrorFingerprint(payload);
      if (errFp) {
        state.turnDccErrors = state.turnDccErrors || {};
        state.turnDccErrors[binKey] = state.turnDccErrors[binKey] || {};
        state.turnDccErrors[binKey][errFp] = (state.turnDccErrors[binKey][errFp] || 0) + 1;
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
  const injectSteps = [];

  state.activeAlerted = state.activeAlerted || {};
  state.turnFileCounts = state.turnFileCounts || {};
  state.turnFileRegions = state.turnFileRegions || {};
  state.turnDccCounts = state.turnDccCounts || {};
  state.turnDccErrors = state.turnDccErrors || {};
  state.turnDccDistinctStages = state.turnDccDistinctStages || {};
  state.turnLargeWrites = state.turnLargeWrites || [];
  state.turnAlerted = state.turnAlerted || {};
  state.displayNames = state.displayNames || {};

  if (invNum === 0) {
    // Reset per-turn trackers
    state.turnFileCounts = {};
    state.turnFileRegions = {};
    state.turnDccCounts = {};
    state.turnDccErrors = {};
    state.turnDccDistinctStages = {};
    state.turnLargeWrites = [];
    state.turnCuaCount = 0;
    state.turnAlerted = {};
    state.editsSinceLastDcc = 0;
    state.lastDccStage = {};
    state.consecutiveSameStageNoEdit = {};

    // Read real active token & CHECKPOINT state from transcript.jsonl tail
    const tr = inspectTranscriptTail(payload);
    if (tr.latestCheckpointStep >= 0 && tr.latestCheckpointStep > (state.lastCheckpointStep ?? -1)) {
      state.lastCheckpointStep = tr.latestCheckpointStep;
      state.activeToolCount = 0;
      state.activeHighImgCount = 0;
      state.activeTotalImgCount = 0;
      state.activeAlerted = {};
    }

    const bullets = [];

    // 1. Real Active Context Threshold (monotonic one-shot per tier)
    if (tr.latestCtxTokens >= ACTIVE_CTX_HIGH && !state.activeAlerted.ctx_high) {
      state.activeAlerted.ctx_high = true;
      state.activeAlerted.ctx_soft = true;
      bullets.push(`Active context reached **${Math.round(tr.latestCtxTokens / 1000)}K tokens** (high tier). Run \`agy_hygiene.py handoff\` or \`/compact\` now to prevent a costly >5m TTL cache-miss cliff.`);
    } else if (tr.latestCtxTokens >= ACTIVE_CTX_SOFT && !state.activeAlerted.ctx_soft) {
      state.activeAlerted.ctx_soft = true;
      bullets.push(`Active context is **${Math.round(tr.latestCtxTokens / 1000)}K tokens** (soft tier). Plan a \`/compact\` or fresh thread handoff before your next long render or >5m pause.`);
    }

    // 2. Cold Cache TTL Miss Detector (one-shot per planner step)
    if (
      tr.latestCacheReadTokens === 0 &&
      tr.latestInputTokens >= COLD_MISS_WARN &&
      tr.latestPlannerStep !== state.lastColdMissStep
    ) {
      state.lastColdMissStep = tr.latestPlannerStep;
      bullets.push(`Detected cold cache re-prefill (**${Math.round(tr.latestInputTokens / 1000)}K uncached tokens**). Keep long renders <=90s or run \`agy_hygiene.py handoff\` before >5m breaks.`);
    }

    // 3. Post-Compact Active High-Res Image Budget (monotonic one-shot per bucket)
    const highImgs = state.activeHighImgCount || 0;
    if (highImgs >= HIGH_IMG_WARN) {
      const bucket = Math.floor(highImgs / HIGH_IMG_WARN) * HIGH_IMG_WARN;
      if (!state.activeAlerted[`img_${bucket}`]) {
        state.activeAlerted[`img_${bucket}`] = true;
        bullets.push(`Loaded **${highImgs} high-res images** since last checkpoint. Stitch 4 views with \`agy_hygiene.py sheet\` and read at \`MediaResolution: "medium"\` (8-12x visual savings).`);
      }
    }

    // 4. Post-Compact Active Tool Steps (monotonic one-shot per bucket)
    const steps = state.activeToolCount || 0;
    if (steps >= STEP_WARN) {
      const bucket = Math.floor(steps / STEP_WARN) * STEP_WARN;
      if (!state.activeAlerted[`steps_${bucket}`]) {
        state.activeAlerted[`steps_${bucket}`] = true;
        bullets.push(`Accumulated **${steps} tool steps** since last checkpoint. Batch remaining checks into 1 script and hand off to a fresh thread at the next milestone.`);
      }
    }

    // 5. Deduplicated Recent HTTP 429 Clusters (fires only when new 429 cluster appears)
    const r429 = countRecent429ClustersInLog();
    if (r429.clusters > 0 && r429.latestTs > (state.last429AlertTs || 0)) {
      state.last429AlertTs = r429.latestTs;
      bullets.push(`Detected **${r429.clusters} HTTP 429 burst(s)** in last 15 min. Keep concurrent Neon subagents <=2 and avoid rapid parallel loops.`);
    }

    // 6. One-time informational note if raw .db >= DB_INFO_MB (never repeats)
    if (!state.dbNotifiedOnce) {
      const dbMB = findConversationDbSizeMB(payload.conversationId);
      if (dbMB >= DB_INFO_MB) {
        state.dbNotifiedOnce = true;
        bullets.push(`History file \`.db\` is **${dbMB.toFixed(1)} MB** (SQLite retains pre-compact blobs). Use \`agy_hygiene.py handoff\` when starting your next milestone.`);
      }
    }

    // Merge into AT MOST 1 cache-safe UI card per turn (systemMessage: "")
    if (bullets.length > 0) {
      const body = bullets.length === 1
        ? `> **Quota Guard v1.4**: ${bullets[0]}`
        : `> **Quota Guard v1.4**:\n${bullets.map((b) => `> - ${b}`).join('\n')}`;
      injectSteps.push({
        systemMessage: {
          systemMessage: '',
          metadata: { user_markdown: body },
        },
      });
    }
  } else {
    // Mid-turn soft/strong circuit breakers
    for (const [normPath, turnCount] of Object.entries(state.turnFileCounts)) {
      const fname = state.displayNames[normPath] || path.basename(normPath);
      const regionMap = state.turnFileRegions[normPath] || {};
      const maxSameRegion = Math.max(0, ...Object.values(regionMap));

      const prevRegion = state.turnAlerted[`file_region:${normPath}`] || 0;
      if (maxSameRegion >= SAME_REGION_LOOP_THRESHOLD && maxSameRegion >= prevRegion + SAME_REGION_LOOP_THRESHOLD) {
        state.turnAlerted[`file_region:${normPath}`] = maxSameRegion;
        injectSteps.push({
          systemMessage: {
            systemMessage: `[quota-guard Circuit Breaker] Same code block in '${fname}' edited ${maxSameRegion}x consecutively. STOP tweaking constants: derive first-order root cause and switch approach.`,
          },
        });
        continue;
      }

      const prevProg = state.turnAlerted[`file_prog:${normPath}`] || 0;
      if (turnCount >= PROGRESSIVE_FILE_THRESHOLD && turnCount >= prevProg + PROGRESSIVE_FILE_THRESHOLD) {
        state.turnAlerted[`file_prog:${normPath}`] = turnCount;
        injectSteps.push({
          systemMessage: {
            systemMessage: `[quota-guard Checkpoint] '${fname}' edited ${turnCount}x across ${Object.keys(regionMap).length} regions this turn. Batch remaining edits into one cohesive pass.`,
          },
        });
      }
    }

    for (const [binKey, dccCount] of Object.entries(state.turnDccCounts)) {
      const errMap = state.turnDccErrors[binKey] || {};
      const maxSameErr = Math.max(0, ...Object.values(errMap));
      const sameStageNoEdit = (state.consecutiveSameStageNoEdit && state.consecutiveSameStageNoEdit[binKey]) || 0;
      const distinctStages = (state.turnDccDistinctStages[binKey] || []).length;

      const prevSameErr = state.turnAlerted[`dcc_same_err:${binKey}`] || 0;
      if (maxSameErr >= DCC_SAME_ERR_THRESHOLD && maxSameErr >= prevSameErr + DCC_SAME_ERR_THRESHOLD) {
        state.turnAlerted[`dcc_same_err:${binKey}`] = maxSameErr;
        injectSteps.push({
          systemMessage: {
            systemMessage: `[quota-guard Circuit Breaker] '${binKey}' hit the SAME error ${maxSameErr}x. STOP blind retries and diagnose the exact root cause.`,
          },
        });
        continue;
      }

      const prevNoEdit = state.turnAlerted[`dcc_noedit:${binKey}`] || 0;
      if (sameStageNoEdit >= DCC_NOEDIT_REPEAT_THRESHOLD && sameStageNoEdit >= prevNoEdit + DCC_NOEDIT_REPEAT_THRESHOLD) {
        state.turnAlerted[`dcc_noedit:${binKey}`] = sameStageNoEdit;
        injectSteps.push({
          systemMessage: {
            systemMessage: `[quota-guard Circuit Breaker] '${binKey}' re-ran the identical stage ${sameStageNoEdit}x with zero intervening file edits. Inspect output or change strategy.`,
          },
        });
        continue;
      }

      const prevProg = state.turnAlerted[`dcc_prog:${binKey}`] || 0;
      if (dccCount >= DCC_PROGRESSIVE_THRESHOLD && dccCount >= prevProg + DCC_PROGRESSIVE_THRESHOLD) {
        state.turnAlerted[`dcc_prog:${binKey}`] = dccCount;
        injectSteps.push({
          systemMessage: {
            systemMessage: `[quota-guard Checkpoint] '${binKey}' launched ${dccCount}x across ${distinctStages} stages this turn. Consolidate remaining stages into one runner script.`,
          },
        });
      }
    }

    if (state.turnLargeWrites.length > 0 && !state.turnAlerted['large_write']) {
      state.turnAlerted['large_write'] = state.turnLargeWrites.length;
      const lw = state.turnLargeWrites[state.turnLargeWrites.length - 1];
      injectSteps.push({
        systemMessage: {
          systemMessage: `[quota-guard Timeout Guard] '${lw.file}' was written with ${lw.lines} lines (>${LARGE_WRITE_LINES}). Split future complex scripts into <=300-line modules to prevent 5m0s SSE stream timeouts.`,
        },
      });
    }

    const cuaCount = state.turnCuaCount || 0;
    const prevCua = state.turnAlerted['cua:actions'] || 0;
    if (cuaCount >= CUA_LOOP_THRESHOLD && cuaCount >= prevCua + CUA_LOOP_THRESHOLD) {
      state.turnAlerted['cua:actions'] = cuaCount;
      injectSteps.push({
        systemMessage: {
          systemMessage: `[quota-guard Circuit Breaker] ${cuaCount} desktop GUI actions this turn. Re-verify focus/DPI or switch to a CLI/API path.`,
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
