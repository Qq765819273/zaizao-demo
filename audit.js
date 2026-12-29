(() => {
  "use strict";

  /**
   * 阶段 AE 前端：单主张审计导出。
   * 交互约定与 data.js 一致：错误显示「标题 + 纠正建议 + 机器码」，不隐藏服务端拒绝原因。
   * 页面只做只读派生展示：不写入账本，也不提供任何"一键发布"入口。
   */
  window.createAuditViews = function createAuditViews(helpers) {
    const { api, escapeHtml, badge, fail, toast } = helpers;
    const byId = (id) => document.getElementById(id);
    const LAST_CLAIM_KEY = "rq_last_claim";

    let currentBundle = null;
    let currentMarkdown = "";
    let currentDigest = "";

    function downloadText(name, text, type) {
      const blob = new Blob([text], { type });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      URL.revokeObjectURL(url);
    }

    function shortHash(value) {
      const text = String(value || "");
      return text.length > 24 ? `${text.slice(0, 22)}…` : text || "-";
    }

    function summaryHtml(bundle, digest, markdownDigest) {
      const integrity = bundle.integrity || {};
      const counts = bundle.counts || {};
      const chainPill = integrity.chain_verified
        ? badge("哈希链通过", "ok")
        : badge(`哈希链断裂 @seq ${integrity.broken_at_seq ?? "?"}`, "bad");
      const consistent =
        !markdownDigest || markdownDigest === digest
          ? badge("人读 / 机读一致", "ok")
          : badge("两次读取之间账本已变化，请重新导出", "warn");
      return `<div class="grid two">
        <div>
          <h2>${escapeHtml(bundle.claim_id)} ${chainPill}</h2>
          <p class="lead">单据状态 ${escapeHtml(bundle.receipt)} · 事件 ${escapeHtml(String(integrity.event_count))} 条（seq ${escapeHtml(
            String(integrity.first_seq ?? "-"),
          )}–${escapeHtml(String(integrity.last_seq ?? "-"))}）</p>
          <p class="muted">统计 ${escapeHtml(String(counts.analyses ?? 0))} · 校准 ${escapeHtml(String(counts.calibrations ?? 0))} · 人类贡献现存 ${escapeHtml(
            String(counts.contributions_active ?? 0),
          )} · L2 通过 ${escapeHtml(String(counts.signoffs_passed ?? 0))}</p>
        </div>
        <div>
          <p>${consistent}</p>
          <p class="muted mono">bundle_digest ${escapeHtml(shortHash(digest))}</p>
          <p class="muted mono">head_event_hash ${escapeHtml(shortHash(integrity.head_event_hash))}</p>
          <div class="row">
            <button type="button" id="au-download-md">下载人读报告（Markdown）</button>
            <button type="button" id="au-download-json">下载机读包（JSON）</button>
          </div>
        </div>
      </div>
      <p class="muted">导出是只读派生：不写账本、不改变单据状态、不替代 L2 人工签核。摘要只覆盖事件哈希链，载荷明文仅随 JSON 包提供。</p>`;
    }

    async function load(claimId) {
      const box = byId("au-summary");
      const preview = byId("au-preview");
      if (!claimId) {
        preview.innerHTML = `<p class="muted">请先填写主张编号。</p>`;
        return;
      }
      box.innerHTML = `<p class="muted">正在读取账本…</p>`;
      try {
        const json = await api("GET", `/audit/export/${encodeURIComponent(claimId)}?format=json`);
        const markdown = await api("GET", `/audit/export/${encodeURIComponent(claimId)}?format=md`);
        currentBundle = json.bundle;
        currentDigest = json.digest;
        currentMarkdown = markdown.markdown || "";
        box.innerHTML = summaryHtml(currentBundle, json.digest, markdown.digest);
        preview.innerHTML = `<pre class="out">${escapeHtml(currentMarkdown)}</pre>`;
        byId("au-download-md").addEventListener("click", () =>
          downloadText(`${currentBundle.claim_id}.md`, currentMarkdown, "text/markdown;charset=utf-8"),
        );
        byId("au-download-json").addEventListener("click", () =>
          downloadText(
            `${currentBundle.claim_id}.json`,
            JSON.stringify({ digest: currentDigest, bundle: currentBundle }, null, 2),
            "application/json",
          ),
        );
        if (json.digest !== markdown.digest) {
          toast("两次读取之间账本发生了变化，摘要不一致，请重新导出", true);
        }
      } catch (error) {
        currentBundle = null;
        currentMarkdown = "";
        fail(box, error);
        preview.innerHTML = "";
      }
    }

    return {
      "/audit": {
        title: "审计导出",
        hint: "把一条主张的完整账本事件导出为人读报告与机读包，并给出可交叉核对的一致性摘要",
        render() {
          return `<section class="card">
            <form id="au-form" class="row">
              <label>主张编号<input id="au-claim" placeholder="例如 claim_xxx" autocomplete="off" /></label>
              <button type="submit" class="primary">生成导出</button>
              <span class="muted">只读派生：导出不写账本，也不会改变单据状态</span>
            </form>
          </section>
          <section class="card" id="au-summary">
            <h2>导出摘要</h2>
            <p class="muted">填写主张编号后读取：事件总数、哈希链校验、单据状态与人读 / 机读一致性摘要。</p>
          </section>
          <section class="card" id="au-preview">
            <h2>人读报告预览</h2>
            <p class="muted">报告按 seq 完整列出事件清单，不截断事件数量，只截断单条摘要字数。</p>
          </section>`;
        },
        mount() {
          const input = byId("au-claim");
          const remembered = localStorage.getItem(LAST_CLAIM_KEY);
          if (remembered && !input.value) input.value = remembered;
          byId("au-form").addEventListener("submit", (event) => {
            event.preventDefault();
            void load(input.value.trim());
          });
        },
      },
    };
  };
})();
