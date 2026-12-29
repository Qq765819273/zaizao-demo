(() => {
  "use strict";

  window.createAssistantViews = function createAssistantViews(helpers) {
    const { api, escapeHtml, badge, fail, toast } = helpers;
    const byId = (id) => document.getElementById(id);
    const intentNames = {
      research_design: "科研设计",
      experiment_plan: "实验方案",
      data_analysis: "数据分析",
      conclusion_drafting: "结论草案",
      literature_review: "文献策略",
      revise_plan: "方案修订",
      workflow_status: "进度回顾",
      unknown: "需要澄清",
    };
    const stageNames = { design: "科研设计", experiment_plan: "实验方案", analysis: "数据分析", conclusion: "结论草案" };

    function numberLabel(value) {
      const number = Number(value);
      if (!Number.isFinite(number)) return "-";
      return Number.isInteger(number) ? String(number) : String(Number(number.toFixed(6)));
    }

    function list(items, className = "") {
      return `<ul${className ? ` class="${className}"` : ""}>${(items || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
    }

    function artifactMarkup(artifact) {
      const data = artifact.content || {};
      if (artifact.kind === "research_design") {
        return `<article class="assistant-artifact">
          <div class="artifact-heading"><span>01 / DESIGN</span>${badge(data.status, "warn")}</div>
          <h3>${escapeHtml(artifact.title)}</h3>
          <p class="artifact-question">${escapeHtml(data.researchQuestion)}</p>
          <dl class="artifact-facts"><div><dt>研究领域</dt><dd>${escapeHtml(data.domainTag)}</dd></div><div><dt>自变量</dt><dd>${escapeHtml(data.variables?.independent)}</dd></div><div><dt>主要结局</dt><dd>${escapeHtml(data.variables?.dependent)}</dd></div></dl>
          <h4>可检验假设</h4><p>${escapeHtml(data.testableHypothesis)}</p>
          <h4>验证步骤</h4>${list(data.validationSteps, "numbered-list")}
        </article>`;
      }
      if (artifact.kind === "experiment_plan") {
        return `<article class="assistant-artifact">
          <div class="artifact-heading"><span>02 / PROTOCOL</span>${badge(data.status, "warn")}</div>
          <h3>${escapeHtml(artifact.title)}</h3>
          <div class="protocol-grid"><div><small>每组样本量</small><strong>${data.sampleSizePerGroup === null ? "待功效分析" : escapeHtml(data.sampleSizePerGroup)}</strong></div><div><small>随机化</small><strong>${data.randomization ? "已声明" : "待声明"}</strong></div><div><small>盲法</small><strong>${data.blinding ? "已声明" : "待声明"}</strong></div></div>
          <h4>对照与重复</h4>${list(data.controls)}
          <h4>测量记录</h4>${list(data.measurements)}
          <h4>执行边界</h4>${list(data.safeguards)}
          ${data.revisions?.length ? `<h4>本轮修订记录</h4>${list(data.revisions)}` : ""}
        </article>`;
      }
      if (artifact.kind === "data_analysis") {
        return `<article class="assistant-artifact artifact-wide">
          <div class="artifact-heading"><span>03 / ANALYSIS</span>${badge("computed_locally", "ok")}</div>
          <h3>${escapeHtml(artifact.title)}</h3>
          <p class="mono muted">${escapeHtml(data.inputDigest)} · ${escapeHtml(data.analysisId)}</p>
          <div class="table-scroll"><table><thead><tr><th>分组</th><th>n</th><th>均值</th><th>样本标准差</th><th>中位数</th><th>最小</th><th>最大</th></tr></thead><tbody>
            ${(data.groups || []).map((group) => `<tr><td>${escapeHtml(group.name)}</td><td>${group.n}</td><td>${numberLabel(group.mean)}</td><td>${numberLabel(group.standardDeviation)}</td><td>${numberLabel(group.median)}</td><td>${numberLabel(group.minimum)}</td><td>${numberLabel(group.maximum)}</td></tr>`).join("")}
          </tbody></table></div>
          ${data.comparison ? `<p class="comparison-result"><span>两组均值差</span><strong>${escapeHtml(data.comparison.treatment)} − ${escapeHtml(data.comparison.baseline)} = ${numberLabel(data.comparison.meanDifference)}</strong></p>` : ""}
          <div class="boundary-note"><strong>解释边界</strong>${list(data.limitations)}</div>
        </article>`;
      }
      if (artifact.kind === "conclusion_draft") {
        return `<article class="assistant-artifact">
          <div class="artifact-heading"><span>04 / CONCLUSION</span>${badge(data.status, "warn")}</div>
          <h3>${escapeHtml(artifact.title)}</h3>
          <p class="mono muted">绑定分析 ${escapeHtml(data.analysisId)}</p>
          ${list(data.statements, "conclusion-statements")}
          <div class="boundary-note"><strong>不得越界</strong>${list(data.limitations)}</div>
          <p class="signoff-note">Receipt 未改变 · 必须人类签核</p>
        </article>`;
      }
      return `<article class="assistant-artifact">
        <div class="artifact-heading"><span>LITERATURE / STRATEGY</span>${badge("not_executed", "warn")}</div>
        <h3>${escapeHtml(artifact.title)}</h3>
        <h4>建议数据库</h4>${list(data.databases)}
        <h4>检索记录字段</h4>${list(data.recordFields)}
        <p class="muted">此产物是检索策略，不是已经完成的文献检索。</p>
      </article>`;
    }

    function assistantView() {
      let session = null;
      let sessions = [];
      let capabilities = null;
      let models = [];
      let freshness = null;
      let busy = false;

      function renderSessions() {
        const node = byId("assistant-sessions");
        if (!node) return;
        node.innerHTML = sessions.length ? sessions.map((item) => `<li><button type="button" data-session-id="${escapeHtml(item.sessionId)}" class="${session?.sessionId === item.sessionId ? "active" : ""}">
          <strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(stageNames[item.stage] || item.stage)} · ${item.turnCount} 回合</small>
        </button></li>`).join("") : `<li class="empty">首个问题发送后，研究会话会出现在这里。</li>`;
      }

      function renderTurns() {
        const node = byId("assistant-turns");
        if (!node) return;
        if (!session) {
          node.innerHTML = `<div class="assistant-welcome"><span class="eyebrow">NATURAL LANGUAGE RESEARCH</span><h2>从研究问题开始，<br>而不是从命令开始。</h2><p>用一句话描述目标。后续可以直接说“制定方案”“分析这组数据”或“根据刚才的结果写结论草案”。</p><div class="dialogue-example"><span>你可以这样输入数据</span><code>分析数据：\n对照组：10, 12, 11, 13\n实验组：15, 16, 14, 17</code></div></div>`;
          return;
        }
        node.innerHTML = session.turns.map((turn, index) => `<div class="dialogue-pair">
          <div class="user-turn"><span>你 · ${String(index + 1).padStart(2, "0")}</span><p>${escapeHtml(turn.message)}</p></div>
          <div class="agent-turn"><div class="agent-turn-meta">${badge(intentNames[turn.intent] || turn.intent, turn.intent === "unknown" ? "warn" : "ok")}<span>${escapeHtml(turn.parser)}</span></div><p>${escapeHtml(turn.summary)}</p>${turn.matchedTerms?.length ? `<small>识别依据：${escapeHtml(turn.matchedTerms.join("、"))}</small>` : ""}</div>
        </div>`).join("");
        node.scrollTop = node.scrollHeight;
      }

      function renderArtifacts() {
        const node = byId("assistant-artifacts");
        if (!node) return;
        const latest = session?.turns?.at(-1);
        node.innerHTML = latest?.artifacts?.length
          ? latest.artifacts.map(artifactMarkup).join("")
          : `<div class="artifact-empty"><span>OUTPUT / 00</span><h3>等待可复核产物</h3><p>设计、方案、统计与结论会显示在这里。没有实际数据时，系统不会生成结论。</p></div>`;
        const context = byId("assistant-context");
        if (context) {
          context.innerHTML = session ? `<span>${escapeHtml(session.domainTag)}</span><strong>${escapeHtml(stageNames[session.stage] || session.stage)}</strong><small>${session.turnCount} 回合 · ${session.context?.analyses?.length || 0} 次分析</small>` : `<span>尚未开始</span><strong>新研究</strong><small>0 回合</small>`;
        }
      }

      function renderCapabilities() {
        const node = byId("assistant-intents");
        if (!node || !capabilities) return;
        node.innerHTML = capabilities.intents.filter((intent) => intent.id !== "unknown").map((intent) => `<button type="button" data-prompt="${escapeHtml(intent.example)}" title="${escapeHtml(intent.description)}">${escapeHtml(intentNames[intent.id] || intent.id)}</button>`).join("");
        const evaluation = capabilities.evaluation;
        const target = byId("assistant-evaluation");
        if (target) {
          target.innerHTML = `<div><small>固定中文回归集</small><strong>${evaluation.correct} / ${evaluation.sampleCount}</strong><span>${(evaluation.accuracy * 100).toFixed(2)}%</span></div><div><small>生产 ≥98% 指标</small><strong class="${evaluation.productionTargetMet ? "metric-ok" : "metric-open"}">${evaluation.productionTargetMet ? "已闭合" : "未闭合"}</strong><span>外部盲测 ${evaluation.externalBlindSampleCount} 条</span></div><p>${escapeHtml(evaluation.note)}</p>`;
        }
      }

      function renderModels() {
        const node = byId("assistant-models");
        if (!node) return;
        const rules = models.filter((model) => model.kind !== "external_llm");
        const external = models.filter((model) => model.kind === "external_llm");
        const ready = external.filter((model) => model.availability === "available");
        const empty = external.filter((model) => model.availability !== "available");
        const card = (model) => `<article class="model-entry">
          <div class="model-entry-head"><span class="model-kind">${model.kind === "external_llm" ? "LLM / SHADOW" : "LOCAL / RULES"}</span>${badge(model.availability, model.availability === "available" ? "ok" : "warn")}</div>
          <h3>${escapeHtml(model.modelName || "外部模型未配置")}</h3><p>${escapeHtml(model.description)}</p>
          <dl><div><dt>提供方</dt><dd>${escapeHtml(model.provider)}</dd></div><div><dt>发布日期</dt><dd>${escapeHtml(model.releaseDate || "未声明")} · ${escapeHtml(model.releaseStatus)}</dd></div><div><dt>执行角色</dt><dd>${escapeHtml(model.executionRole)}</dd></div></dl>
          <details><summary>能力与限制</summary><h4>能力</h4>${list(model.capabilities)}<h4>限制</h4>${list(model.limitations)}</details>
        </article>`;
        // 空槽位不逐个占版面：折叠成一张清单，直接告诉用户该填哪三个变量
        const emptyBlock = empty.length === 0 ? "" : `<details class="model-slots"><summary>未配置的端点槽位 ${empty.length} 个（可接入至多 10 个 OpenAI 兼容模型）</summary>
          <ul>${empty.map((model) => `<li><code>${escapeHtml(model.id.replace("model-", ""))}</code>：${escapeHtml(
            (model.limitations || []).find((line) => line.startsWith("缺少 ")) || "缺少端点配置",
          )}</li>`).join("")}</ul>
          <p class="muted">配齐 ${"BASE_URL / API_KEY / NAME"} 后重启服务即自动接入；未配齐时不会发起任何网络请求。</p>
        </details>`;
        node.innerHTML = [...rules, ...ready].map(card).join("") + emptyBlock;
        if (freshness && byId("model-freshness")) byId("model-freshness").textContent = freshness.note;
        const health = byId("model-health");
        if (health) health.disabled = ready.length === 0 || busy;
      }

      function renderAll() {
        renderSessions();
        renderTurns();
        renderArtifacts();
        renderCapabilities();
        renderModels();
        const send = byId("assistant-send");
        if (send) send.disabled = busy;
      }

      async function loadSession(sessionId) {
        try {
          const response = await api("GET", `/assistant/sessions/${encodeURIComponent(sessionId)}`);
          session = response.session;
          renderAll();
        } catch (error) {
          fail(byId("assistant-feedback"), error);
        }
      }

      async function loadInitial() {
        try {
          const [sessionResponse, capabilityResponse, modelResponse] = await Promise.all([
            api("GET", "/assistant/sessions"),
            api("GET", "/assistant/capabilities"),
            api("GET", "/assistant/models"),
          ]);
          sessions = sessionResponse.sessions || [];
          capabilities = capabilityResponse;
          models = modelResponse.models || [];
          freshness = modelResponse.freshness;
          renderAll();
        } catch (error) {
          fail(byId("assistant-feedback"), error);
        }
      }

      async function submitMessage() {
        const input = byId("assistant-message");
        const message = input.value.trim();
        if (!message || busy) {
          if (!message) fail(byId("assistant-feedback"), new Error("请先输入研究问题或科研指令。"));
          return;
        }
        busy = true;
        byId("assistant-feedback").replaceChildren();
        renderModels();
        byId("assistant-send").disabled = true;
        byId("assistant-send").textContent = "正在解析与执行…";
        try {
          const response = await api("POST", "/assistant/messages", { session_id: session?.sessionId, message });
          session = response.session;
          input.value = "";
          const listResponse = await api("GET", "/assistant/sessions");
          sessions = listResponse.sessions || [];
          renderAll();
          toast(`已记录 ${intentNames[response.turn.intent] || response.turn.intent} 回合；账本事件 ${response.event_id}`);
        } catch (error) {
          fail(byId("assistant-feedback"), error);
        } finally {
          busy = false;
          byId("assistant-send").disabled = false;
          byId("assistant-send").textContent = "发送科研指令";
          renderModels();
        }
      }

      function intentResultHtml(data) {
        if (data.fallback) {
          return `<p class="muted">未命中任何已登记意图（fallback=true）：请补充关键词，系统不猜测执行任何动作。</p>
            <p class="muted mono">词典 ${escapeHtml(data.dictionary.version)} · ${escapeHtml(data.dictionary.hash.slice(0, 12))}…</p>`;
        }
        const rows = data.intents
          .map(
            (item) => `<tr><td>${escapeHtml(item.label)}</td><td>${item.score}</td><td>${item.coverage.toFixed(4)}</td><td class="mono">${escapeHtml(item.score_expr)}</td><td>${item.matched_terms
              .map((term) => `${escapeHtml(term.term)}×${term.count}@${term.spans.map((span) => `${span.start}-${span.end}`).join(",")}`)
              .join("；")}</td></tr>`,
          )
          .join("");
        return `<div class="table-scroll"><table><thead><tr><th>意图</th><th>得分</th><th>覆盖率</th><th>算式</th><th>命中术语（偏移）</th></tr></thead><tbody>${rows}</tbody></table></div>
          <p class="muted mono">词典 ${escapeHtml(data.dictionary.version)} · ${escapeHtml(data.dictionary.hash.slice(0, 12))}… · 字符 ${data.stats.chars} · 句子 ${data.stats.sentences} · 命中 ${data.stats.term_occurrences} 次 / 去重 ${data.stats.distinct_terms} 个</p>`;
      }

      async function runIntentAudit(event) {
        if (event) event.preventDefault();
        const output = byId("intent-result");
        output.innerHTML = `<p class="muted">正在按封闭词表扫描…</p>`;
        try {
          const data = await api("POST", "/intent/parse", { text: byId("intent-text").value });
          output.innerHTML = intentResultHtml(data);
        } catch (error) {
          output.innerHTML = "";
          fail(output, error);
        }
      }

      async function checkHealth() {
        const output = byId("model-health-result");
        const button = byId("model-health");
        button.disabled = true;
        output.textContent = "正在执行真实最小推理请求…";
        try {
          const result = await api("POST", "/assistant/models/health", {});
          output.textContent = result.state === "healthy"
            ? `健康：真实模型 ${result.model} 已返回 OK（${result.latencyMs} ms）。`
            : `未通过：${result.state}${result.message ? ` · ${result.message}` : ""}`;
          output.className = result.state === "healthy" ? "health-result ok" : "health-result bad";
        } catch (error) {
          fail(output, error);
        } finally {
          button.disabled = false;
        }
      }

      return {
        title: "自然语言科研助手",
        hint: "设计 → 方案 → 真实统计 → 受限结论；所有回合留痕，人类签核权不变",
        render() {
          return `<section class="assistant-hero">
            <div><span class="eyebrow">RESEARCH COPILOT / Y</span><h2>把科研思路说清楚，<br>剩下的逐步变成可复核产物。</h2><p>无需代码或专业命令。每次只执行识别到的动作；无法识别、缺少数据或涉及签核时会明确停下。</p></div>
            <div id="assistant-context" class="assistant-context"><span>尚未开始</span><strong>新研究</strong><small>0 回合</small></div>
          </section>
          <div id="assistant-feedback"></div>
          <section class="assistant-workbench">
            <aside class="assistant-history"><div class="panel-heading"><h3>研究会话</h3><button id="assistant-new" type="button" class="link">新研究</button></div><ul id="assistant-sessions"><li class="empty">正在读取…</li></ul><div class="assistant-principle"><strong>会话边界</strong><p>只有本人或管理员可读取。目标、方案和统计结果随回合追加保存。</p></div></aside>
            <section class="assistant-dialogue">
              <div id="assistant-turns" class="assistant-turns" role="log" aria-live="polite"></div>
              <div class="assistant-composer"><div id="assistant-intents" class="intent-shortcuts" aria-label="科研意图示例"></div><form id="assistant-form"><label for="assistant-message">自然语言科研指令</label><textarea id="assistant-message" rows="5" maxlength="6000" placeholder="例如：请设计一项材料研究，比较催化剂 A 与催化剂 B 的产氢效率" required></textarea><div class="composer-footer"><span>数据格式：对照组：10, 12, 11（每组至少 2 个数值）</span><button id="assistant-send" class="primary" type="submit">发送科研指令</button></div></form></div>
            </section>
            <aside class="assistant-output"><div class="panel-heading"><h3>当前产物</h3><span>Human review</span></div><div id="assistant-artifacts"></div></aside>
          </section>
          <section class="assistant-evidence-grid">
            <article class="card evaluation-card"><div class="section-heading"><div><span class="eyebrow">MEASURED, NOT PROMISED</span><h2>意图识别实测</h2></div></div><div id="assistant-evaluation" class="evaluation-metrics"><p>正在运行固定回归集…</p></div></article>
            <article class="card model-card"><div class="section-heading"><div><span class="eyebrow">MODEL REGISTRY</span><h2>模型与真实可用性</h2></div><button id="model-health" type="button">检查外部模型</button></div><div id="assistant-models" class="model-list"></div><p id="model-freshness" class="muted"></p><p id="model-health-result" class="health-result">仅在点击后发起真实推理；目录加载不会隐式调用外部服务。</p></article>
            <article class="card intent-audit-card"><div class="section-heading"><div><span class="eyebrow">AUDITABLE RULES</span><h2>中文意图解析（可复核）</h2></div></div>
              <p class="muted">封闭词表 + 最长优先扫描：返回每个意图的得分算式、命中术语偏移与统计口径；纯本机规则，不联网、不写账本。</p>
              <form id="intent-form"><label for="intent-text">科研指令</label><textarea id="intent-text" rows="3" maxlength="2000" placeholder="例如：请制定实验方案，并计算每组样本量"></textarea><div class="composer-footer"><span>上限 2000 字符</span><button type="submit" class="primary">解析意图</button></div></form>
              <div id="intent-result"></div>
            </article>
          </section>`;
        },
        mount() {
          byId("assistant-form").addEventListener("submit", (event) => { event.preventDefault(); void submitMessage(); });
          byId("assistant-new").addEventListener("click", () => { session = null; byId("assistant-message").value = ""; renderAll(); byId("assistant-message").focus(); });
          byId("assistant-sessions").addEventListener("click", (event) => {
            const button = event.target.closest("button[data-session-id]");
            if (button) void loadSession(button.dataset.sessionId);
          });
          byId("assistant-intents").addEventListener("click", (event) => {
            const button = event.target.closest("button[data-prompt]");
            if (!button) return;
            byId("assistant-message").value = button.dataset.prompt || "";
            byId("assistant-message").focus();
          });
          byId("model-health").addEventListener("click", () => void checkHealth());
          byId("intent-form").addEventListener("submit", (event) => void runIntentAudit(event));
          void loadInitial();
        },
      };
    }

    return { "/assistant": assistantView() };
  };
})();
