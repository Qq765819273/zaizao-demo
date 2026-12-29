(() => {
  "use strict";

  window.createStarterViews = function createStarterViews(helpers) {
    const { api, escapeHtml, badge, fail, toast } = helpers;
    const byId = (id) => document.getElementById(id);
    const escaping = escapeHtml;

    const SAMPLE_CSV = "组,产氢速率\n对照,10\n对照,12\n对照,11\n对照,13\n处理,15\n处理,16\n处理,14\n处理,17";
    const VERIFIABILITY_TEXT = { standard: "标准加速", restricted: "受限验证", gap: "证据缺口" };
    const VERDICT_TEXT = { match: "措辞与证据匹配", downgrade: "已降级措辞", needs_evidence: "证据不足" };
    const LEVEL_TEXT = { insufficient: "证据不足", limited: "有限", moderate: "中等" };

    function fmt(value, digits = 2) {
      const number = Number(value);
      return Number.isFinite(number) ? number.toFixed(digits) : "-";
    }

    function currentSubmitter() {
      return localStorage.getItem("rq_submitter") || "provider-1";
    }

    function rememberClaim(id) {
      if (id) localStorage.setItem("rq_last_claim", String(id));
    }

    function list(items, className = "") {
      return `<ul${className ? ` class="${className}"` : ""}>${(items || []).map((item) => `<li>${escaping(item)}</li>`).join("")}</ul>`;
    }

    /* ============================ 起步 ============================ */

    function homeView() {
      let home = null;
      let suggestion = null;
      let claimResult = null;

      function renderRecent() {
        const node = byId("home-recent");
        if (!node) return;
        if (!home) {
          node.innerHTML = `<p class="muted">正在读取你的研究记录…</p>`;
          return;
        }
        if (!home.recent.length) {
          node.innerHTML = `<div class="empty-state"><strong>还没有记录</strong><p>完成第一次“生成候选问题”或“示例试跑”后，这里会出现在你的记录中。</p></div>`;
          return;
        }
        node.innerHTML = home.recent.map((item) => `<button type="button" class="recent-row" data-claim="${item.kind === "claim" ? escaping(item.id) : ""}">
          <span class="recent-kind">${item.kind === "claim" ? "主张" : item.kind === "analysis" ? "分析" : "校准"}</span>
          <strong>${escaping(item.title)}</strong>
          <small>${badge(item.status, item.status === "ALLOW" ? "ok" : "warn")}</small>
        </button>`).join("");
      }

      function renderSuggestions() {
        const node = byId("home-suggestions");
        if (!node) return;
        if (!suggestion) {
          node.innerHTML = "";
          return;
        }
        node.innerHTML = `<div class="suggestion-head"><span class="eyebrow">CANDIDATES / 规则生成</span><span class="muted">领域：${escaping(suggestion.domain_tag)}</span></div>
          <div class="suggestion-grid">${suggestion.candidates.map((candidate, index) => `<article class="suggestion-card">
            <div class="suggestion-meta">${badge(VERIFIABILITY_TEXT[candidate.verifiability.level] || candidate.verifiability.level, candidate.verifiability.level === "gap" ? "warn" : "ok")}<span>${escaping(candidate.templateId)}</span></div>
            <h3>${escaping(candidate.question)}</h3>
            <p>${escaping(candidate.rationale)}</p>
            <p class="muted">可验证性：${escaping(candidate.verifiability.note)}</p>
            <button type="button" class="primary" data-choose="${index}">用这个问题开始</button>
          </article>`).join("")}</div>
          <p class="disclaimer">${escaping(suggestion.disclaimer)}</p>`;
      }

      function renderResult() {
        const node = byId("home-result");
        if (!node) return;
        if (!claimResult) {
          node.innerHTML = "";
          return;
        }
        node.innerHTML = `<div class="result-panel">
          <div class="result-head">${badge("HOLD", "warn")}<strong>已创建研究主张</strong></div>
          <p class="mono muted">${escaping(claimResult.hypothesis_id)}</p>
          <p>当前状态为 HOLD（待补充与复核），这<span class="strong">不是</span>已验证结论。下一步建议：</p>
          <div class="result-actions">
            <a class="button" href="#/analytics">去分析数据</a>
            <a class="button" href="#/a">补充结构化主张</a>
            <a class="button" href="#/d">邀请专家复核</a>
          </div>
        </div>`;
      }

      /**
       * 阶段 AX：我的待办（只读派生）。三处来源：待确认方案、阻断级风险、待锁定执行单。
       * 这里只负责展示与跳转，不在首页执行任何处置动作。
       */
      function todoKindLabel(kind) {
        if (kind === "plan_to_confirm") return "待确认";
        if (kind === "plan_blocking_risks") return "待补齐";
        if (kind === "execution_to_lock") return "待锁定";
        return "待处理";
      }

      async function loadTodos() {
        const box = byId("home-todos");
        const countNode = byId("home-todo-count");
        if (!box) return;
        try {
          const data = await api("GET", "/todos");
          const items = Array.isArray(data.items) ? data.items : [];
          if (countNode) {
            countNode.textContent = items.length ? `${items.length} 项待处理` : "没有待处理项";
          }
          box.innerHTML = items.length
            ? items
                .map(
                  (item) => `<a class="todo-item" href="${escaping(item.url)}">
                    <span class="pill ${item.severity === "bad" ? "bad" : "warn"}">${escaping(todoKindLabel(item.kind))}</span>
                    <span class="todo-main"><strong>${escaping(item.title)}</strong><small class="muted">${escaping(item.reason)}</small></span>
                    <span class="todo-go" aria-hidden="true">→</span>
                  </a>`,
                )
                .join("")
            : `<p class="muted">当前没有待确认、待补齐或待锁定的事项。</p>`;
        } catch (error) {
          if (countNode) countNode.textContent = "待办暂不可用";
          fail(box, error);
        }
      }

      async function loadHome() {
        try {
          const [homeData, glossaryData] = await Promise.all([api("GET", "/ui/home"), api("GET", "/glossary")]);
          home = homeData;
          renderRecent();
          const listNode = byId("home-glossary-list");
          if (listNode) {
            listNode.innerHTML = glossaryData.terms.slice(0, 6).map((term) => `<button type="button" class="glossary-chip" data-term="${escaping(term.id)}">${escaping(term.term)}</button>`).join("");
          }
        } catch (error) {
          fail(byId("home-feedback"), error);
        }
      }

      async function suggest() {
        const input = byId("home-goal");
        const message = input.value.trim();
        if (message.length < 4) {
          fail(byId("home-feedback"), new Error("请至少用 4 个字描述你想研究的问题。"));
          return;
        }
        byId("home-feedback").replaceChildren();
        const button = byId("home-suggest");
        button.disabled = true;
        button.textContent = "正在生成候选问题…";
        try {
          suggestion = await api("POST", "/starters/suggest", { message });
          localStorage.setItem("rq_goal", message);
          renderSuggestions();
        } catch (error) {
          fail(byId("home-feedback"), error);
        } finally {
          button.disabled = false;
          button.textContent = "生成候选研究问题";
        }
      }

      async function choose(index) {
        const candidate = suggestion?.candidates?.[index];
        if (!candidate) return;
        const submitter = byId("home-submitter").value.trim() || currentSubmitter();
        localStorage.setItem("rq_submitter", submitter);
        try {
          const response = await api("POST", "/hypothesis", {
            submitter_id: submitter,
            natural_language: candidate.question,
            structured_claim: candidate.question,
            domain_tag: suggestion.domain_tag,
          });
          rememberClaim(response.hypothesis_id);
          claimResult = response;
          renderResult();
          toast(`已创建主张 ${response.hypothesis_id}（HOLD）`);
        } catch (error) {
          fail(byId("home-feedback"), error);
        }
      }

      async function runSample() {
        const node = byId("home-sample-result");
        node.innerHTML = `<p class="muted">正在执行真实描述统计…</p>`;
        try {
          const analysis = await api("POST", "/analytics/analyze", {
            group_a: { name: "对照", values: [10, 12, 11, 13] },
            group_b: { name: "处理", values: [15, 16, 14, 17] },
          });
          const calibration = await api("POST", "/calibrations", {
            claim: "示例数据表明处理组显著优于对照组",
            analysis: analysis.analysis,
          });
          node.innerHTML = `<div class="sample-result">
            <span class="eyebrow">SAMPLE RUN / 示例数据</span>
            <p class="mono">${escaping(analysis.analysis.method)} · p=${escaping(fmt(analysis.analysis.statistics.pValue, 3))} · Cohen's d=${escaping(fmt(analysis.analysis.effectSize.value))}</p>
            <p>${escaping(analysis.analysis.reportSentence)}</p>
            <div class="calibration-line">${badge(VERDICT_TEXT[calibration.calibration.verdict] || calibration.calibration.verdict, calibration.calibration.verdict === "match" ? "ok" : "warn")}<span>${escaping(calibration.calibration.suggestedWording)}</span></div>
            <p class="muted">这是示例数据试跑，不代表你的研究结果；统计记录已写入账本但不改变任何状态。</p>
          </div>`;
        } catch (error) {
          fail(node, error);
        }
      }

      async function showTerm(termId) {
        const node = byId("home-glossary-detail");
        try {
          const response = await api("GET", `/glossary/${encodeURIComponent(termId)}`);
          const term = response.term;
          node.innerHTML = `<div class="glossary-detail-card">
            <div class="suggestion-meta"><span class="eyebrow">${escaping(term.category)}</span><span class="muted">${escaping(term.id)}</span></div>
            <h3>${escaping(term.term)}</h3>
            <p class="plain-meaning"><strong>人话：</strong>${escaping(term.plain)}</p>
            <p><strong>学术定义：</strong>${escaping(term.academic)}</p>
            <p class="muted"><strong>例子：</strong>${escaping(term.example)}</p>
            <p class="muted"><strong>关联门禁：</strong>${escaping(term.relatedGates.join("、"))}</p>
          </div>`;
        } catch (error) {
          fail(node, error);
        }
      }

      return {
        title: "起步",
        hint: "一句话提出可检验的问题；所有产物都是待复核草稿",
        render() {
          return `<section class="starter-hero">
            <span class="eyebrow">START HERE / 零门槛入口</span>
            <h2>先说你想要验证什么，<br>不用先学会我们的术语。</h2>
            <p>系统会把一句话拆成候选研究问题，给出可验证性预判与下一步。不会检索文献，也不会替你下结论。</p>
          </section>
          <div id="home-feedback"></div>
          <section class="card home-quick">
            <div class="section-heading">
              <div><span class="eyebrow">DO IT NOW / 三步之内</span><h2>现在就能做的事</h2></div>
              <span id="home-todo-count" class="muted">正在汇总待办…</span>
            </div>
            <div class="row">
              <a class="quick-card primary" href="#/a">提交假设<span>一句话 → 立刻拿到回执</span></a>
              <a class="quick-card" href="#/overview">看回执状态<span>主张全貌与下一步</span></a>
              <button class="quick-card" type="button" id="home-todo-jump">我的待办<span>按优先级排好</span></button>
            </div>
            <div id="home-todos" class="todo-list"><p class="muted">正在汇总待办…</p></div>
            <p class="muted">待办是只读派生：点开只是跳转，处置仍要回到对应模块完成，点掉不等于处理完。</p>
          </section>
          <section class="card starter-input">
            <label for="home-goal">你想研究的问题</label>
            <textarea id="home-goal" rows="3" maxlength="400" placeholder="例如：比较两种催化剂在相同条件下的产氢效率"></textarea>
            <div class="starter-controls">
              <label class="inline-field">提交者 ID<input id="home-submitter" value="${escaping(currentSubmitter())}" /></label>
              <button id="home-suggest" class="primary" type="button">生成候选研究问题</button>
            </div>
            <div id="home-quick" class="quick-chips"></div>
          </section>
          <section id="home-suggestions" class="suggestion-section"></section>
          <div id="home-result"></div>
          <div class="grid two starter-lower">
            <section class="card">
              <div class="section-heading"><div><span class="eyebrow">TRY BEFORE COMMIT</span><h2>示例数据试跑</h2></div><button id="home-sample-btn" type="button">运行示例</button></div>
              <p class="muted">用内置的 4+4 示例数据走一遍“分析 → 校准”，看看完整闭环长什么样。</p>
              <div id="home-sample-result"></div>
            </section>
            <section class="card">
              <div class="section-heading"><div><span class="eyebrow">GLOSSARY / 双解</span><h2>术语不必先背</h2></div></div>
              <div id="home-glossary-list" class="glossary-chips"></div>
              <div id="home-glossary-detail" class="glossary-detail"></div>
            </section>
          </div>
          <section class="card">
            <div class="section-heading"><div><span class="eyebrow">YOUR RECENT</span><h2>我的最近记录</h2></div></div>
            <div id="home-recent"></div>
          </section>`;
        },
        mount() {
          byId("home-suggest").addEventListener("click", () => void suggest());
          byId("home-sample-btn").addEventListener("click", () => void runSample());
          byId("home-todo-jump").addEventListener("click", () => byId("home-todos").scrollIntoView({ behavior: "smooth", block: "center" }));
          void loadTodos();
          byId("home-goal").addEventListener("keydown", (event) => {
            if ((event.ctrlKey || event.metaKey) && event.key === "Enter") void suggest();
          });
          byId("home-suggestions").addEventListener("click", (event) => {
            const button = event.target.closest("button[data-choose]");
            if (button) void choose(Number(button.dataset.choose));
          });
          byId("home-glossary-list").addEventListener("click", (event) => {
            const button = event.target.closest("button[data-term]");
            if (button) void showTerm(button.dataset.term);
          });
          byId("home-recent").addEventListener("click", (event) => {
            const row = event.target.closest("button[data-claim]");
            if (!row || !row.dataset.claim) return;
            rememberClaim(row.dataset.claim);
            toast("已记住该主张编号，可在其他页面直接使用");
          });
          void loadHome();
          void (async () => {
            try {
              const homeData = await api("GET", "/ui/home");
              const node = byId("home-quick");
              if (node) {
                node.innerHTML = homeData.quick_starts.map((item) => `<button type="button" class="glossary-chip" data-prompt="${escaping(item.prompt)}">${escaping(item.label)}</button>`).join("");
                node.addEventListener("click", (event) => {
                  const button = event.target.closest("button[data-prompt]");
                  if (!button) return;
                  byId("home-goal").value = button.dataset.prompt || "";
                  byId("home-goal").focus();
                });
              }
            } catch {
              /* 快速入口失败不阻塞主流程 */
            }
          })();
        },
      };
    }

    /* ============================ 数据与统计 ============================ */

    function analyticsView() {
      let table = null;
      let analysis = null;
      let calibration = null;
      let busy = false;

      function renderColumns() {
        const node = byId("an-columns");
        if (!node) return;
        if (!table) {
          node.innerHTML = `<p class="muted">先粘贴表格并点击“识别字段”。</p>`;
          return;
        }
        const numeric = table.columns.filter((column) => column.kind === "numeric");
        const all = table.columns;
        node.innerHTML = `<div class="table-scroll"><table><thead><tr><th>列名</th><th>推断类型</th><th>置信度</th><th>缺失</th><th>示例</th></tr></thead><tbody>
          ${all.map((column) => `<tr><td>${escaping(column.name)}</td><td>${escaping(column.kind)}</td><td>${fmt(column.confidence * 100, 0)}%</td><td>${column.missing}</td><td class="mono">${escaping((column.examples || []).join(" | "))}</td></tr>`).join("")}
        </tbody></table></div>
        <div class="ingest-warnings">${table.warnings.length ? list(table.warnings) : `<p class="muted">未发现需要人工确认的问题。</p>`}</div>
        <div class="column-pickers">
          <label>分组列<select id="an-group">${all.map((column) => `<option value="${escaping(column.name)}">${escaping(column.name)}</option>`).join("")}</select></label>
          <label>数值列<select id="an-value">${numeric.map((column) => `<option value="${escaping(column.name)}">${escaping(column.name)}</option>`).join("")}</select></label>
          <button id="an-run" class="primary" type="button">开始分析</button>
        </div>
        <p class="muted mono">${table.row_count} 行 · 分隔符 ${table.delimiter === "\t" ? "TAB" : escaping(table.delimiter)} · 重复行 ${table.duplicate_rows}</p>`;
        byId("an-run").addEventListener("click", () => void run());
      }

      function renderAnalysis() {
        const node = byId("an-result");
        if (!node) return;
        if (!analysis) {
          node.innerHTML = "";
          return;
        }
        const a = analysis.analysis;
        node.innerHTML = `<div class="result-panel">
          <div class="result-head">${badge(a.method === "welch_t" ? "Welch t" : "Mann–Whitney U", "ok")}<strong>${escaping(a.methodReason)}</strong></div>
          <div class="protocol-grid">
            ${a.groups.map((group) => `<div><small>${escaping(group.name)}</small><strong>n=${group.n} · 均值 ${fmt(group.mean)}</strong><span class="muted">中位数 ${fmt(group.median)}</span></div>`).join("")}
          </div>
          <p><strong>p = ${escaping(fmt(a.statistics.pValue, 3))}</strong> · 均值差 ${escaping(fmt(a.statistics.meanDifference))} · 95% CI [${escaping(fmt(a.statistics.confidenceInterval95[0]))}, ${escaping(fmt(a.statistics.confidenceInterval95[1]))}] · Cohen's d ${escaping(fmt(a.effectSize.value))}（${escaping(a.effectSize.magnitude)}）</p>
          <h4>前提检查</h4>
          <ul class="assumption-list">${a.assumptions.map((item) => `<li>${badge(item.state, item.state === "passed" ? "ok" : "warn")} ${escaping(item.detail)}</li>`).join("")}</ul>
          <h4>可直接引用的报告句</h4>
          <p class="report-sentence">${escaping(a.reportSentence)}</p>
          <button type="button" id="an-copy" class="ghost">复制报告句</button>
          <h4>解释边界</h4>${list(a.limitations)}
          <div class="calibrate-box">
            <label for="an-claim">把你的结论写在这里，系统检查措辞是否超出证据</label>
            <textarea id="an-claim" rows="2">处理组在本批数据中表现出差异</textarea>
            <div class="result-actions">
              <button id="an-calibrate" class="primary" type="button">校准结论措辞</button>
              <button id="an-save-claim" type="button">挂到最近的主张</button>
            </div>
            <div id="an-calibration"></div>
          </div>
        </div>`;
        byId("an-copy").addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(a.reportSentence);
            toast("报告句已复制");
          } catch {
            toast("浏览器未授权剪贴板，请手动选择复制");
          }
        });
        byId("an-calibrate").addEventListener("click", () => void calibrate());
        byId("an-save-claim").addEventListener("click", () => void rerunWithClaim());
      }

      async function ingest() {
        const text = byId("an-text").value;
        byId("an-feedback").replaceChildren();
        try {
          const response = await api("POST", "/analytics/ingest", { text });
          table = response.table;
          analysis = null;
          calibration = null;
          renderColumns();
          renderAnalysis();
        } catch (error) {
          fail(byId("an-feedback"), error);
        }
      }

      async function run() {
        if (busy || !table) return;
        busy = true;
        const button = byId("an-run");
        button.disabled = true;
        button.textContent = "分析中…";
        try {
          const response = await api("POST", "/analytics/analyze", {
            text: byId("an-text").value,
            group_column: byId("an-group").value,
            value_column: byId("an-value").value,
          });
          analysis = response;
          calibration = null;
          renderAnalysis();
          toast("统计记录已写入账本（不改变单据状态）");
        } catch (error) {
          fail(byId("an-feedback"), error);
        } finally {
          busy = false;
          if (byId("an-run")) {
            byId("an-run").disabled = false;
            byId("an-run").textContent = "开始分析";
          }
        }
      }

      async function calibrate() {
        const claim = byId("an-claim").value.trim();
        const node = byId("an-calibration");
        try {
          const response = await api("POST", "/calibrations", {
            claim,
            analysis_id: analysis.analysis.analysisId,
            claim_id: localStorage.getItem("rq_last_claim") || undefined,
          });
          calibration = response;
          const c = response.calibration;
          node.innerHTML = `<div class="calibration-card">
            <div class="suggestion-meta">${badge(VERDICT_TEXT[c.verdict] || c.verdict, c.verdict === "match" ? "ok" : "warn")}<span>主张 ${escaping(c.claimStrength)} / 证据 ${escaping(c.evidenceStrength)}</span></div>
            <h4>建议表述</h4><p class="report-sentence">${escaping(c.suggestedWording)}</p>
            ${c.triggers.length ? `<h4>触发原因</h4>${list(c.triggers.map((trigger) => `${trigger.word}：${trigger.reason}`))}` : ""}
            ${c.gaps.length ? `<h4>仍缺什么</h4>${list(c.gaps)}` : ""}
            <p class="muted">${escaping(response.note)}</p>
          </div>`;
        } catch (error) {
          fail(node, error);
        }
      }

      async function rerunWithClaim() {
        const claimId = localStorage.getItem("rq_last_claim");
        if (!claimId) {
          toast("还没有记住的主张：请先在“起步”或“提交假设”中创建一条");
          return;
        }
        try {
          const response = await api("POST", "/analytics/analyze", {
            text: byId("an-text").value,
            group_column: byId("an-group").value,
            value_column: byId("an-value").value,
            claim_id: claimId,
          });
          analysis = response;
          renderAnalysis();
          toast(`已挂到主张 ${claimId}，可在“证据故事”中查看`);
        } catch (error) {
          fail(byId("an-feedback"), error);
        }
      }

      async function runPaired() {
        const node = byId("an-paired-result");
        const splitNums = (value) => value.split(/[,\s]+/).filter(Boolean).map(Number);
        try {
          const res = await api("POST", "/analytics/paired", {
            before: splitNums(byId("an-paired-before").value),
            after: splitNums(byId("an-paired-after").value),
          });
          const t = res.paired_t;
          const r = res.signed_rank;
          node.innerHTML = `<div class="result-panel">
            <p><strong>配对 t：</strong>t(${t.df})=${fmt(t.t, 3)} · p=${fmt(t.p_value, 4)} · dz=${fmt(t.effect_size_dz, 3)}（${escaping(t.direction)}）</p>
            <p><strong>符号秩：</strong>W+=${r.w_plus} · p=${fmt(r.p_value, 4)} · ${escaping(r.method)}${r.ties_present ? "（存在并列，用近似）" : ""}</p>
            <p class="muted">${escaping(res.agreement)}</p>
            <ul class="assumption-list">${res.assumptions.map((n) => `<li>${badge(n.status, n.status === "ok" ? "ok" : "warn")} ${escaping(n.detail)}</li>`).join("")}</ul>
            <p class="muted">${escaping(res.note)}</p></div>`;
        } catch (error) {
          fail(node, error);
        }
      }

      async function runBh() {
        const node = byId("an-bh-result");
        const pValues = byId("an-bh-p").value.split(/[,\s]+/).filter(Boolean).map(Number);
        try {
          const res = await api("POST", "/analytics/multiple-comparisons", { p_values: pValues });
          node.innerHTML = `<div class="result-panel">
            <p><strong>${res.test_count} 项检验</strong> · 未校正显著 ${res.uncorrected_rejections} · 校正后 ${res.corrected_rejections}</p>
            <div class="table-scroll"><table><thead><tr><th>#</th><th>原始 p</th><th>校正 q</th><th>结论</th></tr></thead><tbody>
              ${res.results.map((row) => `<tr><td>${row.index + 1}</td><td class="mono">${fmt(row.p_value, 4)}</td><td class="mono">${fmt(row.q_value, 4)}</td><td>${row.rejected ? "显著" : "不显著"}</td></tr>`).join("")}
            </tbody></table></div>
            <p class="muted">${escaping(res.note)}</p>
            <p class="muted">${escaping(res.caveat)}</p></div>`;
        } catch (error) {
          fail(node, error);
        }
      }

      async function runUnitCheck() {
        const node = byId("an-unit-result");
        const variables = byId("an-unit-vars").value.split(/\n/).filter((line) => line.trim()).map((line) => {
          const parts = line.split(",").map((part) => part.trim());
          return { name: parts[0] || "", kind: parts[1] || "numeric", unit: parts[2] || null };
        });
        try {
          const res = await api("POST", "/analytics/unit-check", { variables });
          const issueHtml = res.issues.length
            ? `<ul>${res.issues.map((issue) => `<li>${badge(issue.severity, issue.severity === "bad" ? "bad" : "warn")} ${escaping(issue.variable)}：${escaping(issue.detail)}（${escaping(issue.code)}）</li>`).join("")}</ul>`
            : `<p class="muted">未发现单位问题。</p>`;
          node.innerHTML = `<div class="result-panel">
            <p><strong>${res.count} 个问题</strong> · 阻断：${res.blocking ? "是" : "否"}</p>
            ${issueHtml}
            <p class="muted">${escaping(res.note)}</p></div>`;
        } catch (error) {
          fail(node, error);
        }
      }

      return {
        title: "数据与统计",
        hint: "粘贴表格 → 确认列语义 → 真实统计 → 校准措辞；原始数据不落库",
        render() {
          return `<section class="starter-hero compact">
            <span class="eyebrow">DATA &amp; STATISTICS</span>
            <h2>数据先看清，再谈结论。</h2>
            <p>系统会推断列类型、标出缺失与重复，并按前提自动选择检验；它不会替你断言因果。</p>
          </section>
          <div id="an-feedback"></div>
          <section class="card">
            <div class="section-heading"><div><span class="eyebrow">STEP 1 / 导入</span><h2>粘贴 CSV 或 TSV</h2></div><button id="an-sample" type="button">填入示例数据</button></div>
            <textarea id="an-text" rows="8" placeholder="组,值&#10;对照,10&#10;对照,12&#10;处理,15&#10;处理,16"></textarea>
            <div class="starter-controls"><button id="an-ingest" class="primary" type="button">识别字段</button><span class="muted">每组至少 2 个数值；单次最多 5000 行</span></div>
          </section>
          <section class="card"><div class="section-heading"><div><span class="eyebrow">STEP 2 / 确认</span><h2>列语义与数据质量</h2></div></div><div id="an-columns"></div></section>
          <section class="card"><div class="section-heading"><div><span class="eyebrow">STEP 3 / 结果</span><h2>统计与结论校准</h2></div></div><div id="an-result"></div></section>
          <section class="card qc-panel" id="stats-qc"><div class="section-heading"><div><span class="eyebrow">STEP 4 / 质控工具</span><h2>配对检验 · 多重比较 · 单位诊断</h2></div></div>
            <div class="grid two">
              <div><h4>配对检验（前后测）</h4>
                <label>处理前（逗号或空格分隔）<input id="an-paired-before" placeholder="10, 12, 14, 16, 18" /></label>
                <label>处理后<input id="an-paired-after" placeholder="12, 15, 16, 19, 22" /></label>
                <button id="an-paired-run" class="primary" type="button">运行配对检验</button>
                <div id="an-paired-result"></div>
              </div>
              <div><h4>多重比较校正（BH，输出 q 值）</h4>
                <label>未校正 p 值（逗号分隔）<input id="an-bh-p" placeholder="0.01, 0.04, 0.03, 0.2" /></label>
                <button id="an-bh-run" class="primary" type="button">计算 q 值</button>
                <div id="an-bh-result"></div>
              </div>
            </div>
            <h4>单位诊断</h4>
            <label>每行一个变量：名称,类型(numeric|text|date),单位<textarea id="an-unit-vars" rows="3" placeholder="产氢速率,numeric,mL/min&#10;温度,numeric,&#10;样本编号,text,"></textarea></label>
            <button id="an-unit-run" class="primary" type="button">检查单位</button>
            <div id="an-unit-result"></div>
          </section>`;
        },
        mount() {
          byId("an-sample").addEventListener("click", () => {
            byId("an-text").value = SAMPLE_CSV;
            toast("已填入示例数据（8 行，两组）");
          });
          byId("an-ingest").addEventListener("click", () => void ingest());
          byId("an-paired-run").addEventListener("click", () => void runPaired());
          byId("an-bh-run").addEventListener("click", () => void runBh());
          byId("an-unit-run").addEventListener("click", () => void runUnitCheck());
          renderColumns();
        },
      };
    }

    /* ============================ 主张全貌 ============================ */

    function claimOverviewView() {
      let claimId = "";
      let data = null;

      function renderAll() {
        const node = byId("ov-body");
        if (!node) return;
        if (!claimId) {
          node.innerHTML = `<div class="empty-state"><strong>缺少主张编号</strong><p>从“起步”或“数据与统计”进入，或直接在下方粘贴主张编号。</p></div>`;
          return;
        }
        if (!data) {
          node.innerHTML = `<p class="muted">正在读取主张 ${escaping(claimId)} 的全貌…</p>`;
          return;
        }
        const u = data.uncertainty;
        node.innerHTML = `<div class="overview-grid">
          <div>
            <div class="result-head">${badge(u.receipt, u.receipt === "ALLOW" ? "ok" : "warn")}<span>证据水平：${escaping(LEVEL_TEXT[u.level] || u.level)}</span></div>
            <h3>${escaping(data.claim.natural_language || "（未填写自然语言主张）")}</h3>
            <p class="muted mono">${escaping(data.claim.claimId)} · ${escaping(data.claim.domain_tag)}</p>
            <h4>下一步</h4>${list(data.next_steps, "numbered-list")}
            <h4>还缺什么</h4>${u.gaps.length ? list(u.gaps) : `<p class="muted">当前没有检测到结构性缺口。</p>`}
            <p class="muted">${escaping(data.note)}</p>
          </div>
          <div>
            <h4>证据故事线（最近 12 条）</h4>
            <ol class="story-line">${data.story.map((node2) => `<li class="story-${escaping(node2.tone)}"><strong>${escaping(node2.title)}</strong><p>${escaping(node2.detail)}</p><small>${escaping(node2.createdAt)} · seq ${node2.seq}</small></li>`).join("")}</ol>
          </div>
        </div>`;
      }

      async function load(id) {
        claimId = String(id || "").trim();
        data = null;
        renderAll();
        if (!claimId) return;
        try {
          data = await api("GET", `/ui/claim/${encodeURIComponent(claimId)}/overview`);
          renderAll();
        } catch (error) {
          fail(byId("ov-body"), error);
        }
      }

      return {
        title: "主张全貌",
        hint: "一屏看完状态、缺口、证据故事线与下一步",
        render() {
          return `<section class="starter-hero compact">
            <span class="eyebrow">ONE CLAIM, ONE STORY</span>
            <h2>这条结论凭什么？</h2>
            <p>把账本事件翻译成人话：谁做了什么、依据是什么、现在卡在哪。只读聚合，不改变任何状态。</p>
          </section>
          <section class="card">
            <div class="starter-controls">
              <label class="inline-field">主张编号<input id="ov-claim" placeholder="hypothesis id" /></label>
              <button id="ov-load" class="primary" type="button">查看全貌</button>
            </div>
            <div id="ov-feedback"></div>
          </section>
          <section class="card"><div id="ov-body"></div></section>`;
        },
        mount() {
          const input = byId("ov-claim");
          input.value = localStorage.getItem("rq_last_claim") || "";
          if (input.value) void load(input.value);
          byId("ov-load").addEventListener("click", () => void load(input.value));
          input.addEventListener("keydown", (event) => {
            if (event.key === "Enter") void load(input.value);
          });
        },
      };
    }

    return {
      "/home": homeView(),
      "/analytics": analyticsView(),
      "/overview": claimOverviewView(),
    };
  };
})();
