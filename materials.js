(() => {
  "use strict";

  /**
   * 阶段 AO 前端：材料元素组合搜索。
   * 借鉴穷举 / 字典 / 剪枝的搜索策略，但评分是**代理排序指标**：
   * 页面必须在搜索前后显示代理公式、指标类别、缺失参数与"不是实验值"的边界声明。
   *
   * 阶段 AS（U3）：加入"最近搜索"历史（服务端按主体保存最近 20 次）与 CSV/JSON 导出。
   * 历史只存摘要；每行带配置哈希，可回到搜索接口复算同一结果。
   */
  window.createMaterialViews = function createMaterialViews(helpers) {
    const { api, escapeHtml, badge, fail } = helpers;
    const byId = (id) => document.getElementById(id);
    const mergeController = window.createMergeController ? window.createMergeController({ api, escapeHtml, badge, fail }) : null;
    let merge = null;

    let library = null;
    let lastResult = null;
    let history = [];
    let historyLimit = 20;

    const pct = (value) => `${(Number(value) * 100).toFixed(1)}%`;

    function downloadBlob(name, blob) {
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      try {
        anchor.href = url;
        anchor.download = name;
        anchor.hidden = true;
        document.body.appendChild(anchor);
        anchor.click();
      } finally {
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    }

    function historyHtml() {
      if (!history.length) return `<p class="muted">还没有历史：成功搜索一次后会自动记录（刷新页面也不会丢，除非服务重启）。</p>`;
      const rows = history
        .map(
          (entry) => `<tr>
            <td class="mono">#${entry.seq}</td>
            <td>${escapeHtml(entry.searched_at.replace("T", " ").slice(0, 19))}</td>
            <td>${escapeHtml(entry.elements.join(" "))}</td>
            <td>${escapeHtml(String(entry.step))} / ${entry.min_elements}–${entry.max_elements} 元 / Top ${entry.top_n}</td>
            <td>${entry.enumerated}</td>
            <td>${pct(entry.prune_rate)}</td>
            <td>${entry.best_score === null ? "—" : entry.best_score}</td>
            <td>${entry.cache_hit ? badge("命中缓存", "info") : badge("实时计算", "warn")}</td>
            <td class="mono" title="${escapeHtml(entry.config_hash)}">${escapeHtml(entry.config_hash.slice(0, 12))}…</td>
          </tr>`,
        )
        .join("");
      return `<div class="table-scroll"><table><thead><tr><th>序号</th><th>时间</th><th>元素</th><th>配置</th><th>枚举</th><th>剪枝率</th><th>最佳得分</th><th>来源</th><th>配置哈希</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    }

    function renderHistory() {
      const box = byId("mat-history");
      if (!box) return;
      const summary = byId("mat-history-summary");
      if (summary) summary.textContent = `已记录 ${history.length} / ${historyLimit} 条（只记录成功搜索，最新在前）`;
      box.innerHTML = historyHtml();
    }

    async function loadHistory() {
      try {
        const response = await api("GET", "/materials/history");
        history = Array.isArray(response.items) ? response.items : [];
        historyLimit = Number(response.limit) || history.length || 20;
        renderHistory();
      } catch (error) {
        if (byId("mat-history")) fail(byId("mat-history"), error);
      }
    }

    async function exportHistory(format) {
      const box = byId("mat-export-feedback");
      try {
        const response = await api("GET", `/materials/history/export?format=${format}`);
        downloadBlob(response.filename, new Blob([response.content], { type: response.content_type }));
        if (box) {
          box.className = "muted";
          box.textContent = `已导出 ${response.count} 条（${response.filename}），每条都带 config_hash。`;
        }
      } catch (error) {
        if (box) fail(box, error);
      }
    }

    function compositionHtml(composition) {
      return Object.entries(composition)
        .filter(([, value]) => Number(value) > 0)
        .map(([symbol, value]) => badge(`${symbol} ${pct(value)}`, "info"))
        .join(" ");
    }

    /** 合并条目与溯源表都用纯文本成分串，避免把 badge 塞进 checkbox 的 label 里破坏可点区域 */
    function compositionText(composition) {
      return Object.entries(composition)
        .filter(([, value]) => Number(value) > 0)
        .map(([symbol, value]) => `${symbol} ${pct(value)}`)
        .join(" · ");
    }

    function mergeSourceItems(result) {
      return result.top.map((entry) => ({
        label: `#${entry.rank} ${compositionText(entry.composition)}`,
        detail: `综合代理分 ${entry.score} · ${entry.element_count} 元`,
        composition: entry.composition,
      }));
    }

    function mergedResultHtml(result) {
      const merged = result.merged;
      const delta = result.score_delta;
      const baseline =
        delta.baseline === "best_source"
          ? `来源中最高综合代理分 ${delta.best_source_score}（${result.sources[delta.best_source_index]?.label ?? `#${Number(delta.best_source_index) + 1}`}）→ 合并后 ${delta.merged_score}，差值 ${delta.delta}`
          : "来源全部未通过剪枝，无法给出合并前后对比基线";
      const checks = result.checks
        .map(
          (check) => `<tr><td>${escapeHtml(check.name)}</td><td>${check.passed ? badge("通过", "ok") : badge("未通过", "bad")}</td><td class="muted">${escapeHtml(check.detail)}</td></tr>`,
        )
        .join("");
      const provenance = result.provenance
        .map(
          (entry) => `<tr><td class="mono">${escapeHtml(entry.symbol)}</td><td>${pct(entry.merged_share)}</td><td class="muted">${entry.contributions
            .map((item) => `来源 ${item.source_index + 1}：${pct(item.source_share)} × ${item.normalized_weight} = ${pct(item.contribution)}`)
            .join("<br>")}</td></tr>`,
        )
        .join("");
      const sources = result.sources
        .map(
          (source) => `<tr><td>${escapeHtml(source.label ?? `#${source.index + 1}`)}</td><td>${escapeHtml(compositionText(source.composition))}</td><td>${source.normalized_weight}</td><td>${source.score}</td><td>${
            source.pruned_by === null ? badge("通过剪枝", "ok") : badge(source.pruned_by, "bad")
          }</td></tr>`,
        )
        .join("");
      return `<section class="card">
        <h2>合并结果（规则 ${escapeHtml(result.rule)}）</h2>
        <p class="muted">${badge(`合并 ${result.sources.length} 项`, "ok")} ${compositionHtml(merged.composition)}</p>
        <p class="muted">综合代理分 ${merged.score} · Tc 代理参考值 ${merged.metrics.tc_k_proxy}（公式标度，非实测温度） · 成分相容性代理分 ${merged.metrics.stability} · 导电倾向代理分 ${merged.metrics.conductivity}</p>
        <p class="muted mono">${escapeHtml(merged.breakdown.weighted_sum)}</p>
        <p class="muted">合并后份额之和 ${result.merged_share_total}（4 位小数精度下必须为 1） · 元素并集 ${escapeHtml(result.union_elements.join(" "))}</p>
        <p class="muted">对比基线：${escapeHtml(baseline)}；差异只说明同一代理公式在不同成分点取值不同，不代表混合后性能更好。</p>
      </section>
      <section class="card"><h2>合并校验</h2><div class="table-scroll"><table><thead><tr><th>核查项</th><th>结论</th><th>说明</th></tr></thead><tbody>${checks}</tbody></table></div></section>
      <section class="card"><h2>逐元素溯源</h2><div class="table-scroll"><table><thead><tr><th>元素</th><th>合并后份额</th><th>各来源贡献</th></tr></thead><tbody>${provenance}</tbody></table></div></section>
      <section class="card"><h2>参与合并的来源</h2><div class="table-scroll"><table><thead><tr><th>来源</th><th>成分</th><th>归一权重</th><th>综合代理分</th><th>剪枝复检</th></tr></thead><tbody>${sources}</tbody></table></div></section>
      <section class="card"><h2>合并日志</h2><pre class="out">${escapeHtml(result.logs.join("\n"))}</pre></section>
      <section class="card"><h2>边界声明</h2><ul>${result.declared_limits.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul></section>`;
    }

    function elementsHtml() {
      if (!library) return `<p class="muted">正在读取元素库…</p>`;
      return library.elements
        .map(
          (element) => `<label class="chip-check"><input type="checkbox" name="element" value="${escapeHtml(element.symbol)}" ${
            library.defaults.elements.includes(element.symbol) ? "checked" : ""
          } /> <span>${escapeHtml(element.symbol)}</span><small>${escapeHtml(element.name)}</small></label>`,
        )
        .join("");
    }

    function resultHtml(result) {
      const phases = result.phases
        .map(
          (phase) => `<tr><td>${phase.name === "coarse" ? "粗筛" : "细筛"}</td><td>${escapeHtml(String(phase.step))}</td><td>${phase.evaluated}</td><td>${phase.passed}</td><td>${phase.pruned}</td><td>${
            phase.best_score === null ? "—" : phase.best_score
          }</td></tr>`,
        )
        .join("");
      const pruned = Object.entries(result.pruned_summary)
        .map(([rule, count]) => `<li>${escapeHtml(rule)}：${count} 组</li>`)
        .join("");
      const nodes = result.optimization_nodes
        .map(
          (node) => `<tr><td class="mono">${escapeHtml(node.checkpoint)}</td><td>${node.evaluated}</td><td>${
            node.best_score === null ? "—" : node.best_score
          }</td><td>${node.best_composition ? compositionHtml(node.best_composition) : "—"}</td></tr>`,
        )
        .join("");
      const top = result.top
        .map(
          (entry) => `<article class="card">
            <h3>#${entry.rank} ${compositionHtml(entry.composition)}</h3>
            <p class="muted">综合代理分 ${entry.score} · Tc 代理参考值 ${entry.metrics.tc_k_proxy}（公式标度，非实测温度） · 成分相容性代理分 ${entry.metrics.stability} · 导电倾向代理分 ${entry.metrics.conductivity}</p>
            <p class="muted mono">${escapeHtml(entry.breakdown.weighted_sum)}</p>
            <p class="muted">VEC ${entry.breakdown.valence_electron_count} · 尺寸失配 ${entry.breakdown.radius_mismatch} · 电负性跨度 ${entry.breakdown.electronegativity_span}</p>
            <p class="muted">形式氧化态残差 Q ${entry.breakdown.charge_imbalance}（诊断量，非得分） · 电荷相容子项 ${entry.breakdown.charge_balance_term} · 对综合代理分贡献 ${entry.breakdown.charge_score_contribution}（${entry.breakdown.charge_rule_applied ? "离子性规则生效" : "金属性组合，电荷规则不适用"}）</p>
          </article>`,
        )
        .join("");
      return `<section class="card">
          <h2>搜索概览</h2>
          <p class="muted">枚举 ${result.stats.enumerated} 组 · 粗筛评估 ${result.stats.coarse_evaluated} 组 · 通过 ${result.stats.coarse_passed} 组 · 细筛评估 ${result.stats.fine_evaluated} 组 · 剪枝率 ${pct(result.stats.prune_rate)}</p>
          <div class="table-scroll"><table><thead><tr><th>阶段</th><th>步长</th><th>评估</th><th>通过</th><th>剪枝</th><th>最好得分</th></tr></thead><tbody>${phases}</tbody></table></div>
        </section>
        <section class="card"><h2>剪枝与优化节点</h2>
          <p class="muted">按规则剔除的组合（同一组合只记一次首个命中规则）：</p><ul>${pruned}</ul>
          <div class="table-scroll"><table><thead><tr><th>检查点</th><th>累计评估</th><th>最好得分</th><th>对应成分</th></tr></thead><tbody>${nodes}</tbody></table></div>
        </section>
        <section><div class="section-heading"><h2>Top ${result.top.length} 候选（仅作代理排序，不构成超导性能预测）</h2></div>${top || `<p class="muted">没有通过剪枝的候选：请放宽元素或调整步长。</p>`}</section>
        <section class="card"><h2>搜索日志</h2><pre class="out">${escapeHtml(result.logs.join("\n"))}</pre></section>
        <section class="card"><h2>边界声明</h2><ul>${result.declared_limits.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul></section>`;
    }

    function readConfig() {
      const elements = [...document.querySelectorAll('input[name="element"]:checked')].map((input) => input.value);
      const weights = {
        tc: Number(byId("mat-w-tc").value),
        stability: Number(byId("mat-w-stability").value),
        conductivity: Number(byId("mat-w-conductivity").value),
      };
      return {
        elements,
        step: Number(byId("mat-step").value),
        min_elements: Number(byId("mat-min").value),
        max_elements: Number(byId("mat-max").value),
        top_n: Number(byId("mat-topn").value),
        weights,
        exclude_toxic: byId("mat-toxic").checked,
      };
    }

    async function loadLibrary() {
      try {
        library = await api("GET", "/materials/elements");
        const box = byId("mat-elements");
        if (box) box.innerHTML = elementsHtml();
        const prototypes = byId("mat-prototypes");
        if (prototypes) {
          prototypes.innerHTML = library.prototypes
            .map((item) => `<li><strong>${escapeHtml(item.label)}</strong>（${escapeHtml(item.ratio)}）：${escapeHtml(item.note)}</li>`)
            .join("");
        }
        const limits = byId("mat-limits");
        if (limits) limits.innerHTML = library.declared_limits.map((line) => `<li>${escapeHtml(line)}</li>`).join("");
        if (byId("mat-min")) byId("mat-min").value = String(library.defaults.min_elements);
        if (byId("mat-max")) byId("mat-max").value = String(library.defaults.max_elements);
      } catch (error) {
        fail(byId("mat-elements"), error);
      }
    }

    async function run(event) {
      if (event) event.preventDefault();
      const output = byId("mat-result");
      const config = readConfig();
      if (merge) merge.setItems([]);
      output.innerHTML = `<p class="muted">正在执行粗筛与细筛…</p>`;
      try {
        lastResult = await api("POST", "/materials/search", config);
        output.innerHTML = resultHtml(lastResult);
        // 合并的选择集始终来自"本次搜索的 Top 候选"，避免把上一次结果与本次结果混在一次合并里
        if (merge) merge.setItems(mergeSourceItems(lastResult));
        await loadHistory();
      } catch (error) {
        output.innerHTML = "";
        if (merge) merge.setItems([]);
        fail(output, error);
      }
    }

    return {
      "/materials": {
        title: "材料组合搜索",
        hint: "借鉴穷举 / 字典 / 剪枝的分层搜索：输出可复核的代理排序与剪枝日志，不构成超导性能预测",
        render() {
          return `<section class="card">
            <form id="mat-form">
              <div class="section-heading"><div><h2>元素库</h2><p class="muted">默认已选常用超导相关元素；元素数值为筛选用近似值。</p></div></div>
              <div id="mat-elements" class="chip-row"><p class="muted">正在读取元素库…</p></div>
              <div class="row">
                <label>步长<select id="mat-step"><option value="0.2">0.2（快）</option><option value="0.1" selected>0.1</option><option value="0.05">0.05（慢）</option></select></label>
                <label>最少元素<input id="mat-min" type="number" min="2" max="6" value="2" /></label>
                <label>最多元素<input id="mat-max" type="number" min="2" max="6" value="4" /></label>
                <label>Top N<input id="mat-topn" type="number" min="1" max="50" value="10" /></label>
                <label>Tc 代理参考值权重<input id="mat-w-tc" type="number" min="0" max="1" step="0.1" value="0.5" /></label>
                <label>成分相容性代理权重<input id="mat-w-stability" type="number" min="0" max="1" step="0.1" value="0.3" /></label>
                <label>导电倾向代理权重<input id="mat-w-conductivity" type="number" min="0" max="1" step="0.1" value="0.2" /></label>
                <label class="chip-check"><input id="mat-toxic" type="checkbox" checked /> 剔除毒性元素</label>
              </div>
              <div class="row"><button type="submit" class="primary">开始搜索</button><span class="muted">只在本机计算，不联网、不写账本；结果仅作相对排序，不输出真实 Tc 或实际物性结论</span></div>
            </form>
          </section>
          <section class="card"><h2>指标口径与使用边界</h2><p class="muted">以下声明由后端随元素库返回；Tc 代理参考值、成分相容性代理分与导电倾向代理分均不是实际物性，请先阅读再解释排序。</p><ul id="mat-limits"><li class="muted">正在读取…</li></ul></section>
          <section class="card"><h2>原型字典（口令字典的类比）</h2><p class="muted">常见化学计量比模板，仅用于提示候选比例，不参与打分：</p><ul id="mat-prototypes"><li class="muted">正在读取…</li></ul></section>
          <section class="card">
            <div class="section-heading">
              <div><h2>最近搜索</h2><p id="mat-history-summary" class="muted">正在读取历史…</p></div>
              <div class="row">
                <button type="button" id="mat-history-refresh">刷新</button>
                <button type="button" id="mat-export-csv">导出 CSV</button>
                <button type="button" id="mat-export-json">导出 JSON</button>
              </div>
            </div>
            <div id="mat-history"><p class="muted">正在读取历史…</p></div>
            <p id="mat-export-feedback" class="muted">导出含配置哈希，可回到搜索接口按同一配置复算；历史只存摘要，不存完整候选列表。</p>
          </section>
          <section id="mat-merge"></section>
          <section id="mat-result"></section>`;
        },
        mount() {
          merge = mergeController
            ? mergeController({
                mountId: "mat-merge",
                endpoint: "/materials/merge",
                noun: "候选成分",
                maxElements: 6,
                excludeToxic: true,
                renderResult: mergedResultHtml,
              })
            : null;
          if (merge) merge.mount();
          byId("mat-form").addEventListener("submit", (event) => void run(event));
          byId("mat-history-refresh").addEventListener("click", () => void loadHistory());
          byId("mat-export-csv").addEventListener("click", () => void exportHistory("csv"));
          byId("mat-export-json").addEventListener("click", () => void exportHistory("json"));
          void loadLibrary();
          void loadHistory();
        },
      },
    };
  };
})();
