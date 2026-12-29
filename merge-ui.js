(() => {
  "use strict";

  /**
   * 阶段 AW 前端：可复用的「多选 → 二次确认 → 合并」交互组件。
   *
   * 存在意义：合并功能的交互规范只实现一次（入口位置、勾选机制、二次确认弹窗、
   * 成功/失败反馈的触发时机与展示形式），各科研场景只提供两个适配函数：
   *   - setItems(items)：把该场景的条目映射成 {key, label, detail, composition}；
   *   - renderResult(result)：把合并结果渲染成该场景自己的卡片。
   * 任何场景都不得另行改写勾选、确认与反馈逻辑，否则"合并"在不同模块里会变成不同操作。
   */
  window.createMergeController = function createMergeController(helpers) {
    const { api, escapeHtml, badge, fail } = helpers;
    const RULE_WEIGHTED = "weighted";
    const MIN_SOURCES = 2;
    const MAX_SOURCES = 8;

    function mergeController(options) {
      const {
        mountId,
        endpoint,
        noun = "条目",
        maxElements = 6,
        excludeToxic = true,
        emptyHint = "先完成一次检索，再从结果里勾选要合并的条目。",
        renderResult = null,
      } = options;

      const byId = (id) => document.getElementById(id);
      const state = { items: [], selected: new Set(), weights: new Map(), rule: "equal", busy: false };

      function itemAtIndex(index) {
        return state.items[index] ?? null;
      }

      function selectedEntries() {
        return [...state.selected]
          .map((index) => ({ index, item: itemAtIndex(index) }))
          .filter((entry) => entry.item)
          .sort((a, b) => a.index - b.index);
      }

      function ruleValue() {
        return state.rule === RULE_WEIGHTED ? RULE_WEIGHTED : "equal";
      }

      function weightAt(index) {
        const value = Number(state.weights.get(index));
        return Number.isFinite(value) && value > 0 ? value : 1;
      }

      function detailHtml(item) {
        return item.detail ? `<span class="muted">${escapeHtml(item.detail)}</span>` : "";
      }

      function sourcesHtml() {
        if (!state.items.length) return `<p class="muted">${escapeHtml(emptyHint)}</p>`;
        const weighted = ruleValue() === RULE_WEIGHTED;
        return state.items
          .map((item, index) => {
            const checked = state.selected.has(index);
            const weightInput = weighted
              ? `<label class="merge-weight">权重<input type="number" min="0.01" step="0.1" value="${weightAt(index)}" data-merge-weight="${index}" /></label>`
              : "";
            return `<label class="merge-source${checked ? " is-selected" : ""}">
              <input type="checkbox" name="${mountId}-source" value="${index}" data-merge-source="${index}" ${checked ? "checked" : ""} />
              <span class="merge-source-label">${escapeHtml(item.label)}</span>
              ${detailHtml(item)}
              ${weightInput}
            </label>`;
          })
          .join("");
      }

      function countText() {
        const count = state.selected.size;
        if (count === 0) return `已选 0 项：请勾选 ${MIN_SOURCES}–${MAX_SOURCES} 项后合并。`;
        if (count < MIN_SOURCES) return `已选 ${count} 项：至少需要 ${MIN_SOURCES} 项才能合并。`;
        return `已选 ${count} 项（允许 ${MIN_SOURCES}–${MAX_SOURCES} 项）。`;
      }

      function syncSubmitState() {
        const button = byId(`${mountId}-open`);
        if (!button) return;
        const count = state.selected.size;
        button.disabled = state.busy || count < MIN_SOURCES || count > MAX_SOURCES;
        button.textContent = count >= MIN_SOURCES && count <= MAX_SOURCES ? `合并选中项（${count}）` : "合并选中项";
        const countNode = byId(`${mountId}-count`);
        if (countNode) countNode.textContent = countText();
      }

      function refreshSources() {
        const box = byId(`${mountId}-sources`);
        if (box) box.innerHTML = sourcesHtml();
        syncSubmitState();
      }

      function summaryHtml() {
        const entries = selectedEntries();
        const weighted = ruleValue() === RULE_WEIGHTED;
        const ruleText = weighted
          ? `weighted：按来源权重加权平均（权重 ${entries.map((entry) => weightAt(entry.index)).join(" / ")}，服务端会归一化）`
          : "equal：所有来源等权平均";
        return `<p class="lead">即将把 ${entries.length} 项${escapeHtml(noun)}合并为 1 项。此操作会重新计算代理指标，但不会写入账本，也不构成实验结论。</p>
          <ul class="merge-list">${entries
            .map(
              (entry) =>
                `<li><strong>${escapeHtml(entry.item.label)}</strong>${entry.item.detail ? ` <span class="muted">${escapeHtml(entry.item.detail)}</span>` : ""}</li>`,
            )
            .join("")}</ul>
          <p class="muted">合并规则：${escapeHtml(ruleText)}</p>
          <p class="muted">合并后仍需重新通过 4 条剪枝规则（毒性元素、电荷失衡、尺寸失配、电负性跨度）；一旦命中，本次合并会被拒绝并给出具体规则。</p>`;
      }

      function openConfirm() {
        const dialog = byId(`${mountId}-dialog`);
        const body = byId(`${mountId}-dialog-body`);
        const count = state.selected.size;
        if (!dialog || !body) return;
        if (count < MIN_SOURCES || count > MAX_SOURCES) {
          const feedback = byId(`${mountId}-feedback`);
          if (feedback) {
            feedback.className = "muted";
            feedback.textContent = `请先勾选 ${MIN_SOURCES}–${MAX_SOURCES} 项：当前 ${count} 项。`;
          }
          return;
        }
        body.innerHTML = `<h2>确认合并这 ${count} 项${escapeHtml(noun)}？</h2>${summaryHtml()}
          <div class="row"><button type="button" data-merge-cancel>取消</button><button type="button" class="primary" data-merge-confirm>确认合并</button></div>`;
        body.querySelector("[data-merge-cancel]").addEventListener("click", () => dialog.close());
        body.querySelector("[data-merge-confirm]").addEventListener("click", () => {
          dialog.close();
          void submit();
        });
        if (typeof dialog.showModal === "function") dialog.showModal();
        else dialog.setAttribute("open", "open");
      }

      function buildPayload() {
        const weighted = ruleValue() === RULE_WEIGHTED;
        return {
          sources: selectedEntries().map((entry) => {
            const source = { composition: entry.item.composition, label: entry.item.label };
            if (weighted) source.weight = weightAt(entry.index);
            return source;
          }),
          rule: ruleValue(),
          max_elements: maxElements,
          exclude_toxic: excludeToxic,
          confirm: true,
        };
      }

      async function submit() {
        const feedback = byId(`${mountId}-feedback`);
        const resultBox = byId(`${mountId}-result`);
        if (state.busy) return;
        state.busy = true;
        syncSubmitState();
        if (feedback) {
          feedback.className = "muted";
          feedback.textContent = "正在合并并重算代理指标…";
        }
        if (resultBox) resultBox.innerHTML = "";
        try {
          const result = await api("POST", endpoint, buildPayload());
          if (feedback) {
            feedback.className = "ok-text";
            feedback.innerHTML = `${badge("合并成功", "ok")} 已合并 ${result.sources.length} 项：元素并集 ${escapeHtml(
              (result.union_elements || []).join(" "),
            )}；合并后综合代理分 ${escapeHtml(String(result.merged.score))}（代理指标，非实测值）。`;
          }
          if (resultBox && typeof renderResult === "function") resultBox.innerHTML = renderResult(result);
        } catch (error) {
          if (resultBox) resultBox.innerHTML = "";
          if (feedback) {
            feedback.className = "muted";
            feedback.textContent = "本次合并未执行。";
          }
          if (feedback) fail(feedback, error);
        } finally {
          state.busy = false;
          syncSubmitState();
        }
      }

      function renderShell() {
        const host = byId(mountId);
        if (!host) return;
        host.innerHTML = `<section class="card merge-panel">
          <div class="section-heading">
            <div><h2>合并选中${escapeHtml(noun)}</h2><p class="muted">勾选 ${MIN_SOURCES}–${MAX_SOURCES} 项 → 点「合并选中项」→ 在弹窗里核对来源与规则 → 确认后才发送请求。</p></div>
            <div class="row">
              <label>合并规则<select id="${mountId}-rule"><option value="equal">equal（等权平均）</option><option value="weighted">weighted（按来源权重）</option></select></label>
              <button type="button" id="${mountId}-open" disabled>合并选中项</button>
            </div>
          </div>
          <div class="merge-sources" id="${mountId}-sources"><p class="muted">${escapeHtml(emptyHint)}</p></div>
          <p class="muted" id="${mountId}-count">已选 0 项：请勾选 ${MIN_SOURCES}–${MAX_SOURCES} 项后合并。</p>
          <p class="muted">合并只把选中成分融合成 1 个新成分，再用同一套代理公式重算；它不证明“混合后性能更好”，也不写入账本。</p>
          <p class="muted" id="${mountId}-feedback">尚未执行合并。</p>
          <div id="${mountId}-result"></div>
          <dialog class="merge-dialog" id="${mountId}-dialog"><div id="${mountId}-dialog-body"></div></dialog>
        </section>`;

        byId(`${mountId}-rule`).addEventListener("change", (event) => {
          state.rule = event.target.value === RULE_WEIGHTED ? RULE_WEIGHTED : "equal";
          refreshSources();
        });
        byId(`${mountId}-open`).addEventListener("click", () => openConfirm());
        byId(`${mountId}-sources`).addEventListener("change", (event) => {
          const checkbox = event.target.closest("[data-merge-source]");
          if (checkbox) {
            const index = Number(checkbox.getAttribute("data-merge-source"));
            if (checkbox.checked) state.selected.add(index);
            else state.selected.delete(index);
            refreshSources();
            return;
          }
          const weight = event.target.closest("[data-merge-weight]");
          if (weight) {
            state.weights.set(Number(weight.getAttribute("data-merge-weight")), Number(weight.value));
          }
        });
      }

      return {
        mount() {
          renderShell();
        },
        /** 供各场景适配层调用：替换可选条目并清空上次选择（避免跨检索误合并） */
        setItems(items) {
          state.items = Array.isArray(items) ? items : [];
          state.selected = new Set();
          state.weights = new Map();
          const resultBox = byId(`${mountId}-result`);
          if (resultBox) resultBox.innerHTML = "";
          const feedback = byId(`${mountId}-feedback`);
          if (feedback) {
            feedback.className = "muted";
            feedback.textContent = state.items.length ? "尚未执行合并。" : emptyHint;
          }
          refreshSources();
        },
        /** 只读的快照，供测试与调试核对当前选择，不参与任何计算 */
        snapshot() {
          return { rule: ruleValue(), selected: [...state.selected].sort((a, b) => a - b), items: state.items.length };
        },
      };
    }

    return mergeController;
  };
})();
