# 内容更新与事件响应 SOP

> 本 SOP 用于确保《逃生指南》在 3–5 年的长期运营中**克制增量、严守五条不变式、防止静默劣化**。

---

## 一、发布触发门槛（什么情况才动内容）

全站条目数量**长期冻结在 ~124 条基线**，绝不为了凑数量扩张。仅在以下 **3 类触发条件**满足时才新增或修订条目：

1. **监管规则实质修订**（主要影响 `04 规则与制度`）：如涨跌幅、退市新规、红利税、12386/仲裁/先行赔付流程发生变化。
   - **时效保活**：`scripts/check-content.mjs` 规则 25 会在 `04 规则与制度` 条目 `checked` 超过 365 天时发出 warning；每年至少对 04 域做一次全量一手核对。
2. **历史级市场事件尘埃落定**（新增灾难档案）：
   - 必须同时满足：① 主要宽基指数高点回撤达到历史级（如 ≥30%）或出现系统性清算/规则重写；② 事件已走完主跌与政策收场阶段，**官方一手数据可完整复算**。
   - **剧震进行中绝不发实时评论**：直接将读者引导至静态冷静页 `/escape-guide/calm/`。
3. **勘误与人工核对落库**：
   - 读者通过 GitHub Issues 勘误模板提交、或站长分批核清「需人工核对」条目的一手出处，核实后修订正文并更新 `checked` 日期。

---

## 二、单条新增 / 修订标准流程（6 步闭环）

1. **按唯一规格起草 / 修订**
   - 严格遵循 `docs/content-v2-spec.md`（五节结构、六段固定顺序、说人话三段命名且禁精确数字、收益三档与「这个数怎么用」、备注 ≥3 项、出度双链 ≥2）。
   - 灾难档案直接复制 `docs/templates/crash-entry-template.md`。
   - **绝对红线**：永不重命名或合并已有条目的 `title`；对照表 / `keyFigure` / `crash` 五数字必须是 `keyNumber` 的逐字子串。

2. **单条快速闸门**
   ```bash
   export PATH=~/.nvm/versions/node/v22.22.2/bin:$PATH
   node scripts/check-content.mjs --only "<文件名特征串>"
   ```

3. **全站闸门与对照表守卫**
   ```bash
   npm run check
   ```
   - 确认 0 error、0 断链；若同步改了 `src/data/compare.json`，确认 `check-compare` 全部逐字命中。

4. **检查本地字体子集覆盖（新增汉字时必做）**
   ```bash
   npm run build:soft && npm run check:font
   ```
   - 若 `check:font` 提示有新汉字不在 `scripts/fonts/chars.txt` 中，重跑子集化：
     ```bash
     npm run subset:font && npm run build
     ```

5. **若涉及重点条目或新页面，刷新静态 OG 卡片**
   ```bash
   npm run gen:og
   ```

6. **记录变更日志 + 视觉验收**
   - 在 `src/data/changelog.json` 顶部追加一条读者向实质记录。
   - 若改动了页面布局或 CSS，运行 `npm run preview` + `node scripts/cdp-verify.mjs` 核验浅色/暗色/打印/移动端 0 横向溢出，确认全绿后提交 PR/推送 `main`。

---

## 三、定期保活节奏

| 周期 | 动作 | 命令 |
|---|---|---|
| **每月 / 每季** | 外部来源死链巡检 | `npm run check:links -- --out docs/audit/linkrot-YYYYMMDD.md` |
| **每季** | 清理 1 批「需人工核对」（5–10 条） | 按 `docs/audit/manual-verify-plan.md` 批次推进 |
| **每年** | `04 规则与制度` 全量复核 | 检查闸门规则 25 预警，核对证监会/交易所最新原文并刷新 `checked` |
