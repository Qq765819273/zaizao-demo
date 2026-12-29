(() => {
  "use strict";

  /**
   * 阶段 AK 前端：文献检索。
   * 只展示开放源（Crossref / OpenAlex / arXiv）返回的元数据：
   * 每个源的成败单独显示，失败必须写明原因，不合并成"暂无结果"。
   */
  window.createLiteratureViews = function createLiteratureViews(helpers) {
    const { api, escapeHtml, badge, fail } = helpers;
    const byId = (id) => document.getElementById(id);

    let lastResult = null;

    function statusHtml(result) {
      const chips = (result.sources || [])
        .map((source) =>
          source.ok
            ? badge(`${source.label} ${source.count} 条`, "ok")
            : badge(`${source.label} 失败`, "bad") +
              `<span class="muted"> ${escapeHtml(source.error || "未知原因")}</span>`,
        )
        .join(" ");
      return `<p class="muted">逐源状态：${chips} ${result.cached ? badge("缓存命中（60 秒内）", "info") : ""}</p>
        <p class="muted">按跨源相关度排序（RRF），共 ${escapeHtml(String(result.records.length))} 条（合并重复 ${escapeHtml(
          String(result.deduped),
        )} 条）· 检索词「${escapeHtml(result.query)}」· 首次检索于 ${escapeHtml(result.generated_at)}</p>`;
    }

    function recordHtml(record) {
      const authors = (record.authors || []).slice(0, 6).join("、");
      const more = (record.authors || []).length > 6 ? " 等" : "";
      const meta = [
        record.year ? String(record.year) : null,
        record.venue,
        record.type,
        record.doi ? `DOI ${record.doi}` : null,
      ]
        .filter(Boolean)
        .map((item) => escapeHtml(String(item)))
        .join(" · ");
      const merged = (record.merged_from || []).length > 1 ? badge(`合并 ${record.merged_from.join(" / ")}`, "info") : "";
      const relevance = record.relevance
        ? `<p class="muted">相关度 ${escapeHtml(String(record.relevance.score))} · 命中查询词 ${escapeHtml(
            String(record.relevance.matched_terms),
          )} 个 · 各源排名 ${escapeHtml(
            Object.entries(record.relevance.ranks || {})
              .map(([source, rank]) => `${source}#${rank}`)
              .join(" / "),
          )}</p>`
        : "";
      const link = record.url
        ? `<a href="${escapeHtml(record.url)}" target="_blank" rel="noreferrer">原文链接</a>`
        : "<span class=\"muted\">无链接</span>";
      return `<article class="card">
        <h3>${escapeHtml(record.title)} ${merged}</h3>
        <p class="muted">${authors ? escapeHtml(authors + more) : "作者信息缺失"} · ${meta || "元数据不完整"}</p>
        ${relevance}
        ${record.abstract ? `<p>${escapeHtml(record.abstract)}</p>` : "<p class=\"muted\">该源未提供摘要（不补写）</p>"}
        <p class="muted">来源 ${escapeHtml(record.source)} · ${link}${
          record.license ? ` · 许可 ${escapeHtml(record.license)}` : ""
        }</p>
      </article>`;
    }

    function listHtml(result) {
      if (!result.records.length) {
        const allFailed = (result.sources || []).every((source) => !source.ok);
        return allFailed
          ? `<p class="muted">所有数据源都请求失败：这不是"没有结果"，请检查网络或稍后重试。</p>`
          : `<p class="muted">已连通的源没有返回条目：可换更宽的关键词，或降低精确度。</p>`;
      }
      return result.records.map(recordHtml).join("");
    }

    async function run(event) {
      if (event) event.preventDefault();
      const box = byId("li-status");
      const list = byId("li-list");
      const text = byId("li-q").value.trim();
      box.innerHTML = `<p class="muted">正在检索开放源…</p>`;
      list.innerHTML = "";
      try {
        const limit = byId("li-limit").value;
        const data = await api("GET", `/search/literature?q=${encodeURIComponent(text)}&limit=${limit}`);
        lastResult = data;
        box.innerHTML = statusHtml(data);
        list.innerHTML = listHtml(data);
      } catch (error) {
        box.innerHTML = "";
        fail(box, error);
      }
    }

    async function runCite(event) {
      if (event) event.preventDefault();
      const bib = byId("li-bib");
      const note = byId("li-bib-note");
      if (!lastResult || !lastResult.records.length) {
        bib.textContent = "";
        note.innerHTML = `<p class="muted">先检索出结果，再生成参考文献。</p>`;
        return;
      }
      bib.textContent = "正在格式化…";
      note.innerHTML = "";
      try {
        const style = byId("li-style").value;
        const items = lastResult.records.map((record) => ({
          title: record.title,
          authors: record.authors,
          year: record.year,
          venue: record.venue,
          doi: record.doi,
          url: record.url,
          type: record.type,
        }));
        const data = await api("POST", "/citations/format", { style, items });
        bib.textContent = data.bibliography;
        const incomplete = data.entries.filter((entry) => !entry.complete);
        const detail = incomplete
          .slice(0, 5)
          .map((entry) => `第 ${entry.index} 条缺：${entry.missing_fields.join("、")}`)
          .join("；");
        note.innerHTML = `<p class="muted">格式 ${escapeHtml(data.style.label)} · 共 ${escapeHtml(
          String(data.entries.length),
        )} 条 · 元数据不全 ${escapeHtml(String(incomplete.length))} 条（缺项留空，不补齐）${
          detail ? `：${escapeHtml(detail)}${incomplete.length > 5 ? " 等" : ""}` : ""
        }</p>`;
      } catch (error) {
        bib.textContent = "";
        fail(note, error);
      }
    }

    /* ==================== 阶段 AY：文献库（导入 / 去重 / 标签 / 关联 / 导出） ==================== */

    let libraryItems = [];

    function libraryHtml() {
      if (!libraryItems.length) {
        return `<p class="muted">文献库还是空的：可以把检索结果整理成 RIS/BibTeX 粘贴进来，或直接粘贴 DOI 列表。</p>`;
      }
      return libraryItems
        .map(
          (item) => `<div class="lit-item">
            <div class="lit-item-main">
              <strong>${escapeHtml(item.title)}</strong>
              <span class="muted">${escapeHtml((item.authors || []).join("、") || "作者未填")}${item.year ? ` · ${item.year}` : ""}${
                item.venue ? ` · ${escapeHtml(item.venue)}` : ""
              }</span>
              <span class="muted mono">${escapeHtml(item.doi || "无 DOI（按标题+年份去重，可能误判）")}</span>
              <span class="chip-row">${(item.tags || []).map((tag) => badge(tag, "info")).join(" ")}</span>
              ${item.planIds && item.planIds.length ? `<span class="muted">已关联方案：${escapeHtml(item.planIds.join("、"))}</span>` : ""}
            </div>
            <div class="row lit-item-actions">
              <button type="button" data-lit-cite="${escapeHtml(item.itemId)}">复制引用</button>
              <button type="button" data-lit-link="${escapeHtml(item.itemId)}">关联到方案</button>
              <button type="button" data-lit-copy="${escapeHtml(item.citationKey || item.itemId)}">复制引用键</button>
            </div>
          </div>`,
        )
        .join("");
    }

    async function loadLibrary() {
      const box = byId("lit-library");
      if (!box) return;
      try {
        const data = await api("GET", "/library");
        libraryItems = Array.isArray(data.items) ? data.items : [];
        box.innerHTML = libraryHtml();
        const count = byId("lit-count");
        if (count) count.textContent = `已入库 ${libraryItems.length} 条（只存元数据）`;
      } catch (error) {
        fail(box, error);
      }
    }

    async function importLibrary(event) {
      if (event) event.preventDefault();
      const feedback = byId("lit-feedback");
      const content = byId("lit-content").value;
      const format = byId("lit-format").value;
      const tags = byId("lit-tags").value.split(/[,，\s]+/).filter(Boolean);
      if (!content.trim()) {
        if (feedback) {
          feedback.className = "muted";
          feedback.textContent = "请先粘贴内容：RIS 记录、BibTeX 条目，或一行一个 DOI。";
        }
        return;
      }
      try {
        const data = await api("POST", "/library/import", { format, content, tags });
        if (feedback) {
          feedback.className = data.duplicate_count ? "muted" : "ok-text";
          feedback.textContent = `导入 ${data.imported_count} 条，判重 ${data.duplicate_count} 条${
            data.weak_duplicates ? `（其中 ${data.weak_duplicates} 条为无 DOI 的弱匹配，请人工确认）` : ""
          }。${data.note}`;
        }
        byId("lit-content").value = "";
        await loadLibrary();
      } catch (error) {
        if (feedback) fail(feedback, error);
      }
    }

    async function exportLibraryText(format) {
      const out = byId("lit-export-out");
      try {
        const data = await api("GET", `/library/export?format=${format}`);
        if (out) {
          out.textContent = data.content || "（没有可导出的条目）";
        }
      } catch (error) {
        if (out) fail(out, error);
      }
    }

    async function citeLibraryItem(itemId) {
      const out = byId("lit-export-out");
      try {
        const data = await api("POST", `/library/${encodeURIComponent(itemId)}/cite`, { style: byId("li-style").value });
        const missing = (data.entries || []).flatMap((entry) => entry.missing_fields || []);
        if (out) {
          out.textContent = `${data.bibliography || "（格式化为空）"}\n\n引用键：${data.citation_key}${
            missing.length ? `\n缺失字段：${[...new Set(missing)].join("、")}（未补全，请核对原文献）` : ""
          }`;
        }
      } catch (error) {
        if (out) fail(out, error);
      }
    }

    async function linkLibraryItem(itemId) {
      const feedback = byId("lit-feedback");
      const planId = (byId("lit-plan-id").value || "").trim();
      if (!planId) {
        if (feedback) {
          feedback.className = "muted";
          feedback.textContent = "请先在「关联到方案」里填入方案编号（在方案卡保存后可见）。";
        }
        return;
      }
      try {
        const data = await api("POST", `/library/${encodeURIComponent(itemId)}/link`, { plan_id: planId });
        if (feedback) {
          feedback.className = data.linked ? "ok-text" : "muted";
          feedback.textContent = data.note;
        }
        await loadLibrary();
      } catch (error) {
        if (feedback) fail(feedback, error);
      }
    }

    async function copyText(text) {
      const feedback = byId("lit-feedback");
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
        else throw new Error("当前浏览器不允许写剪贴板");
        if (feedback) {
          feedback.className = "ok-text";
          feedback.textContent = `已复制：${text}`;
        }
      } catch (error) {
        if (feedback) {
          feedback.className = "muted";
          feedback.textContent = `复制失败，请手动选择文本：${text}`;
        }
      }
    }

    return {
      "/literature": {
        title: "文献检索",
        hint: "跨 Crossref / OpenAlex / arXiv 检索元数据并去重；结果不写账本，来源与失败逐条如实显示，可按三种格式生成参考文献",
        render() {
          return `<section class="card">
            <form id="li-form" class="row">
              <label>关键词<input id="li-q" placeholder="例如：solid-state electrolyte interface" autocomplete="off" /></label>
              <label>条数
                <select id="li-limit">
                  <option value="10" selected>10</option>
                  <option value="20">20</option>
                  <option value="50">50</option>
                </select>
              </label>
              <button type="submit" class="primary">检索</button>
              <span class="muted">只检索公开元数据，不下载全文；同一 DOI 的多源记录会合并</span>
            </form>
          </section>
          <section class="card" id="li-status">
            <h2>检索状态</h2>
            <p class="muted">输入至少 2 个字符后检索。某个源失败不影响其他源，但会在下方写明失败原因。</p>
          </section>
          <section id="li-list"></section>
          <section class="card" id="lit-library-card">
            <div class="section-heading">
              <div>
                <h2>文献库</h2>
                <p class="muted">导入后持久保存（刷新与重启都不丢），按 DOI 去重、可打标签、可关联到方案，并能导出 RIS / BibTeX 交给 Zotero / EndNote。</p>
              </div>
              <span id="lit-count" class="muted">正在读取…</span>
            </div>
            <form id="lit-import-form">
              <div class="row">
                <label>格式
                  <select id="lit-format">
                    <option value="ris" selected>RIS</option>
                    <option value="bibtex">BibTeX</option>
                    <option value="doi">DOI 列表</option>
                  </select>
                </label>
                <label>标签（逗号分隔，可选）<input id="lit-tags" placeholder="例如：核心, 方法" /></label>
                <button type="submit" class="primary">导入到文献库</button>
              </div>
              <label>粘贴内容<textarea id="lit-content" rows="5" placeholder="粘贴 RIS 记录、BibTeX 条目，或一行一个 DOI"></textarea></label>
            </form>
            <p id="lit-feedback" class="muted">尚未导入。文献库只存元数据，不存全文。</p>
            <div id="lit-library"><p class="muted">正在读取文献库…</p></div>
            <div class="row">
              <label>关联到方案<input id="lit-plan-id" placeholder="plan_…（方案保存后自动带入）" /></label>
              <button type="button" id="lit-export-ris">导出 RIS</button>
              <button type="button" id="lit-export-bib">导出 BibTeX</button>
            </div>
            <pre class="out" id="lit-export-out"></pre>
          </section>
          <section class="card" id="li-cite">
            <h2>生成参考文献</h2>
            <p class="muted">把本次检索结果按所选格式输出为纯文本；卷、期、页码等缺失字段留空并逐条标注，不猜测、不补全。</p>
            <form id="li-cite-form" class="row">
              <label>格式
                <select id="li-style">
                  <option value="gbt7714" selected>GB/T 7714-2015（顺序编码）</option>
                  <option value="apa">APA 7th（作者-年份）</option>
                  <option value="vancouver">Vancouver（ICMJE）</option>
                </select>
              </label>
              <button type="submit" class="primary">生成</button>
              <span class="muted">只读：不写账本，也不改变检索结果</span>
            </form>
            <pre class="out" id="li-bib"></pre>
            <div id="li-bib-note"></div>
          </section>
          <section class="card">
            <h2>边界声明</h2>
            <ul>
              <li>结果为数据源当前公开返回的元数据，不代表已核验全文，也不构成研究结论。</li>
              <li>摘要缺失或被截断时留空显示，不做补写。</li>
              <li>检索不写账本；若要把检索结果作为证据，请另行登记数据资产并保留来源链接。</li>
              <li>商业数据库需自行配置授权与 API 配额，本页不绕过任何许可限制。</li>
            </ul>
          </section>`;
        },
        mount() {
          byId("li-form").addEventListener("submit", (event) => {
            void run(event);
          });
          byId("li-cite-form").addEventListener("submit", (event) => {
            void runCite(event);
          });
          byId("lit-import-form").addEventListener("submit", (event) => void importLibrary(event));
          byId("lit-export-ris").addEventListener("click", () => void exportLibraryText("ris"));
          byId("lit-export-bib").addEventListener("click", () => void exportLibraryText("bibtex"));
          byId("lit-library").addEventListener("click", (event) => {
            const cite = event.target.closest("[data-lit-cite]");
            if (cite) return void citeLibraryItem(cite.dataset.litCite);
            const link = event.target.closest("[data-lit-link]");
            if (link) return void linkLibraryItem(link.dataset.litLink);
            const copy = event.target.closest("[data-lit-copy]");
            if (copy) return void copyText(copy.dataset.litCopy);
          });
          void loadLibrary();
          if (lastResult) {
            byId("li-status").innerHTML = statusHtml(lastResult);
            byId("li-list").innerHTML = listHtml(lastResult);
          }
        },
      },
    };
  };
})();
