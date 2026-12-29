(() => {
  "use strict";

  /**
   * 阶段 W 前端：科研数据资产与导出实体包。
   * 交互约定与 research.js 一致：错误一律显示「标题 + 纠正建议 + 机器码」，不隐藏服务端拒绝原因。
   */
  window.createDataViews = function createDataViews(helpers) {
    const { api, escapeHtml, badge, fail, toast } = helpers;
    const byId = (id) => document.getElementById(id);

    const BIAS_KINDS = [
      ["sampling_bias", "抽样偏差"],
      ["measurement_bias", "测量偏差"],
      ["label_bias", "标注偏差"],
      ["temporal_bias", "时间偏差"],
      ["selection_bias", "选择偏差"],
      ["survivorship_bias", "幸存者偏差"],
      ["class_imbalance", "类别不平衡"],
      ["none_declared", "未发现已知偏差"],
    ];
    const BIAS_SEVERITIES = [
      ["low", "低"],
      ["medium", "中"],
      ["high", "高"],
    ];
    const DEID_STATUSES = [
      ["not_declared", "未声明"],
      ["in_progress", "进行中"],
      ["applied", "已完成"],
    ];
    const DEID_ACTIONS = [
      ["mask", "掩码"],
      ["hash", "哈希"],
      ["remove", "删除"],
      ["generalize", "泛化"],
      ["pseudonymize", "假名化"],
    ];
    const TRANSFORMS = [
      ["raw_capture", "原始采集"],
      ["cleaning", "清洗"],
      ["normalization", "归一化"],
      ["augmentation", "增强"],
      ["subsample", "抽样"],
      ["derivation", "派生"],
    ];
    const DEID_TONE = { applied: "ok", in_progress: "warn", not_declared: "bad" };

    function options(pairs, selected) {
      return pairs
        .map(([value, label]) => `<option value="${value}"${value === selected ? " selected" : ""}>${label}</option>`)
        .join("");
    }

    function statusPill(status) {
      const tone = DEID_TONE[status] ?? "";
      const label = (DEID_STATUSES.find(([value]) => value === status) ?? [status, status])[1];
      return badge(label, tone);
    }

    function timeLabel(value) {
      if (!value) return "-";
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString("zh-CN");
    }

    function shortHash(value) {
      const text = String(value || "");
      return text.length > 20 ? `${text.slice(0, 18)}…` : text;
    }

    function splitList(value) {
      return String(value || "")
        .split(/[,，\s]+/)
        .map((item) => item.trim())
        .filter(Boolean);
    }

    function readFields(form) {
      const fields = {};
      form.querySelectorAll("input[name], select[name], textarea[name]").forEach((node) => {
        fields[node.name] = node.value;
      });
      return fields;
    }

    function versionFieldsHtml(defaults = {}) {
      return `<div class="grid two">
        <label>字段（逗号分隔；数值列写成「名称(单位)」，如 产氢速率(mL/min)）<input name="columns" required value="${escapeHtml(defaults.columns ?? "")}" placeholder="sample_id, 产氢速率(mL/min)" /></label>
        <label>数值列（逗号分隔，须在上方带单位；没有数值列请留空）<input name="numeric_columns" value="${escapeHtml(defaults.numericColumns ?? "")}" placeholder="产氢速率" /></label>
        <label>行数<input name="row_count" type="number" min="0" step="1" value="${defaults.rowCount ?? 0}" required /></label>
        <label>样本量<input name="sample_size" type="number" min="1" step="1" value="${defaults.sampleSize ?? 1}" required /></label>
        <label>完整度（0–1）<input name="completeness" type="number" min="0" max="1" step="0.01" value="${defaults.completeness ?? 1}" required /></label>
        <label>异常值比例（0–1，可空）<input name="outlier_rate" type="number" min="0" max="1" step="0.01" /></label>
        <label>版本说明<textarea name="change_note" required placeholder="写明采集批次、时间窗口与已知限制"></textarea></label>
        <label>偏差类型<select name="bias_kind">${options(BIAS_KINDS)}</select></label>
        <label>偏差严重度<select name="bias_severity">${options(BIAS_SEVERITIES, "medium")}</select></label>
        <label>偏差说明<input name="bias_note" required placeholder="必须写明理由；无已知偏差请选 none_declared 并说明" /></label>
        <label>脱敏状态<select name="deid_status">${options(DEID_STATUSES)}</select></label>
        <label>脱敏方法<input name="deid_method" placeholder="字段掩码 + 假名化" /></label>
        <label>具名复核人<input name="deid_verified_by" placeholder="具名人类复核人" /></label>
        <label>脱敏字段<input name="rule_field" placeholder="operator" /></label>
        <label>脱敏动作<select name="rule_action">${options(DEID_ACTIONS)}</select></label>
      </div>`;
    }

    function versionBody(fields) {
      return {
        columns: splitList(fields.columns),
        numeric_columns: splitList(fields.numeric_columns),
        row_count: Number(fields.row_count),
        change_note: fields.change_note,
        quality: {
          sample_size: Number(fields.sample_size),
          completeness: Number(fields.completeness),
          missing_fields: [],
          outlier_rate: fields.outlier_rate === "" ? null : Number(fields.outlier_rate),
        },
        bias: [{ kind: fields.bias_kind, severity: fields.bias_severity, note: fields.bias_note }],
        deidentification: {
          status: fields.deid_status,
          method: fields.deid_method,
          rules: fields.rule_field
            ? [{ field: fields.rule_field, action: fields.rule_action, note: "" }]
            : [],
          verified_by: fields.deid_verified_by || null,
        },
      };
    }

    /* ---------------- 数据资产 ---------------- */

    let datasets = [];
    let selectedDataset = "";

    function paintDatasetList() {
      const list = byId("dataset-list");
      if (!list) return;
      if (datasets.length === 0) {
        list.innerHTML = `<li class="empty">还没有登记数据集。左侧表单登记后会立即出现在这里。</li>`;
        return;
      }
      list.innerHTML = datasets
        .map((item) => {
          const latest = item.latest || {};
          return `<li class="dataset-row${item.datasetId === selectedDataset ? " active" : ""}">
            <div>
              <strong>${escapeHtml(item.name)}</strong>
              <p class="muted">${escapeHtml(item.domain)} · v${item.currentVersion} · ${item.versions} 个版本 · ${escapeHtml(item.origin)}</p>
              <div class="tool-meta">
                ${statusPill(latest.deidentification ? latest.deidentification.status : "not_declared")}
                <span class="pill">${escapeHtml(String(latest.rowCount ?? 0))} 行</span>
                <span class="pill">完整度 ${Math.round(Number(latest.completeness ?? 0) * 100)}%</span>
              </div>
            </div>
            <button type="button" class="linklike" data-dataset-id="${escapeHtml(item.datasetId)}">查看版本与血缘</button>
          </li>`;
        })
        .join("");
    }

    async function loadDatasets() {
      const query = byId("dataset-search") ? byId("dataset-search").value.trim() : "";
      try {
        const res = await api("GET", `/data/datasets${query ? `?q=${encodeURIComponent(query)}` : ""}`);
        datasets = res.datasets || [];
        paintDatasetList();
      } catch (error) {
        fail(byId("dataset-list"), error);
      }
    }

    function versionTable(versions) {
      return `<table>
        <thead><tr><th>版本</th><th>转换</th><th>行数</th><th>样本量</th><th>完整度</th><th>脱敏</th><th>描述符哈希</th><th>变更说明</th></tr></thead>
        <tbody>${versions
          .map(
            (version) => `<tr>
              <td>v${version.version}</td>
              <td>${escapeHtml((TRANSFORMS.find(([value]) => value === version.transform) || [version.transform, version.transform])[1])}</td>
              <td>${escapeHtml(String(version.rowCount))}</td>
              <td>${escapeHtml(String(version.quality.sampleSize))}</td>
              <td>${Math.round(Number(version.quality.completeness) * 100)}%</td>
              <td>${statusPill(version.deidentification.status)}</td>
              <td class="mono" title="${escapeHtml(version.descriptorHash)}">${escapeHtml(shortHash(version.descriptorHash))}</td>
              <td>${escapeHtml(version.changeNote)}</td>
            </tr>`,
          )
          .join("")}</tbody>
      </table>`;
    }

    function biasList(version) {
      return `<ul class="bias-list">${version.bias
        .map(
          (bias) => `<li><strong>${escapeHtml((BIAS_KINDS.find(([value]) => value === bias.kind) || [bias.kind, bias.kind])[1])}</strong>
            <span class="pill ${bias.severity === "high" ? "bad" : bias.severity === "medium" ? "warn" : "ok"}">${escapeHtml(bias.severity)}</span>
            <span class="muted">${escapeHtml(bias.note)}</span></li>`,
        )
        .join("")}</ul>`;
    }

    function deidPanel(version) {
      const deid = version.deidentification;
      const rules = deid.rules.length
        ? deid.rules
            .map((rule) => `<li class="mono">${escapeHtml(rule.field)} → ${escapeHtml((DEID_ACTIONS.find(([value]) => value === rule.action) || [rule.action, rule.action])[1])}${rule.note ? ` · ${escapeHtml(rule.note)}` : ""}</li>`)
            .join("")
        : `<li class="muted">未登记字段级规则</li>`;
      return `<div class="card inset">
        <h3>脱敏状态 ${statusPill(deid.status)}</h3>
        <p class="muted">方法：${escapeHtml(deid.method || "未声明")} · 具名复核：${escapeHtml(deid.verifiedBy || "缺失（不可导出）")}</p>
        <ul class="deid-rules">${rules}</ul>
      </div>`;
    }

    function dataDictionaryPanel(version) {
      const dict = version.dataDictionary || [];
      if (version.legacy || dict.length === 0) {
        return `<div class="card inset"><h3>数据字典 <span class="pill warn">legacy · 单位缺失</span></h3>
          <p class="muted">迁移期历史数据：未登记字段级单位。导出时会附「单位缺失」声明，不会被当作合法；建议追加新版本补齐单位。</p></div>`;
      }
      const rows = dict
        .map((column) => {
          const unit = column.numeric ? (column.unit ? `数值 · ${column.unit}` : "数值 · 缺单位") : "文本/其他";
          return `<li class="mono">${escapeHtml(column.name)}（${escapeHtml(unit)}）</li>`;
        })
        .join("");
      return `<div class="card inset"><h3>数据字典</h3><ul class="deid-rules">${rows}</ul></div>`;
    }

    async function openDataset(datasetId) {
      selectedDataset = datasetId;
      paintDatasetList();
      const box = byId("dataset-detail");
      if (!box) return;
      try {
        const [{ dataset }, lineage] = await Promise.all([
          api("GET", `/data/datasets/${encodeURIComponent(datasetId)}`),
          api("GET", `/data/datasets/${encodeURIComponent(datasetId)}/lineage`),
        ]);
        const versions = dataset.versions || [];
        const latest = versions[versions.length - 1];
        box.innerHTML = `<h2>${escapeHtml(dataset.name)}</h2>
          <p class="lead">${escapeHtml(dataset.description || "未填写说明")}</p>
          <div class="tool-meta">
            <span class="pill">${escapeHtml(dataset.domain)}</span>
            <span class="pill">来源：${escapeHtml(dataset.origin)}</span>
            <span class="pill">登记：${escapeHtml(dataset.createdBy)}</span>
            <span class="pill">${escapeHtml(timeLabel(dataset.createdAt))}</span>
            ${dataset.tags.map((tag) => `<span class="pill">${escapeHtml(tag)}</span>`).join("")}
          </div>
          ${versionTable(versions)}
          <div class="grid two">
            <div><h3>偏差声明</h3>${biasList(latest)}</div>
            ${deidPanel(latest)}
          </div>
          ${dataDictionaryPanel(latest)}
          <h3>血缘链</h3>
          <ol class="lineage-chain">${lineage.chain
            .map(
              (node) => `<li><strong>v${node.version}</strong>
                <span class="muted">${escapeHtml((TRANSFORMS.find(([value]) => value === node.transform) || [node.transform, node.transform])[1])}${node.parentVersion ? ` ← v${node.parentVersion}` : "（起点）"}</span>
                <span class="muted">${escapeHtml(node.changeNote)}</span></li>`,
            )
            .join("")}</ol>
          <h3>追加版本</h3>
          <form id="version-form">
            <div class="row">
              <label>版本转换<select name="transform">${options(TRANSFORMS.slice(1))}</select></label>
              <label>基线版本<input name="base_version" type="number" value="${latest.version}" readonly /></label>
            </div>
            ${versionFieldsHtml({
              columns: latest.columns.join(", "),
              rowCount: latest.rowCount,
              sampleSize: latest.quality.sampleSize,
              completeness: latest.quality.completeness,
            })}
            <div class="row">
              <button type="submit" class="primary">保存新版本</button>
              <span id="version-feedback" class="muted"></span>
            </div>
          </form>`;
        byId("version-form").addEventListener("submit", (event) => {
          event.preventDefault();
          void submitVersion(datasetId, event.currentTarget);
        });
      } catch (error) {
        fail(box, error);
      }
    }

    async function submitVersion(datasetId, form) {
      const fields = readFields(form);
      const feedback = byId("version-feedback");
      try {
        await api("POST", `/data/datasets/${encodeURIComponent(datasetId)}/versions`, {
          ...versionBody(fields),
          base_version: Number(fields.base_version),
          transform: fields.transform,
        });
        toast(`已保存新版本（基线 v${fields.base_version}）`);
        await loadDatasets();
        await openDataset(datasetId);
      } catch (error) {
        fail(feedback, error);
      }
    }

    function datasetView() {
      return {
        title: "数据资产",
        hint: "登记版本、血缘、质量、偏差与脱敏状态；不接触原始数据内容",
        render() {
          return `<section class="studio-summary">
            <div><h2>科研数据资产</h2><p>每次登记与版本变更都写入账本；血缘按父版本回溯，脱敏完成需具名人类复核。</p></div>
            <div class="studio-actions"><a href="#/studio/export">导出实体包</a><a href="#/studio/figures">科研绘图</a></div>
          </section>
          <section class="data-layout">
            <div class="card">
              <h2>登记数据集</h2>
              <p class="lead">偏差声明与脱敏复核是硬性要求：缺项会被服务端直接拒绝，不做"先存后补"。</p>
              <form id="dataset-form">
                <div class="grid two">
                  <label>数据集名称<input name="name" required maxlength="120" placeholder="催化剂活性测试批次 A" /></label>
                  <label>领域标签<input name="domain" required placeholder="energy_materials" /></label>
                  <label>数据来源<input name="origin" required placeholder="自建实验台 A / 公开数据集 DOI" /></label>
                  <label>标签（逗号分隔）<input name="tags" placeholder="催化, 电化学" /></label>
                </div>
                ${versionFieldsHtml()}
                <div class="row">
                  <button type="submit" class="primary">登记数据集</button>
                  <span id="dataset-feedback" class="muted"></span>
                </div>
              </form>
            </div>
            <div class="card">
              <h2>已登记资产</h2>
              <div class="row">
                <input id="dataset-search" placeholder="按名称、说明或标签过滤" />
                <button type="button" id="dataset-refresh">刷新</button>
              </div>
              <ul id="dataset-list" class="dataset-list"><li class="empty">正在读取…</li></ul>
            </div>
          </section>
          <section class="card" id="dataset-detail">
            <h2>数据集详情</h2>
            <p class="muted">从右侧列表选择数据集，查看版本、偏差、脱敏与血缘。</p>
          </section>`;
        },
        mount() {
          byId("dataset-form").addEventListener("submit", async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const fields = readFields(form);
            const feedback = byId("dataset-feedback");
            try {
              const res = await api("POST", "/data/datasets", {
                name: fields.name,
                description: "",
                domain: fields.domain,
                tags: splitList(fields.tags),
                origin: fields.origin,
                ...versionBody(fields),
              });
              toast("数据集已登记（v1）");
              form.reset();
              await loadDatasets();
              await openDataset(res.dataset.datasetId);
            } catch (error) {
              fail(feedback, error);
            }
          });
          byId("dataset-refresh").addEventListener("click", () => void loadDatasets());
          byId("dataset-search").addEventListener("keydown", (event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void loadDatasets();
            }
          });
          byId("dataset-list").addEventListener("click", (event) => {
            const button = event.target.closest("button[data-dataset-id]");
            if (button) void openDataset(button.dataset.datasetId);
          });
          void loadDatasets();
        },
      };
    }

    /* ---------------- 导出实体包 ---------------- */

    function bundleStatusPill(bundle) {
      return bundle.status === "revoked" ? badge("已撤销", "bad") : badge("有效", "ok");
    }

    function paintBundleList(bundles) {
      const list = byId("bundle-list");
      if (!list) return;
      if (!bundles.length) {
        list.innerHTML = `<li class="empty">还没有实体包。先在右上表单选择主张、图表与数据集版本。</li>`;
        return;
      }
      list.innerHTML = bundles
        .map(
          (bundle) => `<li class="bundle-row">
            <div>
              <strong class="mono">${escapeHtml(bundle.bundleId)}</strong>
              <p class="muted">${escapeHtml(bundle.claimId)} · ${bundle.items.length} 项 · ${escapeHtml(timeLabel(bundle.createdAt))}</p>
              <div class="tool-meta">${bundleStatusPill(bundle)}<span class="pill mono">${escapeHtml(shortHash(bundle.bundleHash))}</span></div>
            </div>
            <button type="button" class="linklike" data-bundle-id="${escapeHtml(bundle.bundleId)}">查看详情</button>
          </li>`,
        )
        .join("");
    }

    async function loadBundles() {
      const filter = byId("bundle-claim-filter") ? byId("bundle-claim-filter").value.trim() : "";
      try {
        const res = await api("GET", `/export/bundles${filter ? `?claim_id=${encodeURIComponent(filter)}` : ""}`);
        paintBundleList(res.bundles || []);
      } catch (error) {
        fail(byId("bundle-list"), error);
      }
    }

    function checksTable(checks) {
      return `<table>
        <thead><tr><th>校验项</th><th>结果</th><th>说明</th></tr></thead>
        <tbody>${checks
          .map(
            (check) => `<tr><td class="mono">${escapeHtml(check.name)}</td>
              <td>${check.ok ? badge("通过", "ok") : badge("不通过", "bad")}</td>
              <td>${escapeHtml(check.detail)}</td></tr>`,
          )
          .join("")}</tbody>
      </table>`;
    }

    function itemsTable(items) {
      return `<table>
        <thead><tr><th>类型</th><th>引用</th><th>说明</th><th>项目哈希</th></tr></thead>
        <tbody>${items
          .map(
            (item) => `<tr><td>${escapeHtml(item.kind)}</td>
              <td class="mono">${escapeHtml(item.ref)}</td>
              <td>${escapeHtml(item.label)}</td>
              <td class="mono" title="${escapeHtml(item.hash)}">${escapeHtml(shortHash(item.hash))}</td></tr>`,
          )
          .join("")}</tbody>
      </table>`;
    }

    async function openBundle(bundleId) {
      const box = byId("bundle-detail");
      if (!box) return;
      try {
        const res = await api("GET", `/export/bundles/${encodeURIComponent(bundleId)}`);
        const bundle = res.bundle;
        const revoked = bundle.status === "revoked";
        box.innerHTML = `<h2>${escapeHtml(bundle.bundleId)} ${bundleStatusPill(bundle)}</h2>
          <p class="lead">${escapeHtml(bundle.claimId)} · 导出人 ${escapeHtml(bundle.createdBy)} · ${escapeHtml(timeLabel(bundle.createdAt))}</p>
          <p class="muted mono">包哈希 ${escapeHtml(bundle.bundleHash)}</p>
          <p class="muted">${escapeHtml(bundle.disclaimer)}</p>
          ${revoked ? `<p class="error" role="alert">已于 ${escapeHtml(timeLabel(bundle.revokedAt))} 由 ${escapeHtml(bundle.revokedBy)} 撤销：${escapeHtml(bundle.revokeReason || "")}。撤销后不可再分发。</p>` : ""}
          <h3>逐项校验</h3>
          ${checksTable(res.checks || [])}
          <h3>包内实体</h3>
          ${itemsTable(bundle.items || [])}
          ${revoked ? "" : `<h3>撤销导出</h3>
          <form id="revoke-form">
            <label>撤销原因（至少 5 字，写入账本）<input name="reason" required placeholder="例如：数据集批次标注错误，需重新导出" /></label>
            <div class="row"><button type="submit" class="danger">撤销该实体包</button><span id="revoke-feedback" class="muted"></span></div>
          </form>`}
          <div class="row">
            <button type="button" id="bundle-download" ${revoked ? "disabled" : ""}>下载实体包 JSON</button>
            <span id="bundle-detail-feedback" class="muted">${revoked ? "已撤销：内容接口会拒绝分发" : "下载会附带服务端复算的校验结果"}</span>
          </div>`;
        byId("bundle-download").addEventListener("click", () => void downloadBundle(bundleId));
        if (!revoked) {
          byId("revoke-form").addEventListener("submit", async (event) => {
            event.preventDefault();
            const reason = event.currentTarget.querySelector('input[name="reason"]').value;
            try {
              await api("POST", `/export/bundles/${encodeURIComponent(bundleId)}/revoke`, { reason });
              toast("实体包已撤销，后续分发会被拒绝");
              await loadBundles();
              await openBundle(bundleId);
            } catch (error) {
              fail(byId("revoke-feedback"), error);
            }
          });
        }
      } catch (error) {
        fail(box, error);
      }
    }

    async function downloadBundle(bundleId) {
      try {
        const res = await api("GET", `/export/bundles/${encodeURIComponent(bundleId)}/content`);
        const blob = new Blob([JSON.stringify(res, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${bundleId}.json`;
        link.click();
        URL.revokeObjectURL(url);
        toast("实体包已下载（含校验结果）");
      } catch (error) {
        fail(byId("bundle-detail-feedback"), error);
      }
    }

    async function loadBundleOptions() {
      const figureSelect = byId("bundle-figures");
      const datasetSelect = byId("bundle-datasets");
      try {
        const figures = await api("GET", "/studio/figures");
        const list = figures.figures || [];
        figureSelect.innerHTML = list.length
          ? list
              .map(
                (figure) =>
                  `<option value="${escapeHtml(figure.figureId)}">${escapeHtml(figure.title)}（${escapeHtml(figure.kind)}）</option>`,
              )
              .join("")
          : `<option disabled>还没有科研图，请先在「科研绘图」生成</option>`;
      } catch (error) {
        fail(byId("bundle-option-feedback"), error);
      }
      try {
        const res = await api("GET", "/data/datasets");
        const rows = [];
        for (const dataset of res.datasets || []) {
          const { dataset: detail } = await api("GET", `/data/datasets/${encodeURIComponent(dataset.datasetId)}`);
          detail.versions.forEach((version) => {
            rows.push(
              `<option value="${escapeHtml(detail.datasetId)}@${version.version}">${escapeHtml(detail.name)} v${version.version} · 脱敏 ${version.deidentification.status}</option>`,
            );
          });
        }
        datasetSelect.innerHTML = rows.length ? rows.join("") : `<option disabled>还没有数据集版本，请先在「数据资产」登记</option>`;
      } catch (error) {
        fail(byId("bundle-option-feedback"), error);
      }
    }

    function bundleView() {
      return {
        title: "导出实体包",
        hint: "正文声明 + 图表 + 数据集版本打成可校验包；未脱敏即拒绝，撤销后不可再分发",
        render() {
          return `<section class="studio-summary">
            <div><h2>导出实体包</h2><p>沿用签核、人审评分与人类贡献锚点门禁；数据集必须完成脱敏并具名复核。</p></div>
            <div class="studio-actions"><a href="#/data">数据资产</a><a href="#/studio/figures">科研绘图</a><a href="#/contributions">贡献登记</a><a href="#/translate">成果转化</a></div>
          </section>
          <section class="card">
            <h2>构建实体包</h2>
            <form id="bundle-form">
              <div class="grid two">
                <label>主张编号<input name="claim_id" required placeholder="hypothesis_id" /></label>
                <label>图表（可多选）<select id="bundle-figures" multiple size="5"></select></label>
                <label>数据集版本（可多选）<select id="bundle-datasets" multiple size="5"></select></label>
              </div>
              <div class="row">
                <button type="submit" class="primary">生成实体包</button>
                <span id="bundle-feedback" class="muted">实体包不会绕过任何既有门禁</span>
              </div>
              <div id="bundle-option-feedback"></div>
            </form>
          </section>
          <section class="grid two">
            <div class="card">
              <h2>实体包记录</h2>
              <form id="bundle-filter" class="row">
                <input id="bundle-claim-filter" placeholder="按主张编号过滤（可空）" />
                <button type="submit">刷新</button>
              </form>
              <ul id="bundle-list" class="bundle-list"><li class="empty">正在读取…</li></ul>
            </div>
            <div class="card" id="bundle-detail">
              <h2>包详情</h2>
              <p class="muted">从左侧记录选择实体包，查看逐项哈希、校验结果与撤销状态。</p>
            </div>
          </section>`;
        },
        mount() {
          byId("bundle-form").addEventListener("submit", async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const claimId = form.querySelector('input[name="claim_id"]').value.trim();
            const figureIds = Array.from(byId("bundle-figures").selectedOptions).map((option) => option.value);
            const datasetRefs = Array.from(byId("bundle-datasets").selectedOptions).map((option) => {
              const [datasetId, version] = option.value.split("@");
              return { dataset_id: datasetId, version: Number(version) };
            });
            try {
              const res = await api("POST", `/export/claim/${encodeURIComponent(claimId)}/bundle`, {
                figure_ids: figureIds,
                dataset_refs: datasetRefs,
              });
              toast("实体包已生成");
              await loadBundles();
              await openBundle(res.bundle.bundleId);
            } catch (error) {
              fail(byId("bundle-feedback"), error);
            }
          });
          byId("bundle-filter").addEventListener("submit", (event) => {
            event.preventDefault();
            void loadBundles();
          });
          byId("bundle-list").addEventListener("click", (event) => {
            const button = event.target.closest("button[data-bundle-id]");
            if (button) void openBundle(button.dataset.bundleId);
          });
          void loadBundleOptions();
          void loadBundles();
        },
      };
    }

    return {
      "/data": datasetView(),
      "/studio/export": bundleView(),
    };
  };
})();
