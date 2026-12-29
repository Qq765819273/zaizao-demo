(() => {
  "use strict";

  /**
   * 阶段 AA：方案卡与任务中心。
   * 口径纪律：
   * - 方案卡是"可版本化草案"，保存/确认都不改变单据状态；
   * - 任务进度来自真实步骤，进程内存储，重启不恢复；
   * - 所有失败都显示原因与可执行建议，不用"稍后重试"糊过去。
   */
  window.createWorkbenchViews = function createWorkbenchViews(helpers) {
    const { api, escapeHtml, badge, fail, toast } = helpers;
    const byId = (id) => document.getElementById(id);
    const escaping = escapeHtml;

    const DESIGN_TEXT = { two_group_parallel: "两组平行对照", pre_post_single_group: "单组前后测" };
    const BLINDING_TEXT = { none: "无盲法", single: "单盲", double: "双盲" };
    const METHOD_TEXT = { auto: "自动判定", welch_t: "Welch t 检验", mann_whitney_u: "Mann–Whitney U" };
    const KIND_TEXT = { continuous: "连续变量", categorical: "分类变量", count: "计数" };
    const ROLE_TEXT = { control: "对照组", treatment: "处理组" };
    const STATUS_TEXT = { queued: "排队中", running: "执行中", succeeded: "已完成", failed: "失败", cancelled: "已取消", interrupted: "已中断" };
    const STATUS_KIND = { queued: "", running: "warn", succeeded: "ok", failed: "bad", cancelled: "", interrupted: "warn" };

    const num = (value, fallback = 0) => {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : fallback;
    };
    const time = (iso) => (iso ? String(iso).replace("T", " ").slice(0, 19) : "-");

    let groupsState = [];
    let measuresState = [];
    let currentPlan = null;

    /* ==================== 阶段 AX：执行单（方案 → 执行 → 数据集） ==================== */

    let execRecords = [];
    let execCurrent = null;

    const EXEC_STATUS_TEXT = { draft: "草稿", locked: "已锁定" };
    const EXEC_STATUS_KIND = { draft: "warn", locked: "ok" };

    /** 条件一行一条：`名称=值 单位`，单位不可省（无单位无法复核） */
    function parseConditions(text) {
      const lines = String(text || "")
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      const conditions = [];
      for (const line of lines) {
        const match = line.match(/^([^=]+)=(.+?)\s+(\S+)$/);
        if (!match) {
          throw new Error(`条件格式应为「名称=值 单位」，这一行无法解析：${line}`);
        }
        conditions.push({ key: match[1].trim(), value: match[2].trim(), unit: match[3].trim() });
      }
      return conditions;
    }

    function conditionsText(record) {
      return (record.conditions || []).map((item) => `${item.key}=${item.value} ${item.unit}`).join("\n");
    }

    function execListHtml() {
      if (!currentPlan) return `<p class="muted">先在左侧选择或保存一个方案，再生成执行单。</p>`;
      if (!execRecords.length) return `<p class="muted">该方案还没有执行单。点右上「从当前方案生成执行单」开始记录这一次实际做了什么。</p>`;
      return execRecords
        .map((record) => {
          const missing = record.completeness && record.completeness.missing ? record.completeness.missing : [];
          return `<div class="plan-list-row">
            <div class="plan-list-main">
              <span class="pill ${EXEC_STATUS_KIND[record.status] || ""}">${EXEC_STATUS_TEXT[record.status] || record.status}</span>
              <strong class="mono">${escaping(record.executionId.slice(0, 16))}…</strong>
              <span class="muted">方案 v${record.planVersion} · 条件 ${record.conditions.length} 条 · 偏离 ${record.deviations.length} 项</span>
              ${missing.length ? `<span class="muted">待补齐：${escaping(missing.join("；"))}</span>` : `<span class="muted">字段完整</span>`}
            </div>
            <div class="plan-list-actions">
              <button type="button" data-exec-edit="${escaping(record.executionId)}">${record.status === "locked" ? "查看" : "编辑"}</button>
              ${record.status === "locked" ? "" : `<button type="button" data-exec-lock="${escaping(record.executionId)}">锁定</button>`}
              <button type="button" data-exec-dataset="${escaping(record.executionId)}">数据集草稿</button>
            </div>
          </div>`;
        })
        .join("");
    }

    function renderExecList() {
      const node = byId("pl-exec-list");
      if (node) node.innerHTML = execListHtml();
      const button = byId("pl-exec-new");
      if (button) button.disabled = !currentPlan;
    }

    function renderExecEditor(record) {
      const node = byId("pl-exec-editor");
      if (!node) return;
      if (!record) {
        node.innerHTML = "";
        return;
      }
      const locked = record.status === "locked";
      node.innerHTML = `<div class="card inset">
        <h3>${locked ? "查看执行单（已锁定）" : "编辑执行单"}</h3>
        <p class="muted">执行单记录的是你自己的观察与条件；锁定后不可改，也不等于专家签核。</p>
        <div class="row">
          <label>开始时间<input type="datetime-local" id="pl-exec-start" value="${escaping(record.startedAt ? record.startedAt.slice(0, 16) : "")}" ${locked ? "disabled" : ""} /></label>
          <label>结束时间<input type="datetime-local" id="pl-exec-end" value="${escaping(record.endedAt ? record.endedAt.slice(0, 16) : "")}" ${locked ? "disabled" : ""} /></label>
        </div>
        <label>实验条件（一行一条：名称=值 单位）<textarea id="pl-exec-conditions" rows="4" ${locked ? "disabled" : ""} placeholder="温度=25 ℃&#10;时间=2 h">${escaping(conditionsText(record))}</textarea></label>
        <label>是否有方案偏离（无偏离也必须说明）<input id="pl-exec-deviation-note" value="${escaping(record.deviationNote || "")}" ${locked ? "disabled" : ""} placeholder="如：无偏离；或写明未做某步骤及原因" /></label>
        <label>补充说明<textarea id="pl-exec-notes" rows="2" ${locked ? "disabled" : ""}>${escaping(record.notes || "")}</textarea></label>
        <div class="row">
          ${locked ? "" : `<button type="button" class="primary" id="pl-exec-save">保存执行记录</button>`}
          <button type="button" id="pl-exec-close">收起</button>
        </div>
        <div id="pl-exec-dataset"></div>
      </div>`;
      const save = byId("pl-exec-save");
      if (save) save.addEventListener("click", () => void saveExecution());
      byId("pl-exec-close").addEventListener("click", () => {
        execCurrent = null;
        renderExecEditor(null);
      });
    }

    async function loadExecutions() {
      const box = byId("pl-exec-list");
      if (!box) return;
      if (!currentPlan) {
        execRecords = [];
        renderExecList();
        return;
      }
      try {
        const data = await api("GET", `/executions?plan_id=${encodeURIComponent(currentPlan.planId)}`);
        execRecords = Array.isArray(data.executions) ? data.executions : [];
        renderExecList();
      } catch (error) {
        fail(box, error);
      }
    }

    async function newExecution() {
      const feedback = byId("pl-exec-feedback");
      if (!currentPlan) return;
      try {
        const data = await api("POST", "/executions", { plan_id: currentPlan.planId });
        if (feedback) feedback.textContent = "已按方案最新版本生成执行单草稿，请补齐条件与时间后锁定。";
        await loadExecutions();
        execCurrent = data.execution;
        renderExecEditor(execCurrent);
      } catch (error) {
        if (feedback) fail(feedback, error);
      }
    }

    async function saveExecution() {
      const feedback = byId("pl-exec-feedback");
      if (!execCurrent) return;
      try {
        const conditions = parseConditions(byId("pl-exec-conditions").value);
        const startedAt = byId("pl-exec-start").value ? new Date(byId("pl-exec-start").value).toISOString() : null;
        const endedAt = byId("pl-exec-end").value ? new Date(byId("pl-exec-end").value).toISOString() : null;
        const data = await api("PATCH", `/executions/${encodeURIComponent(execCurrent.executionId)}`, {
          conditions,
          startedAt,
          endedAt,
          deviationNote: byId("pl-exec-deviation-note").value,
          notes: byId("pl-exec-notes").value,
        });
        const missing = data.completeness && data.completeness.missing ? data.completeness.missing : [];
        if (feedback) {
          feedback.className = missing.length ? "muted" : "ok-text";
          feedback.textContent = missing.length
            ? `已保存；锁定前还需补齐：${missing.join("；")}`
            : "已保存，字段完整，可以锁定。";
        }
        execCurrent = data.execution;
        await loadExecutions();
        renderExecEditor(execCurrent);
      } catch (error) {
        if (feedback) fail(feedback, error);
      }
    }

    async function lockExecutionById(executionId) {
      const feedback = byId("pl-exec-feedback");
      try {
        await api("POST", `/executions/${encodeURIComponent(executionId)}/lock`);
        if (feedback) {
          feedback.className = "ok-text";
          feedback.textContent = "执行单已锁定：该版本不再改动。锁定不替代 L2 专家签核。";
        }
        execCurrent = null;
        renderExecEditor(null);
        await loadExecutions();
      } catch (error) {
        if (feedback) fail(feedback, error);
      }
    }

    async function previewDataset(executionId) {
      const node = byId("pl-exec-dataset");
      try {
        const data = await api("POST", `/executions/${encodeURIComponent(executionId)}/dataset-draft`);
        if (node) {
          node.innerHTML = `<p class="muted">数据集登记预填草稿（只读；质量、偏差与脱敏仍需人工登记）：</p><pre class="out">${escaping(
            JSON.stringify(data.draft, null, 2),
          )}</pre>`;
        }
      } catch (error) {
        if (node) fail(node, error);
      }
    }


    /* ============================ 方案卡 ============================ */

    function renderGroupRows() {
      const node = byId("pl-groups");
      if (!node) return;
      node.innerHTML = groupsState.map((group, index) => `<div class="plan-row" data-group="${index}">
        <input data-field="name" value="${escaping(group.name)}" placeholder="组名" aria-label="组名" />
        <select data-field="role" aria-label="组角色">
          ${Object.entries(ROLE_TEXT).map(([value, label]) => `<option value="${value}"${group.role === value ? " selected" : ""}>${label}</option>`).join("")}
        </select>
        <input data-field="plannedN" type="number" min="2" step="1" value="${num(group.plannedN, 2)}" aria-label="计划样本量" />
        <input data-field="description" value="${escaping(group.description || "")}" placeholder="说明（可选）" aria-label="组说明" />
        <button type="button" class="ghost" data-remove-group="${index}" title="删除该组">×</button>
      </div>`).join("");
    }

    function renderMeasureRows() {
      const node = byId("pl-measurements");
      if (!node) return;
      node.innerHTML = measuresState.map((measure, index) => `<div class="plan-row" data-measure="${index}">
        <input data-field="name" value="${escaping(measure.name)}" placeholder="指标名" aria-label="指标名" />
        <input data-field="unit" value="${escaping(measure.unit || "")}" placeholder="单位" aria-label="单位" />
        <select data-field="kind" aria-label="指标类型">
          ${Object.entries(KIND_TEXT).map(([value, label]) => `<option value="${value}"${measure.kind === value ? " selected" : ""}>${label}</option>`).join("")}
        </select>
        <input data-field="timing" value="${escaping(measure.timing || "")}" placeholder="测量时点" aria-label="测量时点" />
        <button type="button" class="ghost" data-remove-measure="${index}" title="删除该指标">×</button>
      </div>`).join("");
    }

    function renderRisks(risks) {
      const node = byId("pl-risk");
      if (!node) return;
      if (!risks || risks.length === 0) {
        node.innerHTML = `<div class="empty-state"><strong>没有发现已知风险</strong><p>这只表示常见风险项未被触发，不代表方案一定可行。</p></div>`;
        return;
      }
      node.innerHTML = `<ul class="risk-list">${risks.map((risk) => `<li class="risk-${risk.severity}">
        ${badge(risk.severity === "block" ? "阻断" : "提示", risk.severity === "block" ? "bad" : "warn")}
        <div><strong>${escaping(risk.message)}</strong><p>修复建议：${escaping(risk.fix)}</p></div>
      </li>`).join("")}</ul>`;
    }

    function renderPlanCard(planVersion) {
      const node = byId("pl-card");
      if (!node) return;
      if (!planVersion) {
        node.innerHTML = `<div class="empty-state"><strong>还没有保存的方案</strong><p>填完左侧表单后点“校验并保存”，这里会生成方案卡。</p></div>`;
        return;
      }
      const plan = planVersion.plan;
      const sample = planVersion.sampleSize;
      const blocking = planVersion.risks.filter((risk) => risk.severity === "block").length;
      node.innerHTML = `<article class="plan-card">
        <header class="plan-card-head">
          <div>
            <span class="eyebrow">${planVersion.version === 0 ? "PLAN CARD / 草稿（未保存）" : `PLAN CARD / v${planVersion.version}`}</span>
            <h3>${escaping(plan.title)}</h3>
          </div>
          ${badge(planVersion.version === 0 ? "草稿·未保存" : "草案·待人工复核", "warn")}
        </header>
        <p class="plan-objective">${escaping(plan.objective)}</p>
        <dl class="plan-facts">
          <div><dt>设计</dt><dd>${escaping(DESIGN_TEXT[plan.designType] || plan.designType)}</dd></div>
          <div><dt>随机化</dt><dd>${plan.randomization ? "已声明" : "未声明"}</dd></div>
          <div><dt>盲法</dt><dd>${escaping(BLINDING_TEXT[plan.blinding] || plan.blinding)}</dd></div>
          <div><dt>主要结局</dt><dd>${escaping(plan.primaryOutcome)}</dd></div>
          <div><dt>分析</dt><dd>${escaping(METHOD_TEXT[plan.analysisMethod] || plan.analysisMethod)}（α=${num(plan.analysisAlpha).toFixed(3)}）</dd></div>
          <div><dt>样本量估算</dt><dd>${sample ? `每组 ${sample.perGroup}，合计 ${sample.total}` : "未提供参数"}</dd></div>
        </dl>
        <table class="plan-table"><thead><tr><th>组</th><th>角色</th><th>计划样本量</th></tr></thead><tbody>
          ${plan.groups.map((group) => `<tr><td>${escaping(group.name)}</td><td>${escaping(ROLE_TEXT[group.role] || group.role)}</td><td>${num(group.plannedN)}</td></tr>`).join("")}
        </tbody></table>
        <table class="plan-table"><thead><tr><th>指标</th><th>类型</th><th>单位</th><th>时点</th></tr></thead><tbody>
          ${plan.measurements.map((measure) => `<tr><td>${escaping(measure.name)}</td><td>${escaping(KIND_TEXT[measure.kind] || measure.kind)}</td><td>${escaping(measure.unit || "-")}</td><td>${escaping(measure.timing || "-")}</td></tr>`).join("")}
        </tbody></table>
        ${plan.controls.length ? `<p class="muted">控制措施：${plan.controls.map(escaping).join("；")}</p>` : ""}
        ${blocking > 0 ? `<p class="plan-warning">仍有 ${blocking} 项阻断级风险未处理，这份方案现在不能直接执行。</p>` : ""}
        <p class="disclaimer">方案编号 ${escaping(planVersion.planId)} · 保存于 ${time(planVersion.createdAt)} · 该卡片不是审批凭据</p>
      </article>`;
    }

    function renderVersions(versions, approvals) {
      const node = byId("pl-versions");
      if (!node) return;
      if (!versions || versions.length === 0) {
        node.innerHTML = `<p class="muted">暂无版本记录。</p>`;
        return;
      }
      node.innerHTML = `<ul class="version-list">${versions.map((version) => `<li>
        <span class="mono">v${version.version}</span>
        <span class="muted">${time(version.createdAt)} · ${escaping(version.createdBy)}</span>
      </li>`).join("")}</ul>
      ${(approvals || []).length ? `<p class="muted">确认记录：${approvals.map((item) => `v${item.version} 由 ${escaping(item.approvedBy)} 于 ${time(item.approvedAt)} 确认（不改变单据状态）`).join("；")}</p>` : `<p class="muted">尚无人工确认记录。</p>`}`;
    }

    function fillFields(plan) {
      byId("pl-title").value = plan.title;
      byId("pl-objective").value = plan.objective;
      byId("pl-claim").value = plan.claimId || "";
      byId("pl-design").value = plan.designType;
      byId("pl-blind").value = plan.blinding;
      byId("pl-random").checked = plan.randomization === true;
      byId("pl-outcome").value = plan.primaryOutcome;
      byId("pl-controls").value = (plan.controls || []).join("\n");
      byId("pl-effect").value = plan.sampleSizeParams ? plan.sampleSizeParams.effectSize : "";
      byId("pl-alpha").value = plan.sampleSizeParams ? plan.sampleSizeParams.alpha : plan.analysisAlpha;
      byId("pl-power").value = plan.sampleSizeParams ? plan.sampleSizeParams.power : 0.8;
      groupsState = plan.groups.map((group) => ({ ...group }));
      measuresState = plan.measurements.map((measure) => ({ ...measure }));
      renderGroupRows();
      renderMeasureRows();
    }

    function fillForm(planVersion) {
      currentPlan = planVersion.planId === "draft_unsaved" ? null : planVersion;
      const plan = planVersion.plan;
      fillFields(plan);
      renderPlanCard(planVersion);
      renderRisks(planVersion.risks);
      const sampleNode = byId("pl-sample-result");
      if (sampleNode) {
        sampleNode.innerHTML = planVersion.sampleSize
          ? `<p>每组约 <strong>${planVersion.sampleSize.perGroup}</strong> 例，合计 <strong>${planVersion.sampleSize.total}</strong> 例。</p><p class="muted">${escaping(planVersion.sampleSize.note)}</p>`
          : "";
      }
      const unsaved = planVersion.planId === "draft_unsaved";
      byId("pl-approve").disabled = unsaved;
      byId("pl-export").disabled = unsaved;
      byId("pl-plan-id").textContent = unsaved ? "未保存草稿" : planVersion.planId;
      if (!unsaved) localStorage.setItem("rq_last_plan", planVersion.planId);
    }

    function applyDraft(result) {
      fillForm(result.draft);
      const note = byId("pl-draft-note");
      const fields = result.provenance.map((item) => `<li class="draft-source-${item.source}">
        <span class="mono">${escaping(item.field)}</span>
        ${badge(item.source === "text" ? "原文命中" : "占位默认", item.source === "text" ? "ok" : "warn")}
        <span>${escaping(item.evidence)}</span>
      </li>`).join("");
      const needs = result.needs_input.length > 0
        ? `<div class="draft-needs"><strong>保存前需要你补齐：</strong><ul>${result.needs_input.map((item) => `<li>${escaping(item)}</li>`).join("")}</ul></div>`
        : `<p class="ok-text">关键字段都有原文依据；仍建议逐条核对。</p>`;
      note.innerHTML = `<div class="draft-report">
        <p class="disclaimer">${escaping(result.disclaimer)}</p>
        <ul class="draft-provenance">${fields}</ul>
        ${needs}
        <p class="muted">${escaping(result.note)}</p>
      </div>`;
    }

    async function makeDraft() {
      const node = byId("pl-draft-note");
      const text = byId("pl-draft-text").value.trim();
      node.replaceChildren();
      if (text.length < 8) {
        fail(node, new Error("请至少用一句话描述：比较什么、测什么（不少于 8 个字符）。"));
        return;
      }
      const button = byId("pl-draft-btn");
      button.disabled = true;
      button.textContent = "解析中…";
      try {
        const result = await api("POST", "/plans/draft", { text, claim_id: byId("pl-claim").value.trim() || null });
        applyDraft(result);
        toast("已生成草稿：请逐条核对字段来源");
      } catch (error) {
        fail(node, error);
      } finally {
        button.disabled = false;
        button.textContent = "生成草稿";
      }
    }

    function collectForm() {
      const controls = byId("pl-controls").value.split("\n").map((item) => item.trim()).filter(Boolean);
      const effect = byId("pl-effect").value.trim();
      const payload = {
        title: byId("pl-title").value.trim(),
        objective: byId("pl-objective").value.trim(),
        claim_id: byId("pl-claim").value.trim() || null,
        designType: byId("pl-design").value,
        groups: groupsState.map((group) => ({
          name: String(group.name || "").trim(),
          role: group.role,
          plannedN: num(group.plannedN),
          description: String(group.description || "").trim(),
        })),
        randomization: byId("pl-random").checked,
        blinding: byId("pl-blind").value,
        measurements: measuresState.map((measure) => ({
          name: String(measure.name || "").trim(),
          unit: String(measure.unit || "").trim(),
          kind: measure.kind,
          timing: String(measure.timing || "").trim(),
        })),
        primary_outcome: byId("pl-outcome").value.trim(),
        controls,
        analysis_method: "auto",
        analysis_alpha: num(byId("pl-alpha").value, 0.05),
        sample_size_params: effect
          ? { effect_size: num(effect), alpha: num(byId("pl-alpha").value, 0.05), power: num(byId("pl-power").value, 0.8) }
          : null,
      };
      return payload;
    }

    async function savePlan() {
      const node = byId("pl-feedback");
      node.replaceChildren();
      const payload = collectForm();
      if (!payload.title || !payload.objective) {
        fail(node, new Error("标题与研究目的都必须填写。"));
        return;
      }
      if (payload.groups.some((group) => !group.name)) {
        fail(node, new Error("每个组都要有组名。"));
        return;
      }
      if (payload.measurements.some((measure) => !measure.name)) {
        fail(node, new Error("每项测量指标都要有名称。"));
        return;
      }
      const button = byId("pl-validate");
      button.disabled = true;
      button.textContent = "正在校验…";
      try {
        let result;
        if (currentPlan) {
          result = await api("PATCH", `/plans/${currentPlan.planId}`, { ...payload, base_version: currentPlan.version });
        } else {
          result = await api("POST", "/plans", payload);
        }
        fillForm(result.plan);
        if (result.plan.plan.claimId) localStorage.setItem("rq_last_claim", result.plan.plan.claimId);
        await refreshVersions();
        await loadPlanList();
        toast(`方案已保存为 v${result.plan.version}`);
        // 阶段 AY（R-C1）：记住标题，下次填写时作为补全候选，减少重复输入
        rememberTitle(result.plan.title);
      } catch (error) {
        fail(node, error);
      } finally {
        button.disabled = false;
        button.textContent = "校验并保存";
      }
    }

    /* ==================== 阶段 AY（R-C1）：表单补全 ==================== */

    const TITLE_HISTORY_KEY = "rq.planTitles";

    function readTitleHistory() {
      try {
        const parsed = JSON.parse(localStorage.getItem(TITLE_HISTORY_KEY) || "[]");
        return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string").slice(0, 20) : [];
      } catch (error) {
        return [];
      }
    }

    function renderTitleHistory() {
      const list = document.getElementById("pl-title-history");
      if (!list) return;
      list.innerHTML = readTitleHistory()
        .map((title) => `<option value="${escaping(title)}"></option>`)
        .join("");
    }

    /** 只记录本机最近保存过的标题；不读取他人数据，也不预填科研内容 */
    function rememberTitle(title) {
      const text = String(title || "").trim();
      if (!text) return;
      const next = [text, ...readTitleHistory().filter((item) => item !== text)].slice(0, 20);
      try {
        localStorage.setItem(TITLE_HISTORY_KEY, JSON.stringify(next));
      } catch (error) {
        // 隐私模式下 localStorage 可能不可写：补全能力降级，不影响保存
      }
      renderTitleHistory();
    }

    async function refreshVersions() {
      if (!currentPlan) return;
      try {
        const detail = await api("GET", `/plans/${currentPlan.planId}`);
        renderVersions(detail.versions, detail.approvals);
        // 执行单始终跟随当前方案：切换方案时重新拉取，避免把 A 方案的执行单挂到 B 方案上
        execCurrent = null;
        renderExecEditor(null);
        await loadExecutions();
      } catch (error) {
        fail(byId("pl-feedback"), error);
      }
    }

    async function loadPlanById(rawId) {
      const planId = String(rawId || "").trim();
      if (!planId) {
        fail(byId("pl-feedback"), new Error("请输入方案编号。"));
        return;
      }
      const node = byId("pl-feedback");
      node.replaceChildren();
      try {
        const detail = await api("GET", `/plans/${planId}`);
        fillForm(detail.plan);
        renderVersions(detail.versions, detail.approvals);
        await loadExecutions();
        toast(`已载入 v${detail.plan.version}`);
      } catch (error) {
        fail(node, error);
      }
    }

    async function computeSample() {
      const node = byId("pl-sample-result");
      const effect = num(byId("pl-effect").value, 0);
      if (effect <= 0) {
        fail(node, new Error("请先填写大于 0 的预期效应量（如 0.5 表示中等效应）。"));
        return;
      }
      try {
        const result = await api("POST", "/plans/sample-size", {
          effect_size: effect,
          alpha: num(byId("pl-alpha").value, 0.05),
          power: num(byId("pl-power").value, 0.8),
        });
        node.innerHTML = `<p>每组约 <strong>${result.sample_size.perGroup}</strong> 例，合计 <strong>${result.sample_size.total}</strong> 例。</p>
          <p class="muted">${escaping(result.sample_size.note)}</p>
          <p class="disclaimer">${escaping(result.note)}</p>`;
      } catch (error) {
        fail(node, error);
      }
    }

    async function approvePlan() {
      const node = byId("pl-feedback");
      node.replaceChildren();
      if (!currentPlan) {
        fail(node, new Error("先保存方案，再进行确认。"));
        return;
      }
      if (!byId("pl-confirm").checked) {
        fail(node, new Error("请先勾选“我已逐条阅读该方案”，系统不接受代确认。"));
        return;
      }
      try {
        const result = await api("POST", `/plans/${currentPlan.planId}/approve`, {
          version: currentPlan.version,
          confirmed: true,
        });
        node.innerHTML = `<p class="ok-text">已记录你的确认（v${result.approval.version}）。${escaping(result.note)}</p>`;
        await refreshVersions();
      } catch (error) {
        fail(node, error);
      }
    }

    async function exportPackage() {
      const node = byId("pl-feedback");
      node.replaceChildren();
      if (!currentPlan) {
        fail(node, new Error("先保存方案，再生成方案包。"));
        return;
      }
      try {
        const created = await api("POST", "/jobs", { type: "plan_package", input: { planId: currentPlan.planId } });
        toast("方案打包任务已提交，可在任务中心查看进度");
        byId("pl-export-result").innerHTML = `<p class="muted">任务 ${escaping(created.job.jobId)} 已提交，正在等待结果…</p>`;
        const settled = await pollJob(created.job.jobId);
        if (settled.status !== "succeeded") {
          byId("pl-export-result").innerHTML = `<p class="plan-warning">打包失败：${escaping(settled.failure ? settled.failure.message : settled.status)}</p><p class="muted">${escaping(settled.failure ? settled.failure.hint : "")}</p>`;
          return;
        }
        const pkg = settled.result.package;
        byId("pl-export-result").innerHTML = `<div class="result-panel">
          <div class="result-head">${badge("方案包", "ok")}<strong>${escaping(pkg.title)}</strong></div>
          <p class="mono muted">${escaping(settled.result.checksum)}</p>
          <p>${escaping(pkg.disclosure)}</p>
          <div class="result-actions"><button type="button" class="primary" id="pl-download">下载 JSON</button></div>
        </div>`;
        byId("pl-download").addEventListener("click", () => {
          const blob = new Blob([JSON.stringify(settled.result, null, 2)], { type: "application/json" });
          const link = document.createElement("a");
          link.href = URL.createObjectURL(blob);
          link.download = `${currentPlan.planId}-v${currentPlan.version}.json`;
          link.click();
          URL.revokeObjectURL(link.href);
        });
      } catch (error) {
        fail(node, error);
      }
    }

    async function pollJob(jobId) {
      for (let attempt = 0; attempt < 60; attempt += 1) {
        const body = await api("GET", `/jobs/${jobId}`);
        if (["succeeded", "failed", "cancelled"].includes(body.job.status)) return body.job;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      throw new Error("任务长时间未结束，请到任务中心继续查看。");
    }

    async function loadPlanList() {
      const node = byId("pl-plan-list");
      if (!node) return;
      const includeArchived = byId("pl-include-archived").checked;
      try {
        const body = await api("GET", `/plans${includeArchived ? "?include_archived=1" : ""}`);
        renderPlanList(body.plans, body.scope);
      } catch (error) {
        fail(node, error);
      }
    }

    function renderPlanList(plans, scope) {
      const node = byId("pl-plan-list");
      if (!node) return;
      if (!plans || plans.length === 0) {
        node.innerHTML = `<div class="empty-state"><strong>还没有方案</strong><p>用一句话草稿或表单创建第一份方案。</p></div>`;
        return;
      }
      node.innerHTML = `<p class="muted">${scope === "all" ? "管理员视图：包含他人创建的方案" : "只显示你创建的方案；归档方案默认不列出"}</p>
      <ul class="plan-list">${plans.map((plan) => `<li>
        <div class="plan-list-main">
          <strong>${escaping(plan.title)}</strong>
          <span class="muted mono">${escaping(plan.planId)} · v${plan.version} · ${time(plan.createdAt)}</span>
          ${plan.archived ? badge("已归档", "warn") : ""}
          ${plan.blockingRisks > 0 ? badge(`${plan.blockingRisks} 项阻断`, "bad") : ""}
        </div>
        <div class="plan-list-actions">
          <button type="button" data-load-plan="${escaping(plan.planId)}">载入</button>
          ${plan.archived ? "" : `<button type="button" class="ghost" data-archive-plan="${escaping(plan.planId)}">归档</button>`}
        </div>
      </li>`).join("")}</ul>`;
    }

    async function archivePlanById(planId) {
      if (!window.confirm("归档后该方案不再出现在默认列表，但账本事件仍保留（不是物理删除）。继续？")) return;
      const node = byId("pl-feedback");
      node.replaceChildren();
      try {
        await api("POST", `/plans/${planId}/archive`, { reason: "创建人在方案页归档" });
        toast("已归档，可在“显示已归档”里查看");
        await loadPlanList();
        if (currentPlan && currentPlan.planId === planId) await refreshVersions();
      } catch (error) {
        fail(node, error);
      }
    }

    function plansView() {
      return {
        title: "方案卡",
        hint: "把实验写成可校验、可版本化的方案；保存与确认都不改变单据状态",
        render() {
          return `<section class="wb-head">
            <span class="eyebrow">EXPERIMENT PLAN / 可版本化方案</span>
            <h2>先写清对照组、主要结局与样本量，再动手做实验。</h2>
            <p class="muted">方案卡会逐项检查常见缺口（无对照、无主要结局、样本量不足、无随机/盲法）。它不会替你判断科学价值，也不会生成审批结论。</p>
          </section>
          <div id="pl-feedback"></div>
          <div class="wb-grid">
            <section class="card plan-form">
              <div class="section-heading">
                <div><span class="eyebrow">STEP 0 / 一句话</span><h2>从一句话生成草稿</h2></div>
                <span class="mono muted" id="pl-plan-id">未保存</span>
              </div>
              <div class="plan-draft">
                <label for="pl-draft-text">描述要比较什么、测什么（本地规则解析，不调用大模型）</label>
                <textarea id="pl-draft-text" rows="2" maxlength="600" placeholder="例如：比较催化剂 A 与 B 的产氢速率，每组 20 个样本，随机分组，评估者单盲"></textarea>
                <div class="wb-actions">
                  <button type="button" id="pl-draft-btn">生成草稿</button>
                  <span class="muted">草稿不会保存；标为「占位默认」的字段需要你补</span>
                </div>
                <div id="pl-draft-note"></div>
              </div>
              <label for="pl-title">方案标题</label>
              <input id="pl-title" maxlength="80" list="pl-title-history" placeholder="例如：催化剂 A/B 产氢效率对比" />
              <datalist id="pl-title-history"></datalist>
              <label for="pl-objective">研究目的（要回答什么）</label>
              <textarea id="pl-objective" rows="3" maxlength="500" placeholder="在相同温度与压力下，比较两种催化剂的产氢速率差异"></textarea>
              <div class="field-row">
                <label class="inline-field">关联主张编号<input id="pl-claim" placeholder="可留空" /></label>
                <label class="inline-field">载入已有方案<input id="pl-load-id" placeholder="plan_…" /></label>
                <button type="button" id="pl-load">载入</button>
              </div>
              <div class="field-row">
                <label class="inline-field">设计类型<select id="pl-design">
                  ${Object.entries(DESIGN_TEXT).map(([value, label]) => `<option value="${value}">${label}</option>`).join("")}
                </select></label>
                <label class="inline-field">盲法<select id="pl-blind">
                  ${Object.entries(BLINDING_TEXT).map(([value, label]) => `<option value="${value}">${label}</option>`).join("")}
                </select></label>
                <label class="inline-check"><input type="checkbox" id="pl-random" /> 已声明随机分组</label>
              </div>
              <h3 class="sub-heading">分组</h3>
              <div id="pl-groups" class="plan-rows"></div>
              <button type="button" id="pl-add-group">+ 增加一组</button>
              <h3 class="sub-heading">测量指标</h3>
              <div id="pl-measurements" class="plan-rows"></div>
              <button type="button" id="pl-add-measure">+ 增加指标</button>
              <div class="field-row">
                <label class="inline-field">主要结局<input id="pl-outcome" placeholder="必须是上面某个指标" /></label>
                <label class="inline-field">预期效应量<input id="pl-effect" type="number" step="0.1" min="0.05" placeholder="0.5" /></label>
                <label class="inline-field">α<input id="pl-alpha" type="number" step="0.01" min="0.001" max="0.2" value="0.05" /></label>
                <label class="inline-field">power<input id="pl-power" type="number" step="0.05" min="0.5" max="0.99" value="0.8" /></label>
                <button type="button" id="pl-sample">计算样本量</button>
              </div>
              <label for="pl-controls">控制措施（每行一条）</label>
              <textarea id="pl-controls" rows="3" placeholder="同批试剂&#10;同一仪器校准"></textarea>
              <div class="wb-actions">
                <button type="button" id="pl-validate" class="primary">校验并保存</button>
                <button type="button" id="pl-export">生成方案包</button>
              </div>
            </section>
            <section class="card plan-side">
              <div class="section-heading"><div><span class="eyebrow">STEP 2 / 复核</span><h2>风险与方案卡</h2></div></div>
              <div id="pl-sample-result" class="sample-result"></div>
              <div id="pl-risk"></div>
              <div id="pl-card"></div>
              <div class="approve-block">
                <label class="inline-check"><input type="checkbox" id="pl-confirm" /> 我已逐条阅读该方案，并确认内容与我的实验意图一致</label>
                <button type="button" id="pl-approve" disabled>记录我的确认</button>
                <p class="muted">确认只代表本人认可这份草案；它不改变单据状态，也不替代 L2 专家签核。</p>
              </div>
              <h3 class="sub-heading">版本历史</h3>
              <div id="pl-versions"></div>
              <div id="pl-export-result"></div>
            </section>
          </div>
          <section class="card plan-list-card">
            <div class="section-heading">
              <div><span class="eyebrow">MY PLANS</span><h2>我的方案</h2></div>
              <label class="inline-check"><input type="checkbox" id="pl-include-archived" /> 显示已归档</label>
            </div>
            <div id="pl-plan-list"></div>
          </section>
          <section class="card plan-list-card">
            <div class="section-heading">
              <div>
                <span class="eyebrow">EXECUTION / 执行记录</span>
                <h2>执行单</h2>
                <p class="muted">方案只是"打算怎么做"；执行单记录"这一次实际做了什么"：条件、时间、偏离。锁定后只能追加。</p>
              </div>
              <div class="row"><button type="button" id="pl-exec-new" disabled>从当前方案生成执行单</button></div>
            </div>
            <div id="pl-exec-list"><p class="muted">先选择或保存一个方案，再生成执行单。</p></div>
            <div id="pl-exec-editor"></div>
            <p id="pl-exec-feedback" class="muted">尚未生成执行单。</p>
          </section>`;
        },
        mount() {
          groupsState = [
            { name: "对照组", role: "control", plannedN: 20, description: "" },
            { name: "处理组", role: "treatment", plannedN: 20, description: "" },
          ];
          measuresState = [{ name: "主要指标", unit: "", kind: "continuous", timing: "" }];
          renderGroupRows();
          renderMeasureRows();
          renderPlanCard(null);
          renderRisks(null);
          renderExecList();
          renderTitleHistory();

          byId("pl-exec-new").addEventListener("click", () => void newExecution());
          byId("pl-exec-list").addEventListener("click", (event) => {
            const edit = event.target.closest("[data-exec-edit]");
            if (edit) {
              execCurrent = execRecords.find((record) => record.executionId === edit.dataset.execEdit) || null;
              renderExecEditor(execCurrent);
              return;
            }
            const lock = event.target.closest("[data-exec-lock]");
            if (lock) {
              void lockExecutionById(lock.dataset.execLock);
              return;
            }
            const draft = event.target.closest("[data-exec-dataset]");
            if (draft) {
              const record = execRecords.find((item) => item.executionId === draft.dataset.execDataset) || null;
              execCurrent = record;
              renderExecEditor(record);
              void previewDataset(draft.dataset.execDataset);
            }
          });

          byId("pl-groups").addEventListener("input", (event) => {
            const row = event.target.closest("[data-group]");
            if (!row) return;
            const index = Number(row.dataset.group);
            const field = event.target.dataset.field;
            if (!field || !groupsState[index]) return;
            groupsState[index][field] = field === "plannedN" ? num(event.target.value) : event.target.value;
          });
          byId("pl-groups").addEventListener("click", (event) => {
            const button = event.target.closest("[data-remove-group]");
            if (!button) return;
            if (groupsState.length <= 2) {
              toast("至少保留两个组（含一个对照组）");
              return;
            }
            groupsState.splice(Number(button.dataset.removeGroup), 1);
            renderGroupRows();
          });
          byId("pl-add-group").addEventListener("click", () => {
            if (groupsState.length >= 8) {
              toast("两组比较方案最多 8 个组");
              return;
            }
            groupsState.push({ name: `处理组${groupsState.length}`, role: "treatment", plannedN: 20, description: "" });
            renderGroupRows();
          });
          byId("pl-measurements").addEventListener("input", (event) => {
            const row = event.target.closest("[data-measure]");
            if (!row) return;
            const index = Number(row.dataset.measure);
            const field = event.target.dataset.field;
            if (!field || !measuresState[index]) return;
            measuresState[index][field] = event.target.value;
          });
          byId("pl-measurements").addEventListener("click", (event) => {
            const button = event.target.closest("[data-remove-measure]");
            if (!button) return;
            if (measuresState.length <= 1) {
              toast("至少保留一项测量指标");
              return;
            }
            measuresState.splice(Number(button.dataset.removeMeasure), 1);
            renderMeasureRows();
          });
          byId("pl-add-measure").addEventListener("click", () => {
            if (measuresState.length >= 12) {
              toast("测量指标最多 12 项");
              return;
            }
            measuresState.push({ name: "", unit: "", kind: "continuous", timing: "" });
            renderMeasureRows();
          });
          byId("pl-sample").addEventListener("click", () => void computeSample());
          byId("pl-draft-btn").addEventListener("click", () => void makeDraft());
          byId("pl-validate").addEventListener("click", () => void savePlan());
          byId("pl-approve").addEventListener("click", () => void approvePlan());
          byId("pl-export").addEventListener("click", () => void exportPackage());
          byId("pl-load").addEventListener("click", () => void loadPlanById(byId("pl-load-id").value));
          const lastPlan = localStorage.getItem("rq_last_plan");
          if (lastPlan) {
            byId("pl-load-id").value = lastPlan;
            void loadPlanById(lastPlan);
          }
          void refreshVersions();
          byId("pl-include-archived").addEventListener("change", () => void loadPlanList());
          byId("pl-plan-list").addEventListener("click", (event) => {
            const load = event.target.closest("[data-load-plan]");
            if (load) {
              void loadPlanById(load.dataset.loadPlan);
              return;
            }
            const archive = event.target.closest("[data-archive-plan]");
            if (archive) void archivePlanById(archive.dataset.archivePlan);
          });
          void loadPlanList();
        },
      };
    }

    /* ============================ 任务中心 ============================ */

    let jobTimer = null;
    let jobsState = [];

    function stopJobTimer() {
      if (jobTimer) {
        clearInterval(jobTimer);
        jobTimer = null;
      }
    }

    function startJobTimer() {
      if (jobTimer) return;
      jobTimer = setInterval(() => {
        if (!byId("jb-list")) {
          stopJobTimer();
          return;
        }
        void loadJobs(true);
      }, 1500);
    }

    function renderJobs() {
      const node = byId("jb-list");
      if (!node) return;
      const filter = byId("jb-filter").value;
      const visible = jobsState.filter((job) => {
        if (filter === "active") return job.status === "queued" || job.status === "running";
        if (filter === "failed") return job.status === "failed";
        if (filter === "interrupted") return job.status === "interrupted";
        if (filter === "settled") return ["succeeded", "cancelled"].includes(job.status);
        return true;
      });
      if (visible.length === 0) {
        node.innerHTML = `<div class="empty-state"><strong>没有符合条件的任务</strong><p>任务只做真实聚合与打包；提交后这里会显示逐步进度。</p></div>`;
        return;
      }
      node.innerHTML = visible.map((job) => {
        const active = job.status === "queued" || job.status === "running";
        const retryable = ["failed", "cancelled", "interrupted"].includes(job.status);
        const percent = Math.round(num(job.progress) * 100);
        return `<article class="job-card" data-job="${escaping(job.jobId)}">
          <header>
            <div><span class="eyebrow mono">${escaping(job.type)}</span><h3>${escaping(jobLabel(job.type))}</h3></div>
            ${badge(STATUS_TEXT[job.status] || job.status, STATUS_KIND[job.status] || "")}
          </header>
          <div class="job-progress" role="progressbar" aria-valuenow="${percent}" aria-valuemin="0" aria-valuemax="100">
            <span style="width:${percent}%"></span>
          </div>
          <p class="muted">${percent}% · 提交于 ${time(job.createdAt)}${job.settledAt ? ` · 结束于 ${time(job.settledAt)}` : ""}${job.restored ? " · 来自账本历史" : ""}</p>
          <ul class="job-steps">${job.steps.map((step) => `<li class="step-${step.status}"><span class="dot"></span>${escaping(step.label)}</li>`).join("")}</ul>
          ${job.status === "interrupted" ? `<p class="job-interrupted">进程在任务结算前结束：中断前的步骤进度没有留痕，因此这里不显示猜测值。重试会按原输入创建新任务，不会续跑。</p>` : ""}
          ${job.failure ? `<div class="job-failure"><strong>失败原因：${escaping(job.failure.message)}</strong><p>建议：${escaping(job.failure.hint)}</p></div>` : ""}
          ${job.result ? `<details class="job-result"><summary>查看结果</summary><pre>${escaping(JSON.stringify(job.result, null, 2).slice(0, 4000))}</pre></details>` : ""}
          <footer>
            <span class="mono muted">${escaping(job.jobId)}</span>
            <span class="job-actions">
              ${retryable ? `<button type="button" data-retry="${escaping(job.jobId)}">按原输入重试</button>` : ""}
              ${active ? `<button type="button" data-cancel="${escaping(job.jobId)}">取消任务</button>` : ""}
            </span>
          </footer>
        </article>`;
      }).join("");
    }

    function jobLabel(type) {
      if (type === "claims_overview") return "主张证据汇总";
      if (type === "plan_package") return "方案包打包";
      return type;
    }

    async function loadJobs(silent) {
      try {
        const body = await api("GET", "/jobs");
        jobsState = body.jobs;
        renderJobs();
        const active = jobsState.some((job) => job.status === "queued" || job.status === "running");
        if (active) startJobTimer();
        else stopJobTimer();
      } catch (error) {
        if (!silent) fail(byId("jb-feedback"), error);
      }
    }

    async function startOverviewJob() {
      const node = byId("jb-feedback");
      node.replaceChildren();
      const claimId = byId("jb-claim").value.trim();
      if (!claimId) {
        fail(node, new Error("请填写要汇总的主张编号（1 条即可）；系统不会自动扫描全部主张。"));
        return;
      }
      try {
        await api("POST", "/jobs", { type: "claims_overview", input: { claimIds: [claimId] } });
        toast("汇总任务已提交");
        await loadJobs(false);
      } catch (error) {
        fail(node, error);
      }
    }

    async function cancelJob(jobId) {
      const node = byId("jb-feedback");
      node.replaceChildren();
      try {
        await api("POST", `/jobs/${jobId}/cancel`);
        toast("已请求取消；正在执行的步骤会在安全点停止");
        await loadJobs(false);
      } catch (error) {
        fail(node, error);
      }
    }

    async function retryJob(jobId) {
      const node = byId("jb-feedback");
      node.replaceChildren();
      try {
        const result = await api("POST", `/jobs/${jobId}/retry`);
        toast(`已按原输入创建新任务：${result.job.jobId.slice(0, 16)}…`);
        await loadJobs(false);
      } catch (error) {
        fail(node, error);
      }
    }

    function jobsView() {
      return {
        title: "任务中心",
        hint: "统一查看后台任务的真实进度、失败原因与取消",
        render() {
          return `<section class="wb-head">
            <span class="eyebrow">JOB CENTER / 后台任务</span>
            <h2>长任务不必盯着转圈：进度按真实步骤走。</h2>
            <p class="muted">任务状态写入账本：重启后仍能看到历史与结果。中断的任务不会自动续跑，只能按原输入重试；这里不提供“假装还在跑”的进度条。</p>
          </section>
          <div id="jb-feedback"></div>
          <section class="card">
            <div class="section-heading">
              <div><span class="eyebrow">SUBMIT</span><h2>提交一个真实任务</h2></div>
              <div class="wb-actions inline">
                <input id="jb-claim" placeholder="主张编号（必填，已带入最近主张）" />
                <button type="button" id="jb-start-overview" class="primary">汇总主张证据</button>
                <button type="button" id="jb-refresh">刷新</button>
              </div>
            </div>
            <div class="field-row">
              <label class="inline-field">筛选<select id="jb-filter">
                <option value="all">全部</option>
                <option value="active">进行中</option>
                <option value="failed">失败</option>
                <option value="interrupted">中断</option>
                <option value="settled">已结束</option>
              </select></label>
            </div>
            <div id="jb-list" class="job-list"></div>
          </section>`;
        },
        mount() {
          byId("jb-claim").value = localStorage.getItem("rq_last_claim") || "";
          byId("jb-start-overview").addEventListener("click", () => void startOverviewJob());
          byId("jb-refresh").addEventListener("click", () => void loadJobs(false));
          byId("jb-filter").addEventListener("change", () => renderJobs());
          byId("jb-list").addEventListener("click", (event) => {
            const cancel = event.target.closest("[data-cancel]");
            if (cancel) {
              void cancelJob(cancel.dataset.cancel);
              return;
            }
            const retry = event.target.closest("[data-retry]");
            if (retry) void retryJob(retry.dataset.retry);
          });
          void loadJobs(false);
        },
      };
    }

    return {
      "/plans": plansView(),
      "/jobs": jobsView(),
    };
  };
})();
