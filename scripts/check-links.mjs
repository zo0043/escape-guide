#!/usr/bin/env node
// 来源链接失效巡检脚本（独立巡检，不阻塞离线构建）
//
// 用途：定期扫描全部条目「来源」节中的外部 URL，检测死链（404/410/5xx）、
//       异常重定向与连接超时，输出可读摘要及可选 Markdown 报告。
//
// 用法：
//   node scripts/check-links.mjs
//   node scripts/check-links.mjs --out docs/audit/linkrot-latest.md
//   node scripts/check-links.mjs --limit 20   # 仅抽检前 20 个 URL（调试用）
//
// 注意：本脚本需要联网，不纳入 npm run build，以免污染离线可复现构建。
import fs from 'node:fs';
import path from 'node:path';
import { loadEntries, splitSections } from '../src/lib/entries.mjs';

const argv = process.argv.slice(2);
const getArg = (flag) => {
  const i = argv.indexOf(flag);
  if (i >= 0 && argv[i + 1]) return argv[i + 1];
  const pref = argv.find((a) => a.startsWith(`${flag}=`));
  return pref ? pref.slice(flag.length + 1) : null;
};
const OUT_FILE = getArg('--out');
const LIMIT = Number(getArg('--limit') || 0);
const TIMEOUT_MS = 12000;
const CONCURRENCY = 6;

const entries = loadEntries();
// url -> Set<entry.file>
const urlMap = new Map();

const URL_RE = /https?:\/\/[^\s<>`"'（）【】「」『』，。；、）]+/g;

for (const e of entries) {
  const sections = splitSections(e.body);
  let src = sections.get('来源') ?? '';
  // 剥除代码块（curl 重跑命令常含模板/API参数，但真实出处 URL 都在来源条目正文里）
  src = src.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, '');
  for (const m of src.matchAll(URL_RE)) {
    const clean = m[0].replace(/[.,;:!?)]+$/, '');
    if (!urlMap.has(clean)) urlMap.set(clean, new Set());
    urlMap.get(clean).add(e.file);
  }
}

let targets = [...urlMap.keys()].sort();
if (LIMIT > 0) targets = targets.slice(0, LIMIT);

console.log(`🔍 开始巡检来源 URL：共 ${targets.length} 个（来自 ${entries.length} 条目，并发 ${CONCURRENCY}，超时 ${TIMEOUT_MS / 1000}s）`);

async function probe(url) {
  const headers = {
    'user-agent': 'Mozilla/5.0 (compatible; escape-guide-linkcheck/1.0; +https://blog.zero43.top/escape-guide/)',
    accept: 'text/html,application/xhtml+xml,application/pdf,*/*;q=0.8',
  };
  const attempt = async (method) => {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, { method, redirect: 'follow', headers, signal: ac.signal });
      return { ok: res.ok, status: res.status, finalUrl: res.url, error: null };
    } catch (err) {
      return { ok: false, status: 0, finalUrl: url, error: err.name === 'AbortError' ? 'TIMEOUT' : (err.cause?.code || err.message) };
    } finally {
      clearTimeout(timer);
    }
  };

  let r = await attempt('HEAD');
  // 很多政府/金融站点对 HEAD 返回 403/405/501 或直接断开，回退 GET 复测
  if (!r.ok && (r.status === 0 || r.status === 403 || r.status === 405 || r.status === 501 || r.status === 400)) {
    r = await attempt('GET');
  }
  const redirected = r.finalUrl && r.finalUrl !== url;
  return { url, files: [...urlMap.get(url)], ...r, redirected };
}

const results = new Array(targets.length);
let cursor = 0;

async function worker() {
  while (true) {
    const idx = cursor++;
    if (idx >= targets.length) break;
    results[idx] = await probe(targets[idx]);
  }
}

await Promise.all(Array.from({ length: Math.min(CONCURRENCY, targets.length) }, () => worker()));

const okList = results.filter((r) => r.ok);
const hardBroken = results.filter((r) => !r.ok && (r.status === 404 || r.status === 410));
const softIssue = results.filter((r) => !r.ok && r.status !== 404 && r.status !== 410);
const redirects = okList.filter((r) => r.redirected && new URL(r.finalUrl).host !== new URL(r.url).host);

const today = new Date().toISOString().slice(0, 10);
console.log(`\n📊 巡检完成（${today}）：正常 ${okList.length} / 硬死链(404/410) ${hardBroken.length} / 拦截或超时 ${softIssue.length} / 跨域名跳转 ${redirects.length}`);

if (hardBroken.length) {
  console.log('\n❌ 硬死链（需优先处理）：');
  for (const r of hardBroken) {
    console.log(`  [${r.status}] ${r.url}  ← ${r.files.join(', ')}`);
  }
}
if (softIssue.length) {
  console.log('\n⚠️ 拦截/超时/5xx（建议人工浏览器复核）：');
  for (const r of softIssue.slice(0, 25)) {
    console.log(`  [${r.status || r.error}] ${r.url}  ← ${r.files.join(', ')}`);
  }
  if (softIssue.length > 25) console.log(`  … 另有 ${softIssue.length - 25} 条（写入 --out 查看全量）`);
}

if (OUT_FILE) {
  const lines = [
    `# 来源链接巡检报告（${today}）`,
    '',
    `> 由 \`node scripts/check-links.mjs\` 生成。巡检范围：全站 ${entries.length} 条目「来源」节共 ${targets.length} 个去重 URL。`,
    '',
    `- **正常（2xx）**：${okList.length}`,
    `- **硬死链（404 / 410）**：${hardBroken.length}`,
    `- **反爬拦截 / 超时 / 5xx（需人工复核）**：${softIssue.length}`,
    `- **跨域名跳转（2xx 但域名变化）**：${redirects.length}`,
    '',
    '## 一、硬死链（优先修复或换官方存档）',
    '',
    hardBroken.length
      ? '| 状态 | URL | 引用条目 |\n|---|---|---|\n' +
        hardBroken.map((r) => `| ${r.status} | ${r.url} | ${r.files.join('；')} |`).join('\n')
      : '无。',
    '',
    '## 二、拦截 / 超时 / 5xx（人工浏览器复核）',
    '',
    softIssue.length
      ? '| 状态/错误 | URL | 引用条目 |\n|---|---|---|\n' +
        softIssue.map((r) => `| ${r.status || r.error} | ${r.url} | ${r.files.join('；')} |`).join('\n')
      : '无。',
    '',
    '## 三、跨域名跳转',
    '',
    redirects.length
      ? '| 原 URL | 跳转目标 | 引用条目 |\n|---|---|---|\n' +
        redirects.map((r) => `| ${r.url} | ${r.finalUrl} | ${r.files.join('；')} |`).join('\n')
      : '无。',
    '',
  ];
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, lines.join('\n'), 'utf8');
  console.log(`\n📝 完整报告已写入：${OUT_FILE}`);
}
