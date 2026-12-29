(() => {
  "use strict";

  /**
   * 阶段 AG 前端：协作批注。
   * 讨论层：批注与决议都不写账本；页面只负责发起、列出与给出具名决议。
   * 决议是"讨论处理意见"，不改变任何验证状态，因此界面上不出现"通过/签核"字样。
   */
  window.createCommentViews = function createCommentViews(helpers) {
    const { api, escapeHtml, badge, fail, toast } = helpers;
    const byId = (id) => document.getElementById(id);
    const LAST_CLAIM_KEY = "rq_last_claim";

    const DECISION_LABELS = {
      agree: "认同，无需改动",
      needs_change: "需要补充或修改",
      no_action: "讨论到此为止",
    };

    function shortHash(value) {
      const text = String(value || "");
      return text.length > 20 ? `${text.slice(0, 18)}…` : text || "-";
    }

    function decisionHtml(comment) {
      if (comment.decision) {
        return `<p>${badge(DECISION_LABELS[comment.decision.decision] || comment.decision.decision, "ok")}
          <span class="muted">决议人 ${escapeHtml(comment.decision.decidedBy)} · ${escapeHtml(comment.decision.decidedAt)}</span></p>
          <p class="muted">理由：${escapeHtml(comment.decision.rationale)}</p>`;
      }
      return `<form class="row" data-decision="${escapeHtml(comment.commentId)}">
          <label>决议<select data-role="decision">
            <option value="agree">认同，无需改动</option>
            <option value="needs_change">需要补充或修改</option>
            <option value="no_action">讨论到此为止</option>
          </select></label>
          <label>理由<input data-role="rationale" placeholder="至少 5 个字，写清依据" /></label>
          <button type="submit">记录具名决议</button>
        </form>`;
    }

    function commentCard(comment) {
      const target =
        comment.target.type === "event"
          ? `证据节点 ${shortHash(comment.target.ref)}`
          : "主张级";
      const mentions = (comment.mentions || []).length
        ? `<p class="muted">提及：${comment.mentions.map((name) => `@${escapeHtml(name)}`).join("、")}（只记录，不做通知）</p>`
        : "";
      return `<section class="card" data-comment="${escapeHtml(comment.commentId)}">
        <h3>${escapeHtml(comment.authorId)} <span class="muted">· ${escapeHtml(comment.createdAt)}</span></h3>
        <p class="muted">${escapeHtml(target)}</p>
        <p>${escapeHtml(comment.body)}</p>
        ${mentions}
        <div data-decision-box>${decisionHtml(comment)}</div>
      </section>`;
    }

    async function load(claimId) {
      const list = byId("cm-list");
      if (!claimId) {
        list.innerHTML = `<p class="muted">请先填写主张编号。</p>`;
        return;
      }
      list.innerHTML = `<p class="muted">正在读取批注…</p>`;
      try {
        const data = await api("GET", `/comments?claim_id=${encodeURIComponent(claimId)}`);
        const comments = data.comments || [];
        if (comments.length === 0) {
          list.innerHTML = `<p class="muted">这条主张还没有批注。批注是讨论，不是证据。</p>`;
          return;
        }
        list.innerHTML = `<p class="muted">共 ${escapeHtml(String(data.total))} 条，其中 ${escapeHtml(
          String(data.decided),
        )} 条已有具名决议</p>${comments.map(commentCard).join("")}`;
        list.querySelectorAll("form[data-decision]").forEach((form) => {
          form.addEventListener("submit", (event) => {
            event.preventDefault();
            void decide(form);
          });
        });
      } catch (error) {
        list.innerHTML = "";
        fail(list, error);
      }
    }

    async function decide(form) {
      const commentId = form.dataset.decision;
      const decision = form.querySelector('[data-role="decision"]').value;
      const rationale = form.querySelector('[data-role="rationale"]').value.trim();
      try {
        await api("POST", `/comments/${encodeURIComponent(commentId)}/decision`, { decision, rationale });
        toast("决议已记录（具名，不改变验证状态）");
        const claimId = byId("cm-claim").value.trim();
        await load(claimId || localStorage.getItem(LAST_CLAIM_KEY) || "");
      } catch (error) {
        fail(byId("cm-list"), error);
      }
    }

    return {
      "/comments": {
        title: "协作批注",
        hint: "在主张或具体证据节点上讨论：批注不进入证据链，决议由具名主体记录",
        render() {
          return `<section class="card">
            <form id="cm-form">
              <div class="row">
                <label>主张编号<input id="cm-claim" placeholder="例如 claim_xxx" autocomplete="off" /></label>
                <label>批注对象<select id="cm-target-type">
                  <option value="claim">主张级</option>
                  <option value="event">证据节点（事件哈希）</option>
                </select></label>
                <label>事件哈希<input id="cm-target-ref" placeholder="主张级可留空" autocomplete="off" /></label>
              </div>
              <label>批注内容<textarea id="cm-body" rows="3" placeholder="写清疑问、依据或建议；可用 @某人 提及"></textarea></label>
              <div class="row">
                <button type="submit" class="primary">发出批注</button>
                <button type="button" id="cm-refresh">刷新列表</button>
                <span class="muted">讨论层：不写账本、不改变 Receipt</span>
              </div>
            </form>
          </section>
          <section class="card" id="cm-summary">
            <h2>批注与决议</h2>
            <p class="muted">同一主张下的批注按时间排序；每条批注最多一条具名决议，不覆盖历史。</p>
          </section>
          <section id="cm-list"><p class="muted">选择一条主张后刷新列表。</p></section>`;
        },
        mount() {
          const claimInput = byId("cm-claim");
          const remembered = localStorage.getItem(LAST_CLAIM_KEY);
          if (remembered && !claimInput.value) claimInput.value = remembered;
          byId("cm-target-type").addEventListener("change", (event) => {
            byId("cm-target-ref").disabled = event.target.value === "claim";
          });
          byId("cm-form").addEventListener("submit", async (event) => {
            event.preventDefault();
            const claimId = claimInput.value.trim();
            if (!claimId) {
              fail(byId("cm-list"), new Error("请先填写主张编号"));
              return;
            }
            const payload = {
              claim_id: claimId,
              target_type: byId("cm-target-type").value,
              target_ref: byId("cm-target-ref").value.trim(),
              body: byId("cm-body").value.trim(),
            };
            try {
              await api("POST", "/comments", payload);
              byId("cm-body").value = "";
              toast("批注已记录在讨论层");
              localStorage.setItem(LAST_CLAIM_KEY, claimId);
              await load(claimId);
            } catch (error) {
              fail(byId("cm-list"), error);
            }
          });
          byId("cm-refresh").addEventListener("click", () => void load(claimInput.value.trim()));
        },
      },
    };
  };
})();
