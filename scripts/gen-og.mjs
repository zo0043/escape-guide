#!/usr/bin/env node
// 构建期静态 OG 分享卡片生成器（零运行时 JS、零外部资源）
//
// 为首页、冷静页、变更日志、6 个域页、5 张对照表及重点条目（全部灾难档案 + 高频/核心防亏条目）
// 生成统一 Kami 纸面美学的 1200×630 静态 PNG（暖纸面 #f5f4ed + 单一墨蓝 #1B365D + 本地仓耳今楷）。
// 其余条目在渲染层自动回落至所属域的 og/domain-NN.png。
//
// 用法：node scripts/gen-og.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { loadEntries } from '../src/lib/entries.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'public', 'og');
const FONT_FILE = path.join(ROOT, 'public', 'fonts', 'tscjk-500.woff2');
const COMPARE_FILE = path.join(ROOT, 'src', 'data', 'compare.json');

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/Chromium',
  '/home/ubuntu/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
].filter(Boolean);
const CHROME = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!CHROME) {
  console.error('✗ 未找到可用 Chrome/Chromium，请通过 CHROME_PATH 指定');
  process.exit(1);
}

const DOMAIN_ESSENCE = {
  '01': '本域是证据层：逃生不靠预测，靠「发生过什么」的可核记录。',
  '02': '哪些做法被长期验证过、哪些只是听起来有道理。',
  '03': '偏差不是不够聪明，而是人脑默认设置——先设防再谈理性。',
  '04': '散户最大的劣势是信息，最大的优势是规则对所有人一样。',
  '05': '亏 50% 要赚 100% 才回本——防守不是保守，是算术。',
  '06': '别人给的结论会过期、会骗人，会自己查的人不用信任何人。',
};

const FLAGSHIP_SLUGS = new Set([
  '一笔数学亏一半要赚一倍才回本',
  '先搞清楚你的交易对手是谁',
  '频繁交易的换手成本',
  '事前检查清单下单前强制回答五问',
  '盈利侧离场什么时候止盈怎么减仓',
  '再平衡按周期把组合拉回目标比例',
  '别摊平亏损',
  '别满仓别单吊',
  '别借钱炒股',
  '别用杠杆工具',
  '先分清三种钱保命钱闲钱搏钱',
  '投资体系地图六个环节与你的入口',
  '如果今天空仓你还会买现在的持仓吗',
  '凯利公式仓位下注多少',
  '泡沫的共同结构五次崩盘里的同一套剧本',
  '亏钱理念自查表我最危险的三条',
]);

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const clip = (s, max) => {
  const t = String(s ?? '').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

function renderCardHtml(card) {
  const hasNum = Boolean(card.figure);
  const titleSize = card.title.length > 22 ? '44px' : card.title.length > 14 ? '52px' : '60px';
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  @font-face {
    font-family: 'TsangerJinKai02';
    src: url('/font.woff2') format('woff2');
    font-weight: 500;
    font-style: normal;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1200px; height: 630px; overflow: hidden;
    background: #f5f4ed; color: #211e19;
    font-family: 'TsangerJinKai02', 'Songti SC', 'PingFang SC', serif;
  }
  .frame {
    width: 1200px; height: 630px; padding: 54px 68px;
    display: flex; flex-direction: column; justify-content: space-between;
    position: relative;
    background: #f5f4ed;
  }
  .frame::before {
    content: ""; position: absolute; inset: 22px;
    border: 1.5px solid #d9d4c7; pointer-events: none;
  }
  .top {
    display: flex; justify-content: space-between; align-items: center;
    border-bottom: 1px solid #d9d4c7; padding-bottom: 18px;
  }
  .brand { font-size: 24px; color: #1B365D; letter-spacing: 0.04em; }
  .kicker {
    font-size: 20px; color: #5b554a;
    background: #eceae0; padding: 6px 16px; border-radius: 4px;
  }
  .mid {
    display: flex; align-items: center; gap: 48px; flex: 1; padding: 24px 0;
  }
  .main { flex: 1; min-width: 0; }
  .title {
    font-size: ${titleSize}; line-height: 1.24; color: #211e19;
    margin-bottom: 22px; font-weight: 500;
  }
  .desc {
    font-size: 25px; line-height: 1.55; color: #4e493f;
  }
  .fig-box {
    flex: 0 0 330px; border-left: 2px solid #1B365D; padding-left: 34px;
    display: flex; flex-direction: column; justify-content: center;
  }
  .fig-label { font-size: 18px; color: #6e675a; margin-bottom: 10px; }
  .fig-num {
    font-size: 64px; line-height: 1.1; color: #1B365D;
    letter-spacing: -0.02em; word-break: break-word;
  }
  .fig-sub { font-size: 18px; color: #5b554a; margin-top: 12px; line-height: 1.4; }
  .bot {
    display: flex; justify-content: space-between; align-items: center;
    border-top: 1px solid #d9d4c7; padding-top: 16px;
    font-size: 20px; color: #6e675a;
  }
  .slogan { color: #1B365D; }
</style>
</head>
<body>
  <div class="frame">
    <div class="top">
      <div class="brand">A股散户逃生指南</div>
      <div class="kicker">${esc(card.kicker)}</div>
    </div>
    <div class="mid">
      <div class="main">
        <h1 class="title">${esc(card.title)}</h1>
        <p class="desc">${esc(clip(card.desc, hasNum ? 66 : 92))}</p>
      </div>
      ${
        hasNum
          ? `<div class="fig-box">
               <div class="fig-label">${esc(card.figureLabel || '关键数字')}</div>
               <div class="fig-num">${esc(card.figure)}</div>
               ${card.figureSub ? `<div class="fig-sub">${esc(clip(card.figureSub, 34))}</div>` : ''}
             </div>`
          : ''
      }
    </div>
    <div class="bot">
      <div class="slogan">先别亏钱 · 只教方法，不荐股、不预测、不承诺收益</div>
      <div>blog.zero43.top/escape-guide/</div>
    </div>
  </div>
</body>
</html>`;
}

const entries = loadEntries();
const compare = JSON.parse(fs.readFileSync(COMPARE_FILE, 'utf8'));

const cards = [
  {
    file: 'home.png',
    kicker: `${entries.length} 条 · 零 JS · 数字可复算`,
    title: '先别亏钱，再谈赚钱。',
    desc: '面向 A 股散户的中文投资科普与防亏工具站：每条写清什么时候用、怎么做、算例、常见错与一手来源。',
    figure: `${entries.length} 条`,
    figureLabel: '六域 × 四层',
    figureSub: '每个数字可逐字回源复算',
  },
  {
    file: 'calm.png',
    kicker: '市场剧震进行中 · 30 秒冷静页',
    title: '先停手，再看数字。',
    desc: '崩盘期间不追实时股评，不预测底部。先走 30 秒动作清单，保护本金与决策质量。',
    figure: '30 秒',
    figureLabel: '冷静急救',
    figureSub: '关行情 · 查底线 · 五问复核',
  },
  {
    file: 'changelog.png',
    kicker: '活站记录 · 实质里程碑',
    title: '变更日志',
    desc: '只记录对读者有实质影响的变更：新增条目、数字与规则勘误、季度核对与阅读体验升级。',
  },
];

// 6 个域页
const domains = [...new Set(entries.map((e) => e.data.chapter))].sort((a, b) => a.localeCompare(b, 'zh'));
for (const chapter of domains) {
  const [num, ...rest] = chapter.split(' ');
  const name = rest.join(' ');
  const list = entries.filter((e) => e.data.chapter === chapter);
  const nA = list.filter((e) => e.data.evidence === 'A').length;
  cards.push({
    file: `domain-${num}.png`,
    kicker: `域 ${num} · 共 ${list.length} 条`,
    title: name,
    desc: DOMAIN_ESSENCE[num] ?? '',
    figure: `${list.length} 条`,
    figureLabel: '本域收录',
    figureSub: `含 A 级一手证据 ${nA} 条`,
  });
}

// 5 张对照表
for (const t of compare.tables) {
  cards.push({
    file: `compare-${t.slug}.png`,
    kicker: `对照表 · ${t.rows.length} 行逐字回源`,
    title: t.title,
    desc: t.lede,
    figure: `${t.rows.length} 行`,
    figureLabel: '每行可回源',
    figureSub: '表内数字与条目逐字一致',
  });
}

// 重点条目：全部含 crash 的灾难档案 + 精选旗舰/种子条目
for (const e of entries) {
  const isCrash = Boolean(e.data.crash) || (e.data.chapter === '01 市场与周期' && e.data.layer === '档案');
  if (!isCrash && !FLAGSHIP_SLUGS.has(e.slug)) continue;
  cards.push({
    file: `entry-${e.slug}.png`,
    kicker: `${e.data.chapter} · ${e.data.layer} · 证据 ${e.data.evidence} 级`,
    title: e.data.title,
    desc: e.data.lede || e.data.description,
    figure: e.data.keyFigure || '',
    figureLabel: '核心数字（可回源）',
    figureSub: e.data.disputed ? '已标注争议并附反方证据' : `核对于 ${String(e.data.checked).slice(0, 10)}`,
  });
}

fs.mkdirSync(OUT_DIR, { recursive: true });

let currentHtml = '';
const fontBuf = fs.readFileSync(FONT_FILE);
const server = http.createServer((req, res) => {
  if (req.url === '/font.woff2') {
    res.writeHead(200, { 'content-type': 'font/woff2' });
    res.end(fontBuf);
    return;
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(currentHtml);
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const httpPort = server.address().port;
const cdpPort = 9337;

const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${cdpPort}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    '--window-size=1200,630',
    '--force-color-profile=srgb',
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'inherit'] },
);

try {
  let list = null;
  for (let i = 0; i < 40; i++) {
    await sleep(200);
    try {
      list = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
    } catch {}
    if (list?.length) break;
  }
  const target = list.find((t) => t.type === 'page') ?? list[0];
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = rej;
  });

  let mid = 0;
  const pending = new Map();
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  };
  const send = (method, params = {}) =>
    new Promise((res) => {
      const id = ++mid;
      pending.set(id, res);
      ws.send(JSON.stringify({ id, method, params }));
    });

  await send('Emulation.setDeviceMetricsOverride', {
    width: 1200,
    height: 630,
    deviceScaleFactor: 1,
    mobile: false,
  });

  for (const card of cards) {
    currentHtml = renderCardHtml(card);
    await send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/card?f=${encodeURIComponent(card.file)}` });
    for (let i = 0; i < 30; i++) {
      await sleep(60);
      const r = await send('Runtime.evaluate', {
        expression: `document.readyState === 'complete' && document.fonts.status === 'loaded'`,
        returnByValue: true,
      });
      if (r.result?.result?.value) break;
    }
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const buf = Buffer.from(shot.result.data, 'base64');
    fs.writeFileSync(path.join(OUT_DIR, card.file), buf);
  }

  ws.close();
  console.log(`✅ 静态 Kami OG 卡片生成完成：共 ${cards.length} 张 → public/og/`);
} finally {
  chrome.kill('SIGKILL');
  server.close();
}
