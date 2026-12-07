import * as vscode from 'vscode';
import { CompanyLLM, SECRET_KEY } from './companyLlm';
import { HelperRouter, HelperTask } from './helper';
import { selectModel } from './modelPicker';
import { Budget, TurnStats, fmt } from './budget';
import { extractTurns, summarizeOlder, gatherCode, hasSelection, Turn, currentCode } from './context';
import { splitPromptAndLog, trimLog, digestKeepsKeys } from './logTrimmer';
import { protectCode, restoreCode, hasCodeFence, hasVietnamese, stripCode, maskCodeBlocks } from './codeGuard';
import { registerTools } from './tools';
import { registerFigmaMcp } from './figmaMcp';
import { registerDeviceTools } from './device';
import { COPILOT_RULES, ROUTER_SYSTEM, ANSWER_SYSTEM, SPEC_SYSTEM, LOG_SYSTEM, VI_RULE, TRANSLATE_SYSTEM } from './prompts';

let company: CompanyLLM;
let helper: HelperRouter;
let budget: Budget;
let storageDir: vscode.Uri | undefined;

export function activate(ctx: vscode.ExtensionContext) {
  company = new CompanyLLM(ctx.secrets);
  budget = new Budget(ctx.workspaceState);
  helper = new HelperRouter(company, (inTok, outTok) => budget.addHelper(inTok, outTok));
  storageDir = ctx.globalStorageUri;

  const participant = vscode.chat.createChatParticipant('tokenGuard.lean', handler);
  participant.iconPath = vscode.Uri.joinPath(ctx.extensionUri, 'media', 'icon.png');

  ctx.subscriptions.push(
    participant,
    ...registerTools({ saveFullLog, onSaved: (o, k) => budget.addToolSaving(o, k) }),
    ...registerFigmaMcp(),
    ...registerDeviceTools(),
    vscode.commands.registerCommand('tokenGuard.customizeAgent', () => customizeAgent(ctx)),
    vscode.commands.registerCommand('tokenGuard.setApiKey', async () => {
      const key = await vscode.window.showInputBox({
        prompt: 'API key for the company model (leave empty to remove it)',
        password: true,
        ignoreFocusOut: true,
      });
      if (key === undefined) {
        return;
      }
      if (key) {
        await ctx.secrets.store(SECRET_KEY, key);
        vscode.window.showInformationMessage('Token Guard: API key saved.');
      } else {
        await ctx.secrets.delete(SECRET_KEY);
        vscode.window.showInformationMessage('Token Guard: API key removed.');
      }
    }),
    vscode.commands.registerCommand('tokenGuard.testCompany', async () => {
      try {
        const t0 = Date.now();
        const r = await company.complete('Reply with exactly: OK', 'ping', { maxTokens: 5 });
        vscode.window.showInformationMessage(`Token Guard: company model replied "${r}" (${Date.now() - t0} ms)`);
      } catch (e: any) {
        vscode.window.showErrorMessage(`Token Guard: company model failed — ${e?.message ?? e}`);
      }
    }),
    vscode.commands.registerCommand('tokenGuard.testHelper', async () => {
      try {
        const t0 = Date.now();
        const r = await helper.complete('test', 'Reply with exactly: OK', 'ping', { maxTokens: 5 });
        const via = helper.lastSource === 'copilot' ? `fallback model "${helper.lastModelName}" (counts as Copilot tokens)` : 'company model';
        vscode.window.showInformationMessage(`Token Guard: helper replied "${r}" via ${via} (${Date.now() - t0} ms)`);
      } catch (e: any) {
        vscode.window.showErrorMessage(`Token Guard: helper unavailable — ${e?.message ?? e}`);
      }
    }),
    vscode.commands.registerCommand('tokenGuard.selectHelperModel', () => selectModel('helper')),
    vscode.commands.registerCommand('tokenGuard.selectLeanModel', () => selectModel('lean')),
    vscode.commands.registerCommand('tokenGuard.resetBudget', () => {
      budget.reset();
      vscode.window.showInformationMessage('Token Guard: budget reset.');
    }),
    vscode.commands.registerCommand('tokenGuard.openFullLog', async (file?: string) => {
      if (file) {
        await vscode.window.showTextDocument(vscode.Uri.file(file), { preview: true });
      } else {
        vscode.window.showInformationMessage('Token Guard: no saved log yet. Paste a log into @lean first.');
      }
    }),
    vscode.commands.registerCommand('tokenGuard.showStats', async () => {
      const doc = await vscode.workspace.openTextDocument({ content: statsReport(), language: 'markdown' });
      await vscode.commands.executeCommand('markdown.showPreview', doc.uri);
    }),
  );
}

export function deactivate() {}

function statsReport(): string {
  return budget.report(company.usage, helper.copilotUsage, helper.describe());
}

function cfg() {
  const c = vscode.workspace.getConfiguration('tokenGuard');
  return {
    keepRecent: c.get<number>('history.keepRecentTurns') ?? 3,
    router: c.get<boolean>('router.enabled') ?? true,
    specMode: c.get<'auto' | 'always' | 'never'>('spec.rewrite') ?? 'auto',
    logMin: c.get<number>('log.minLines') ?? 20,
    logAiAbove: c.get<number>('log.aiDigestAboveLines') ?? 80,
    maxLines: c.get<number>('context.maxLines') ?? 200,
    outLang: c.get<'auto' | 'vi' | 'en' | 'translate'>('output.language') ?? 'auto',
    maskOldCode: c.get<boolean>('history.maskOldCode') ?? true,
    keepCodeTurns: c.get<number>('history.keepCodeTurns') ?? 1,
    specMinTokens: c.get<number>('spec.minTokens') ?? 150,
  };
}

async function pickModel(request: vscode.ChatRequest): Promise<vscode.LanguageModelChat> {
  // a fixed model from settings wins (e.g. force a cheaper model for @lean)
  const mc = vscode.workspace.getConfiguration('tokenGuard.model');
  const vendor = (mc.get<string>('vendor') ?? '').trim();
  const family = (mc.get<string>('family') ?? '').trim();
  if (vendor || family) {
    const [m] = await vscode.lm.selectChatModels({ ...(vendor ? { vendor } : {}), ...(family ? { family } : {}) });
    if (m) {
      return m;
    }
  }
  if (request.model) {
    return request.model;
  }
  const [m] = await vscode.lm.selectChatModels({ vendor: 'copilot' });
  if (!m) {
    throw new Error('No Copilot model found. Are you signed in to GitHub Copilot?');
  }
  return m;
}

/** Short label for notes and progress messages. */
function helperLabel(task: HelperTask): string {
  return helper.sourceFor(task) === 'copilot' ? 'Copilot helper' : 'company model';
}

const handler: vscode.ChatRequestHandler = async (request, chatCtx, stream, cancel) => {
  const c = cfg();

  if (request.command === 'stats') {
    stream.markdown(statsReport());
    return;
  }

  const turns = extractTurns(chatCtx.history);

  // ---------- 1. ROUTER ----------
  let route: 'code' | 'knowledge' = 'code';
  if (request.command === 'ask') {
    route = 'knowledge';
  } else if (
    !request.command &&
    c.router &&
    helper.available('router') &&
    !hasSelection() &&
    request.references.length === 0 &&
    !hasCodeFence(request.prompt)
  ) {
    stream.progress(`Classifying the question (${helperLabel('router')})...`);
    try {
      const r = (await helper.complete('router', ROUTER_SYSTEM, request.prompt, { maxTokens: 3 }, cancel)).toLowerCase();
      route = r.includes('knowledge') ? 'knowledge' : 'code';
    } catch {
      route = 'code';
    }
  }

  if (route === 'knowledge') {
    if (!helper.available('answer')) {
      if (request.command === 'ask') {
        stream.markdown(
          '⚠️ No helper model available. Configure `tokenGuard.company.baseUrl` and `tokenGuard.company.model`, ' +
            'or allow the Copilot helper (`tokenGuard.helper.provider` = `auto`/`copilot` and add `answer` to `tokenGuard.helper.copilotTasks`).',
        );
        return;
      }
    } else {
      stream.progress(`Answering with the ${helperLabel('answer')}...`);
      const recentQa = turns
        .slice(-2)
        .map((t) => `Q: ${stripCode(t.user)}\nA: ${stripCode(t.assistant).slice(0, 800)}`)
        .join('\n\n');
      try {
        const ans = await helper.complete(
          'answer',
          ANSWER_SYSTEM,
          recentQa ? `Earlier context:\n${recentQa}\n\nQuestion:\n${request.prompt}` : request.prompt,
          { maxTokens: 1500, temperature: 0.2 },
          cancel,
        );
        stream.markdown(ans);
        const via =
          helper.lastSource === 'copilot'
            ? `Answered by the Copilot helper (${helper.lastModelName}) — counted in the budget.`
            : 'Answered by the company model — 0 Copilot tokens.';
        stream.markdown(`\n\n---\n_🛡️ ${via} Need code? Use \`/code\`._`);
        budget.record({ mode: 'helper', parts: {}, copilotIn: 0, copilotOut: 0, rawEstimate: 0, companyCalls: 1, notes: [] });
        return;
      } catch (e: any) {
        stream.markdown(`_Helper model failed (${e?.message ?? e}); sending to Copilot instead..._\n\n`);
      }
    }
  }

  const model = await pickModel(request);
  const count = async (s: string) => (s ? model.countTokens(s, cancel) : 0);
  const code = await gatherCode(request, c.maxLines);

  // ---------- RAW MODE (baseline for comparison) ----------
  if (request.command === 'raw') {
    const msgs: vscode.LanguageModelChatMessage[] = [];
    for (const t of turns) {
      msgs.push(vscode.LanguageModelChatMessage.User(t.user), vscode.LanguageModelChatMessage.Assistant(t.assistant));
    }
    const finalUser = code ? `${request.prompt}\n\n${code}` : request.prompt;
    msgs.push(vscode.LanguageModelChatMessage.User(finalUser));
    let inTok = 0;
    for (const m of msgs) {
      inTok += await model.countTokens(m, cancel);
    }
    const out = await send(model, msgs, stream, cancel);
    const outTok = await count(out);
    budget.record({ mode: 'raw', parts: { 'everything (uncompressed)': inTok }, copilotIn: inTok, copilotOut: outTok, rawEstimate: inTok, companyCalls: 0, notes: [] });
    stream.markdown(`\n\n_🛡️ raw: in ${fmt(inTok)} · out ${fmt(outTok)}_`);
    return;
  }

  // ---------- 2. COMPRESS CONTEXT ----------
  const notes: string[] = [];

  // output language is decided from the ORIGINAL prompt (before it becomes an English spec)
  const userWritesVi = hasVietnamese(request.prompt);
  const canTranslate = helper.available('translate');
  const translateAfter = c.outLang === 'translate' && userWritesVi && canTranslate;
  const viDirect = c.outLang === 'vi' || (c.outLang === 'auto' && userWritesVi) || (c.outLang === 'translate' && userWritesVi && !canTranslate);
  const rules = viDirect ? `${COPILOT_RULES}\n${VI_RULE}` : COPILOT_RULES;

  // 2a. history
  const older = turns.slice(0, Math.max(0, turns.length - c.keepRecent));
  const recent = turns.slice(-c.keepRecent);
  let summary = '';
  let olderRaw: Turn[] = [];
  if (older.length) {
    if (helper.available('summary')) {
      stream.progress(`Summarizing ${older.length} older turn(s) (${helperLabel('summary')})...`);
      try {
        summary = await summarizeOlder(
          { complete: (s, u, o, k) => helper.complete('summary', s, u, o, k) },
          older,
          cancel,
        );
        notes.push(`History: ${older.length} older turn(s) summarized by the ${helper.lastSource === 'copilot' ? 'Copilot helper' : 'company model'}`);
      } catch (e: any) {
        notes.push(`History summary failed → older turns sent as is (${e?.message ?? e})`);
        olderRaw = older;
      }
    } else {
      olderRaw = older; // no helper available → keep full history
    }
  }

  // 2b. log
  let instruction = request.prompt;
  let logBlock = '';
  let fullLogFile: string | undefined;
  const { instruction: instr, log, kind: logKind } = splitPromptAndLog(request.prompt, c.logMin);
  if (log.length) {
    instruction = instr;
    const trimmed = trimLog(log, logKind);
    logBlock = trimmed.text;
    notes.push(`Log (${logKind}): ${trimmed.originalLines} → ${trimmed.keptLines} lines (rules)`);
    fullLogFile = await saveFullLog(log.join('\n'));
    if (helper.available('logDigest') && trimmed.keptLines > c.logAiAbove) {
      stream.progress(`Condensing the log (${helperLabel('logDigest')})...`);
      try {
        const digest = await helper.complete('logDigest', LOG_SYSTEM, trimmed.text, { maxTokens: 800 }, cancel);
        if (digest && digestKeepsKeys(digest, trimmed.keyTokens)) {
          logBlock = digest;
          notes.push(`Log: condensed by the helper to ${digest.split('\n').length} lines`);
        } else {
          notes.push('Log: helper digest dropped an exception → kept the rule-filtered log');
        }
      } catch {
        /* keep the rule-filtered log */
      }
    }
  }

  // 2c. English spec — benchmark: rewriting short prompts saves little but caused the only error, so only long prompts
  let spec = instruction;
  const instrTok = instruction.trim() ? await count(instruction) : 0;
  const canSpec = helper.available('spec');
  const wantSpec =
    canSpec &&
    (c.specMode === 'always' ||
      (c.specMode === 'auto' && instrTok >= c.specMinTokens && (hasVietnamese(instruction) || instruction.length > 600)));
  if (c.specMode === 'auto' && canSpec && instrTok > 0 && instrTok < c.specMinTokens) {
    notes.push(`Spec: original prompt kept (${instrTok} < ${c.specMinTokens} tokens)`);
  }
  if (wantSpec && instruction.trim()) {
    stream.progress(`Rewriting the request as a spec (${helperLabel('spec')})...`);
    const p = protectCode(instruction);
    try {
      const out = await helper.complete('spec', SPEC_SYSTEM, p.text, { maxTokens: 500 }, cancel);
      const restored = out ? restoreCode(out, p.blocks) : null;
      if (restored) {
        spec = restored;
      } else {
        notes.push('Spec: helper dropped a code placeholder → original prompt used');
      }
    } catch {
      /* use the original prompt */
    }
  }

  // ---------- 3. BUILD MESSAGES ----------
  const msgs: vscode.LanguageModelChatMessage[] = [vscode.LanguageModelChatMessage.User(rules)];
  const parts: Record<string, number> = { rules: await count(rules) };

  if (summary) {
    const s = `Summary of earlier conversation:\n${summary}`;
    msgs.push(vscode.LanguageModelChatMessage.User(s));
    parts['history (summary)'] = await count(s);
  }
  let histTok = 0;
  // history keeps the ORIGINAL prompts (long logs included) → filter logs in history with rules, no AI tokens
  const slimTurn = (t: Turn): Turn => {
    const { instruction: ins, log: lg, kind } = splitPromptAndLog(t.user, c.logMin);
    return lg.length ? { user: `${ins}\n\`\`\`\n${trimLog(lg, kind).text}\n\`\`\``, assistant: t.assistant } : t;
  };
  // mask code in older answers (already applied to files) except the last keepCodeTurns turns; the file is the source of truth
  const histTurns = [...olderRaw, ...recent].map(slimTurn);
  const maskedFiles = new Set<string>();
  const maskedSymbols = new Set<string>();
  let maskedBlocks = 0;
  if (c.maskOldCode) {
    const cut = histTurns.length - Math.max(0, c.keepCodeTurns);
    for (let i = 0; i < cut; i++) {
      const m = maskCodeBlocks(histTurns[i].assistant);
      if (m.maskedBlocks) {
        histTurns[i] = { user: histTurns[i].user, assistant: m.text };
        m.files.forEach((f) => maskedFiles.add(f));
        m.symbols.forEach((s) => maskedSymbols.add(s));
        maskedBlocks += m.maskedBlocks;
      }
    }
  }
  for (const t of histTurns) {
    msgs.push(vscode.LanguageModelChatMessage.User(t.user), vscode.LanguageModelChatMessage.Assistant(t.assistant));
    histTok += (await count(t.user)) + (await count(t.assistant));
  }
  if (histTok) {
    parts['history (recent)'] = histTok;
  }

  let current = '';
  if (maskedBlocks) {
    current = await currentCode([...maskedFiles], [...maskedSymbols], c.maxLines, code);
    notes.push(
      `History: masked ${maskedBlocks} old code block(s)` +
        (current ? `, attached current code from ${maskedFiles.size || 'the active editor'} file(s)` : ''),
    );
  }
  const finalParts = [spec];
  if (code) {
    finalParts.push(`Relevant code:\n${code}`);
  }
  if (current) {
    finalParts.push(`Current code (latest version on disk — older code in this chat is outdated):\n${current}`);
  }
  if (logBlock) {
    finalParts.push(
      `Log (filtered by rules, ${log.length} → ${logBlock.split('\n').length} lines; full log kept by the user — if a needed detail is missing, ask for that specific part instead of guessing):\n\`\`\`\n${logBlock}\n\`\`\``,
    );
  }
  const finalUser = finalParts.join('\n\n');
  msgs.push(vscode.LanguageModelChatMessage.User(finalUser));
  parts['request / spec'] = await count(spec);
  if (code) {
    parts['code context'] = await count(code);
  }
  if (current) {
    parts['current code (replaces old code)'] = await count(current);
  }
  if (logBlock) {
    parts['log'] = await count(logBlock);
  }

  const inTok = Object.values(parts).reduce((a, b) => a + b, 0);

  // estimate if sent uncompressed
  const rawText = turns.map((t) => t.user + t.assistant).join('') + request.prompt + code;
  const rawEstimate = await count(rawText);

  // ---------- 4. BUDGET CHECK ----------
  if (budget.used + inTok > budget.limit) {
    stream.markdown(
      `⛔ Over budget: ${fmt(budget.used)} used + ${fmt(inTok)} for this turn > ${fmt(budget.limit)}.\n\n` +
        `Tip: start a new chat, attach less code, or run **Token Guard: Reset Budget** / raise \`tokenGuard.budget.limit\`.`,
    );
    return;
  }
  if ((budget.used + inTok) / budget.limit >= 0.7) {
    stream.markdown(`_⚠️ ${Math.round(((budget.used + inTok) / budget.limit) * 100)}% of the budget used._\n\n`);
  }

  // ---------- 5. SEND TO COPILOT ----------
  if (translateAfter) {
    stream.progress('Copilot is answering (in English)...');
  }
  const out = await send(model, msgs, stream, cancel, !translateAfter);
  const outTok = await count(out);
  if (translateAfter) {
    stream.progress(`Translating to Vietnamese (${helperLabel('translate')})...`);
    stream.markdown(await translateToVi(out, notes, cancel));
  }
  notes.push(`Language: ${translateAfter ? 'EN → VI translated by the helper' : viDirect ? 'Copilot answered in Vietnamese' : 'English'}`);

  const stats: TurnStats = { mode: 'lean', parts, copilotIn: inTok, copilotOut: outTok, rawEstimate, companyCalls: 0, notes };
  budget.record(stats);
  const saved = Math.max(0, rawEstimate - inTok);
  stream.markdown(
    `\n\n_🛡️ in ${fmt(inTok)} · out ${fmt(outTok)}` +
      (saved > 0 ? ` · saved ~${fmt(saved)}` : '') +
      ` · total ${fmt(budget.used)}/${fmt(budget.limit)} — \`/stats\` for details_`,
  );
  if (fullLogFile) {
    stream.button({ command: 'tokenGuard.openFullLog', title: 'Open full log', arguments: [fullLogFile] });
  }
};

/** Recovery path: the filtered log is always saved verbatim (lesson from GitHub's RTK experiment). */
async function saveFullLog(text: string): Promise<string | undefined> {
  if (!storageDir) {
    return undefined;
  }
  try {
    const dir = vscode.Uri.joinPath(storageDir, 'logs');
    await vscode.workspace.fs.createDirectory(dir);
    const file = vscode.Uri.joinPath(dir, `log-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`);
    await vscode.workspace.fs.writeFile(file, Buffer.from(text, 'utf8'));
    return file.fsPath;
  } catch {
    return undefined;
  }
}

async function send(
  model: vscode.LanguageModelChat,
  msgs: vscode.LanguageModelChatMessage[],
  stream: vscode.ChatResponseStream,
  cancel: vscode.CancellationToken,
  live = true,
): Promise<string> {
  try {
    const res = await model.sendRequest(msgs, { justification: 'Token Guard sends the compressed request to Copilot' }, cancel);
    let out = '';
    for await (const chunk of res.text) {
      out += chunk;
      if (live) {
        stream.markdown(chunk);
      }
    }
    return out;
  } catch (e) {
    if (e instanceof vscode.LanguageModelError) {
      stream.markdown(`⚠️ Copilot error: ${e.message} (${e.code})`);
      return '';
    }
    throw e;
  }
}

/** Translate the prose to Vietnamese with the helper; code is protected by placeholders. */
async function translateToVi(out: string, notes: string[], cancel: vscode.CancellationToken): Promise<string> {
  const p = protectCode(out);
  const prose = p.text.replace(/⟦CODE_\d+⟧/g, '').trim();
  if (prose.length < 40) {
    return out; // almost only code → nothing to translate
  }
  try {
    const vi = await helper.complete('translate', TRANSLATE_SYSTEM, p.text, { maxTokens: 2000 }, cancel);
    const restored = vi ? restoreCode(vi, p.blocks) : null;
    if (restored) {
      return restored;
    }
    notes.push('Translation: helper dropped a code block → English answer kept');
  } catch (e: any) {
    notes.push(`Translation failed (${e?.message ?? e}) → English answer kept`);
  }
  return out;
}

/** Copy the bundled Lean agent into .github/agents so the user can change its tools and instructions. */
async function customizeAgent(ctx: vscode.ExtensionContext) {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri;
  if (!root) {
    vscode.window.showWarningMessage('Token Guard: open a folder first.');
    return;
  }
  const target = vscode.Uri.joinPath(root, '.github', 'agents', 'lean-custom.agent.md');
  try {
    await vscode.workspace.fs.stat(target);
  } catch {
    const src = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(ctx.extensionUri, 'agents', 'lean.agent.md'));
    const textSrc = new TextDecoder().decode(src).replace(/^name:.*$/m, 'name: Lean (custom)');
    await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(root, '.github', 'agents'));
    await vscode.workspace.fs.writeFile(target, Buffer.from(textSrc, 'utf8'));
  }
  await vscode.window.showTextDocument(target);
  vscode.window.showInformationMessage('Token Guard: edit "tools:" and the instructions, then pick "Lean (custom)" in the agents dropdown.');
}
