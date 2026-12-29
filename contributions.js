(() => {
  "use strict";

  /** 阶段 X：本人贡献登记。身份、时间与确认状态均由服务端按账本和签名主体生成。 */
  window.createContributionViews = function createContributionViews(helpers) {
    const { api, escapeHtml, badge, fail, toast } = helpers;
    const byId = (id) => document.getElementById(id);
    const TYPES = [
      ["hypothesis_origination", "提出假设与原始问题"],
      ["l2_verification_approval", "L2 验证判断与签核"],
      ["l3_protocol_design_decision", "L3 实验方案设计决策"],
      ["negative_knowledge_substantive_response", "对阴性知识的实质性回应"],
      ["technical_feature_confirmation", "必要技术特征确认"],
    ];
    const TYPE_LABELS = Object.fromEntries(TYPES);
    const SOURCE_LABELS = {
      hypothesis_submitted: "提交假设",
      l2_signoff: "L2 签核",
      l3_queued: "L3 实验决策",
      content_review: "人工评分",
      mapping_confirmed: "技术特征确认",
      negative_knowledge_ref: "阴性知识回应",
    };

    function claimId() {
      return byId("contribution-form").elements.claim_id.value.trim();
    }

    function timeLabel(value) {
      if (!value) return "-";
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString("zh-CN");
    }

    function renderSources(sources) {
      const select = byId("contribution-source");
      select.innerHTML = sources.length
        ? sources
            .map(
              (source) =>
                `<option value="${escapeHtml(source.event_hash)}">${escapeHtml(SOURCE_LABELS[source.event_type] || source.event_type)} · ${escapeHtml(source.label)} · ${escapeHtml(source.event_hash.slice(0, 20))}…</option>`,
            )
            .join("")
        : `<option value="" disabled selected>该主张暂无可锚定的人类来源事件</option>`;
      byId("contribution-submit").disabled = sources.length === 0;
    }

    function renderContributions(data) {
      const rows = data.contributions || [];
      byId("contribution-count").textContent = `有效 ${data.active_total} / 历史 ${data.total}`;
      byId("contribution-list").innerHTML = rows.length
        ? `<ul class="bundle-list">${rows
            .map(
              (item) => `<li class="bundle-row">
                <div>
                  <div class="row">
                    ${badge(item.status === "active" ? "有效锚点" : "已撤销", item.status === "active" ? "ok" : "bad")}
                    <strong>${escapeHtml(TYPE_LABELS[item.contribution_type] || item.contribution_type)}</strong>
                  </div>
                  <p>${escapeHtml(item.summary)}</p>
                  <p class="muted">贡献者 <span class="mono">${escapeHtml(item.contributor_id)}</span> · 来源 ${escapeHtml(item.event_type)} · 发生 ${escapeHtml(timeLabel(item.occurred_at))}</p>
                  <p class="muted mono">登记 ${escapeHtml(item.contribution_id)}<br>来源哈希 ${escapeHtml(item.event_ref)}</p>
                  <p class="muted">利益冲突：${item.conflict_of_interest === "declared" ? "已声明" : item.conflict_of_interest === "none" ? "无" : "历史记录未声明"}${item.conflict_note ? ` · ${escapeHtml(item.conflict_note)}` : ""}</p>
                  ${item.status === "revoked" ? `<p class="error">撤销人 ${escapeHtml(item.revoked_by || "-")} · ${escapeHtml(timeLabel(item.revoked_at))}<br>${escapeHtml(item.revoke_reason || "")}</p>` : ""}
                </div>
                <div>${item.status === "active" ? `<button type="button" data-revoke="${escapeHtml(item.contribution_id)}">撤销登记</button>` : ""}</div>
              </li>`,
            )
            .join("")}</ul>`
        : `<div class="empty">该主张尚无贡献登记；请先选择来源事件并由本人确认。</div>`;
    }

    async function loadAll() {
      const id = claimId();
      if (!id) {
        byId("contribution-form").elements.claim_id.focus();
        return;
      }
      byId("contribution-load").disabled = true;
      try {
        const [sources, contributions] = await Promise.all([
          api("GET", `/contributions/sources/${encodeURIComponent(id)}`),
          api("GET", `/contributions?claim_id=${encodeURIComponent(id)}`),
        ]);
        renderSources(sources.sources || []);
        renderContributions(contributions);
      } catch (error) {
        fail(byId("contribution-feedback"), error);
      } finally {
        byId("contribution-load").disabled = false;
      }
    }

    function conflictNoteVisibility() {
      const declared = byId("contribution-conflict").value === "declared";
      byId("contribution-conflict-note").hidden = !declared;
      byId("contribution-conflict-note").querySelector("textarea").required = declared;
    }

    return {
      "/contributions": {
        title: "人类贡献登记",
        hint: "只登记当前登录主体本人的实质性贡献；来源必须来自同一主张的既有账本事件",
        render() {
          return `<section class="studio-summary">
            <div><h2>贡献登记</h2><p>禁止代填、禁止把 Agent 运行当作人类贡献。登记与撤销只追加账本事件，不改写 Receipt。</p></div>
            <div class="studio-actions"><a href="#/d">成果导出</a><a href="#/studio/export">导出实体包</a></div>
          </section>
          <section class="card">
            <h2>登记本人贡献</h2>
            <form id="contribution-form">
              <div class="grid two">
                <label>主张编号<input name="claim_id" required placeholder="hypothesis_id"></label>
                <label>贡献类型<select name="contribution_type">${TYPES.map(([value, label]) => `<option value="${value}">${label}</option>`).join("")}</select></label>
              </div>
              <div class="row">
                <button type="button" id="contribution-load">读取来源与登记</button>
                <span class="muted">来源列表会排除 Agent 运行、既有贡献与导出结果</span>
              </div>
              <label>来源账本事件<select name="event_ref" id="contribution-source" required><option value="" disabled selected>请先读取来源事件</option></select></label>
              <label>本人实质性贡献说明<textarea name="summary" rows="4" minlength="5" maxlength="1000" required placeholder="写清本人提出、判断、设计或确认了什么，以及为何构成实质贡献"></textarea></label>
              <label>利益冲突<select name="conflict_of_interest" id="contribution-conflict"><option value="none">无利益冲突</option><option value="declared">存在，已声明</option></select></label>
              <label id="contribution-conflict-note" hidden>利益冲突具体说明<textarea name="conflict_note" rows="2" minlength="5" maxlength="500" placeholder="说明关系或利益及其与当前贡献的关联"></textarea></label>
              <label class="row"><input type="checkbox" name="human_confirmed" required> <span>本人确认：上述贡献由当前登录主体本人完成，说明真实，未代他人登记，也未将 AI 输出自述为人类贡献。</span></label>
              <div class="row"><button type="submit" class="primary" id="contribution-submit" disabled>登记本人贡献</button></div>
              <div id="contribution-feedback"></div>
            </form>
          </section>
          <section class="card">
            <div class="row"><h2>贡献记录</h2><span id="contribution-count" class="muted">尚未读取</span></div>
            <div id="contribution-list"><div class="empty">输入主张编号并读取来源与登记。</div></div>
          </section>`;
        },
        mount() {
          const form = byId("contribution-form");
          byId("contribution-load").addEventListener("click", () => void loadAll());
          form.elements.claim_id.addEventListener("change", () => {
            byId("contribution-submit").disabled = true;
            byId("contribution-source").innerHTML = `<option value="" disabled selected>请重新读取来源事件</option>`;
          });
          byId("contribution-conflict").addEventListener("change", conflictNoteVisibility);
          form.addEventListener("submit", async (event) => {
            event.preventDefault();
            if (!form.reportValidity()) return;
            const data = new FormData(form);
            const submit = byId("contribution-submit");
            submit.disabled = true;
            try {
              const res = await api("POST", "/contributions", {
                claim_id: data.get("claim_id"),
                contribution_type: data.get("contribution_type"),
                event_ref: data.get("event_ref"),
                summary: data.get("summary"),
                human_confirmed: data.get("human_confirmed") === "on",
                conflict_of_interest: data.get("conflict_of_interest"),
                conflict_note: data.get("conflict_note") || "",
              });
              await loadAll();
              byId("contribution-feedback").innerHTML = `<p>${badge("贡献已登记", "ok")} <span class="mono">${escapeHtml(res.contribution.contribution_id)}</span></p><p class="muted">现在可以前往成果导出或生成导出实体包。</p>`;
              toast("人类贡献锚点已登记");
            } catch (error) {
              fail(byId("contribution-feedback"), error);
              submit.disabled = false;
            }
          });
          byId("contribution-list").addEventListener("click", async (event) => {
            const button = event.target.closest("button[data-revoke]");
            if (!button) return;
            const reason = window.prompt("请填写撤销原因（至少 5 个字符）。原记录会保留，但不再满足导出门禁。", "");
            if (reason === null) return;
            button.disabled = true;
            try {
              await api("POST", `/contributions/${encodeURIComponent(button.dataset.revoke)}/revoke`, { reason });
              toast("贡献登记已撤销，历史记录仍保留");
              await loadAll();
            } catch (error) {
              fail(byId("contribution-feedback"), error);
              button.disabled = false;
            }
          });
        },
      },
    };
  };
})();
