/* 再造乾坤 · 参与界面层 MVP（§11）
 * 零依赖前端：所有数据来自同源 API，身份仅由签名令牌断言。
 * 设计约定：任何失败都必须显示「机器码 + 人类可读文案 + 纠正建议」，不暴露裸错误。
 */
(() => {
  "use strict";

  const ERROR_TEXT = {
    NETWORK_UNREACHABLE: [
      "无法连接后端",
      "请确认 API 服务已启动（默认 http://localhost:8787），并用该地址打开页面；直接双击 index.html、或用别的端口/静态服务器打开页面时，请求都会这样失败。",
    ],
    API_NOT_JSON: [
      "接口不在当前地址",
      "当前页面很可能由静态文件服务器提供：请改用 API 服务输出里的 http://localhost:8787/ 打开，而不是双击 index.html 或换端口预览。",
    ],
    UNAUTHENTICATED: ["身份未通过校验", "令牌可能已过期或签名无效，请重新签发后再进入"],
    FORBIDDEN: ["没有该操作的权限", "当前主体的角色不允许执行此动作，请切换具备权限的身份"],
    ILLEGAL_RECEIPT_TRANSITION: ["状态迁移被拒绝", "请先刷新当前状态再操作：账本只接受合法迁移"],
    MISSING_HUMAN_SIGNOFF: ["缺少有效的人类签核", "ALLOW 必须由认证导师以本人名义签核"],
    L2_REVIEW_EVENT_INVALID: ["复核记录无效", "请使用本主张、本导师、且结论为待签核的复核事件"],
    CONTENT_REVIEW_REQUIRED: ["还缺少人审评分", "签核前必须先在「内容质量审核」提交 5 维量表评分"],
    CONTENT_REVIEW_TOO_LOW: ["人审评分低于签核门槛", "评分需达到 70 分（B 级）以上；请先改进内容再重新评分"],
    CONTENT_REVIEW_SELF_SIGNED: ["不能自评自签", "评分人与签核人必须是两位不同的导师"],
    ARTIFACT_VERSION_NOT_FOUND: ["还没有可绑定的产物版本", "请先生成或复现产物，再对该版本提交评分"],
    ARTIFACT_VERSION_MISMATCH: ["评分版本与当前产物不一致", "请刷新自动审核获取当前产物版本，再重新提交评分"],
    CONTENT_REVIEW_ARTIFACT_STALE: ["人审评分已过期", "产物版本已变化，请两位导师对当前版本重新评分"],
    EXPORT_RECEIPT_NOT_SIGNED: ["尚未完成签核", "导出前需由具名导师完成 L2 签核"],
    EXPORT_NO_HUMAN_ANCHOR: ["缺少人类贡献锚点", "请先登记可追溯的人类贡献事件，再导出"],
    RATE_LIMITED: ["请求过于频繁", "请按响应中的 retry_after_seconds 等待后重试；如需更高配额，调整 RQ_RATE_LIMIT_RPS/BURST"],
    EVIDENCE_CHAIN_NOT_FOUND: ["证据链尚不存在", "该主张还没有任何证据事件，或主张编号有误"],
    HYPOTHESIS_NOT_FOUND: ["假设不存在", "请先在「提交假设」中创建，或检查编号"],
    EVIDENCE_GAP_NOT_APPLICABLE: ["不适用证据缺口测绘", "该主张已有可用验证器，应走对应验证通道"],
    DRAFT_NOT_FOUND: ["工作稿不存在", "请先生成专利或论文工作稿"],
    COMPLIANCE_REPORT_MISSING: ["尚无合规报告", "重新生成工作稿后再查询合规状态"],
    VERIFY_JOB_NOT_FOUND: ["验证任务不存在", "请先提交 L1 验证任务"],
    VALIDATION_MISSING_FIELD: ["提交内容不完整", "请补齐必填字段后重试"],
    INCOMPLETE_FAILURE_RECORD: ["失败记录不完整", "失败必须有结构化原因，禁止直接判负"],
    ARTIFACT_FETCH_FAILED: ["产物包不可用", "请先在沙箱内构建产物包，或检查沙箱是否启用"],
    SANDBOX_ISOLATION_BROKEN: ["沙箱执行未通过隔离校验", "检查入口路径、超时与输出体积"],
    P1_DISCLOSURE_UNCONFIRMED: ["技术交底未确认", "逐项确认交底内容后才能进入权利要求阶段"],
    P3_AI_FIELD_MISSING: ["缺少 AI 强制公开字段", "补充模型模块/层级/训练参数字段"],
    MAPPING_NO_HUMAN_ANCHOR: ["存在无人类锚点的技术特征", "补充贡献记录或删除该特征后方可导出"],
    DOMAIN_DECLARATION_MISSING: ["领域关键声明缺失", "补齐该领域准入门槛要求的声明项"],
    FUSION_DIRECT_CONTROL_REJECTED: ["聚变直控被策略层拒绝", "执行智能体不得生成直发硬件指令"],
    MATURITY_DEPENDENCY_UNMET: ["能力包成熟度依赖未满足", "满足依赖声明后再申请资源"],
    TOKEN_PACKAGE_INCOMPLETE: ["能力包声明不完整", "六类声明与安全合规声明必须齐全"],
    WORKFLOW_NOT_FOUND: ["工作流不存在", "请刷新流程列表，或检查是否使用了已删除/错误的编号"],
    WORKFLOW_VERSION_CONFLICT: ["协作者已保存新版本", "请先刷新并合并本地修改，不要覆盖他人的新版本"],
    FIGURE_NOT_FOUND: ["科研图不存在", "请从图形历史中重新选择"],
    TOOL_NOT_FOUND: ["科研工具不存在", "请刷新工具目录后重试"],
    DATASET_NOT_FOUND: ["数据集不存在", "请刷新数据资产列表，或检查数据集编号"],
    DATASET_VERSION_NOT_FOUND: ["数据集版本不存在", "请刷新详情后选择已登记的版本号"],
    DATASET_VERSION_CONFLICT: ["数据集已被他人更新", "请刷新到最新版本后重新提交，不要覆盖他人的新版本"],
    EXPORT_DATASET_NOT_DEIDENTIFIED: ["数据集未完成脱敏", "补齐脱敏方法、字段级规则与具名复核人后再导出"],
    EXPORT_BUNDLE_EMPTY: ["实体包为空", "至少选择一张科研图或一个数据集版本；只有导出清单不构成实体包"],
    EXPORT_BUNDLE_NOT_FOUND: ["导出实体包不存在", "请刷新实体包记录后重试"],
    EXPORT_BUNDLE_REVOKED: ["实体包已撤销", "撤销后不可再分发；如需交付请重新生成实体包"],
    EXPORT_REVOKE_FORBIDDEN: ["不能撤销他人的导出", "只有实体包导出人本人或管理员可以撤销"],
    MAPPING_INVALID_EVENT_REF: ["来源事件无法绑定", "请重新读取该主张的来源事件，不能使用其他主张或不存在的哈希"],
    MAPPING_INVALID_CONTRIBUTION_TYPE: ["贡献类型不受支持", "请从五种封闭贡献类型中选择，不要自行新增枚举"],
    CONFIRM_FORBIDDEN: ["只能登记或确认本人贡献", "请切换为贡献者本人身份，禁止代他人确认"],
    CONTRIBUTION_CONFIRMATION_REQUIRED: ["缺少本人显式确认", "请勾选本人确认声明；AI 或他人不能代为确认贡献"],
    CONTRIBUTION_SOURCE_INVALID: ["该事件不能作为人类贡献来源", "请选择具体的人类研究动作；Agent 运行、既有贡献与导出结果均不可用"],
    CONTRIBUTION_ALREADY_REGISTERED: ["该贡献已登记", "同一主体、来源事件与贡献类型不可重复登记；如需更正请先撤销"],
    CONTRIBUTION_NOT_FOUND: ["贡献登记不存在", "请刷新贡献记录后重试"],
    CONTRIBUTION_REVOKE_FORBIDDEN: ["不能撤销他人的贡献", "只有贡献者本人或管理员可以撤销"],
    CONTRIBUTION_ALREADY_REVOKED: ["贡献登记已撤销", "该记录已失效且保留审计历史，无需重复撤销"],
    MERGE_CONFIRMATION_REQUIRED: ["合并需要二次确认", "请在确认弹窗里核对来源清单与合并规则，再点「确认合并」；接口不接受未确认的合并请求"],
    MERGE_SOURCE_COUNT_INVALID: ["合并来源数量不合法", "一次合并需要 2–8 个来源：多选或取消勾选后再试"],
    MERGE_SOURCE_INVALID: ["来源成分不完整", "每个来源都需要元素份额，且份额之和必须等于 1；请从搜索结果里重新勾选"],
    MERGE_DUPLICATE_SOURCE: ["存在重复来源", "两个来源成分完全相同，合并没有信息增量：请去掉其中一个"],
    MERGE_WEIGHT_INVALID: ["合并权重不合法", "equal 规则不能带权重；weighted 规则的每个权重必须是正数"],
    MERGE_ELEMENT_LIMIT_EXCEEDED: ["合并后元素过多", "元素并集超过上限（默认 6，最多 12）：请减少来源，或选择元素更集中的候选"],
    MERGE_RULE_VIOLATED: ["合并结果未通过剪枝规则", "融合后的成分触碰了毒性元素 / 电荷失衡 / 尺寸失配 / 电负性跨度规则：请更换来源或调整权重"],
    MATERIAL_COMPOSITION_INVALID: ["成分不合法", "成分至少包含 2 个元素，且份额之和必须为 1"],
    EXECUTION_NOT_FOUND: ["执行单不存在", "请回到「方案卡」重新生成执行单，或检查执行单编号"],
    EXECUTION_LOCKED: ["执行单已锁定", "锁定后不可修改；如需更正请新建一张执行单并说明原因"],
    EXECUTION_ALREADY_OPEN: ["该方案已有未锁定的执行单", "请继续编辑那张执行单，或先锁定它再新建"],
    EXECUTION_INVALID: ["执行单不完整或不合法", "按提示补齐：时间、带单位的实验条件、以及是否存在方案偏离的说明"],
    LIBRARY_ITEM_NOT_FOUND: ["文献条目不存在", "可能已被清理或编号有误：刷新文献库后重新选择"],
    LIBRARY_FORMAT_INVALID: ["文献格式不支持", "导入支持 RIS / BibTeX / DOI 列表；导出支持 RIS / BibTeX"],
    LIBRARY_IMPORT_EMPTY: ["没有解析出文献", "请检查文本格式：RIS 需含 TY/TI 行，BibTeX 需含 @article{...} 结构"],
    DATASET_UNIT_REQUIRED: ["数值列缺少单位", "数值列必须写明单位：把列写成「名称(单位)」，如 产氢速率(mL/min)；文本/ID 列可不带单位"],
    ANALYTICS_INVALID_INPUT: ["统计质控输入不合法", "配对数据要一一对应且至少 3 对；p 值须在 0–1 之间且至少 2 个；变量类型只能是 numeric / text / date"],
    DEMO_MODE: ["演示模式未连接后端", "这是静态界面演示：请在本地启动 API 服务后访问 http://localhost:8787/ 使用完整功能"],
  };

  const NAV = [
    ["/home", "起步", "⌂", "nav.home", "起步"],
    ["/studio", "研究工作流", "V", "nav.studio", "研究台"],
    ["/assistant", "科研助手", "Y", "nav.assistant", "研究台"],
    ["/analytics", "数据与统计", "Σ", "nav.analytics", "研究台"],
    ["/literature", "文献检索", "⌕", "nav.literature", "研究台"],
    ["/plans", "方案卡", "◫", "nav.plans", "研究台"],
    ["/jobs", "任务中心", "◷", "nav.jobs", "研究台"],
    ["/a", "提交假设", "A", "nav.hypothesis", "研究台"],
    ["/campaigns", "科研闭环", "U", "nav.campaigns", "研究台"],
    ["/research", "投研回测", "I", "nav.research", "研究台"],
    ["/overview", "主张全貌", "◉", "nav.overview", "治理"],
    ["/l1", "L1 计算验证", "L1", "nav.l1", "治理"],
    ["/c", "复现确认", "C", "nav.reproduce", "治理"],
    ["/d", "导师复核", "D", "nav.review", "治理"],
    ["/b", "微验证与阴性标注", "B", "nav.microtask", "社区"],
    ["/trace", "贡献轨迹", "◎", "nav.trace", "社区"],
    ["/gap", "可验证性 / 缺口测绘", "◇", "nav.boundary", "探索"],
    ["/agents", "多 Agent 协作", "H", "nav.agents", "探索"],
    ["/studio/figures", "科研绘图", "▦", "nav.figures", "研究台"],
    ["/studio/tools", "科研工具", "⌘", "nav.tools", "探索"],
    ["/materials", "材料组合搜索", "⚗", "nav.materials", "探索"],
    ["/data", "数据资产", "W", "nav.data", "研究台"],
    ["/contributions", "贡献登记", "X", "nav.contributions", "社区"],
    ["/passport", "能力护照", "◈", "nav.passport", "社区"],
    ["/comments", "协作批注", "✎", "nav.comments", "社区"],
    ["/studio/export", "导出实体包", "⤓", "nav.export", "治理"],
    ["/audit", "审计导出", "▤", "nav.audit", "治理"],
    ["/translate", "成果转化", "↗", "nav.translate", "治理"],
    ["/global", "法域与合规", "E", "nav.jurisdiction", "治理"],
  ];

  const state = { token: localStorage.getItem("rq_token") || "", i18n: null, locale: localStorage.getItem("rq_locale") || "zh-CN" };
  const $ = (sel) => document.querySelector(sel);
  const LAST_CLAIM_KEY = "rq_last_claim";

  /** 记住最近一次主张编号：后续页面自动带入，省掉"复制 → 切页 → 粘贴"三步 */
  function rememberClaim(id) {
    if (id) localStorage.setItem(LAST_CLAIM_KEY, String(id));
  }
  function lastClaim() {
    return localStorage.getItem(LAST_CLAIM_KEY) || "";
  }
  function prefillClaim(input) {
    if (input && !input.value) input.value = lastClaim();
  }

  /* ---------------- 基础设施 ---------------- */

  async function api(method, path, body) {
    // 演示模式（GitHub Pages 静态托管）：没有后端，直接给出明确原因，绝不返回假数据
    if (window.RQ_DEMO) {
      const err = new Error(`演示模式未连接后端：${method} ${path}`);
      err.code = "DEMO_MODE";
      throw err;
    }
    let res;
    try {
      res = await fetch(path, {
        method,
        headers: {
          "content-type": "application/json",
          ...(state.token ? { authorization: `Bearer ${state.token}` } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      // fetch 抛 TypeError 表示连不上后端（服务未启动、页面与接口不同源、或直接以 file:// 打开），
      // 与"业务拒绝"不同：必须给出可执行的排查方向，而不是只显示 Failed to fetch。
      const err = new Error(`无法连接后端：${method} ${path}`);
      err.code = "NETWORK_UNREACHABLE";
      throw err;
    }
    const text = await res.text();
    let data;
    try {
      data = text ? JSON.parse(text) : undefined;
    } catch {
      data = { raw: text };
    }
    if (!res.ok) {
      // 非 JSON 错误体（如静态文件服务器的 "File not found"）说明页面不是由 API 服务提供：
      // 这类 404 不是业务拒绝，要按"接口不在当前地址"引导，而不是显示看不懂的原文。
      if (data && typeof data.raw === "string") {
        const err = new Error(`接口返回非 JSON（HTTP ${res.status}）：${method} ${path}`);
        err.code = "API_NOT_JSON";
        err.status = res.status;
        throw err;
      }
      const err = new Error((data && data.message) || res.statusText);
      err.code = data && data.code;
      err.status = res.status;
      err.auditId = data && data.audit_id;
      throw err;
    }
    return data;
  }

  function explain(error) {
    const entry = ERROR_TEXT[error.code];
    const head = entry ? entry[0] : "操作失败";
    const hint = entry ? entry[1] : (error.message || "请稍后重试");
    const meta = [error.code, error.status ? `HTTP ${error.status}` : null, error.auditId ? `审计 ${error.auditId.slice(0, 8)}` : null]
      .filter(Boolean)
      .join(" · ");
    return { head, hint, meta };
  }

  function toast(message, bad = false) {
    const node = $("#toast");
    node.textContent = message;
    node.className = bad ? "toast bad" : "toast";
    node.hidden = false;
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => {
      node.hidden = true;
    }, 3600);
  }

  function fail(container, error) {
    if (!container) return;
    const { head, hint, meta } = explain(error);
    const correction = error.code === "EXPORT_NO_HUMAN_ANCHOR"
      ? `<p><a href="#/contributions">前往「贡献登记」补齐本人锚点</a></p>`
      : "";
    const network = error.code === "NETWORK_UNREACHABLE" || error.code === "API_NOT_JSON"
      ? `<p>当前页面来源：<span class="mono">${location.origin}${location.pathname}</span>；若它不是 API 服务地址，请改用服务输出里的 <span class="mono">http://localhost:8787/</span> 打开。</p>
         <p><button type="button" data-network-retry>服务已启动，重试</button></p>`
      : "";
    container.innerHTML = `<div class="card"><h2 class="error">${head}</h2><p class="lead">${hint}</p>${correction}${network}<span class="muted mono">${meta}</span></div>`;
    const retry = container.querySelector("[data-network-retry]");
    if (retry) retry.addEventListener("click", () => location.reload());
  }

  function out(container, value) {
    container.innerHTML = `<pre class="out">${escapeHtml(JSON.stringify(value, null, 2))}</pre>`;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  }

  function decodePrincipal(token) {
    try {
      const payload = token.split(".")[1];
      const json = JSON.parse(decodeURIComponent(escape(atob(payload.replace(/-/g, "+").replace(/_/g, "/")))));
      return { sub: json.sub, roles: json.roles || [], org: json.org, exp: json.exp };
    } catch {
      return null;
    }
  }

  function badge(text, kind = "") {
    return `<span class="pill ${kind}">${escapeHtml(text)}</span>`;
  }

  /* ---------------- 登录 ---------------- */

  /**
   * 演示模式入口（仅当 index.html 先加载 demo.js 设置 window.RQ_DEMO 时生效）。
   * 只跳过登录门禁并挂一条声明条：所有接口调用仍会失败，且失败原因写明"未连接后端"。
   */
  function enterDemo() {
    $("#login").hidden = true;
    $("#app").hidden = false;
    $("#who").innerHTML = `演示模式<br><span class="muted">未连接后端</span>`;
    const banner = document.createElement("div");
    banner.className = "demo-banner";
    banner.setAttribute("role", "status");
    banner.innerHTML =
      `<strong>静态界面演示</strong>：本页只展示界面结构与文案，<b>未连接后端</b>，登录、查询、保存、导出全部不可用，也不会产生任何数据。` +
      ` 完整功能请在本地启动 API 服务后打开 <span class="mono">http://localhost:8787/</span>。`;
    document.body.prepend(banner);
    renderNav();
    route();
  }

  async function enter() {
    if (window.RQ_DEMO) {
      enterDemo();
      return;
    }
    try {
      // 允许两种身份来源：本地令牌，或同源 HttpOnly 会话 Cookie
      await api("GET", "/ledger/human-contribution/ping");
      if (state.token) localStorage.setItem("rq_token", state.token);
      const principal = state.token ? decodePrincipal(state.token) : null;
      $("#login").hidden = true;
      $("#app").hidden = false;
      $("#who").innerHTML = principal
        ? `${escapeHtml(principal.sub)}<br><span class="muted">${escapeHtml(principal.roles.join(" / "))}</span>`
        : "已建立会话";
      renderNav();
      // 恢复上次选择的界面语言（只影响展示，术语枚举不变）
      if (state.locale && state.locale !== "zh-CN") {
        api("GET", `/i18n/${encodeURIComponent(state.locale)}`)
          .then((data) => {
            state.i18n = data.messages;
            renderNav();
          })
          .catch(() => {});
      }
      route();
    } catch (error) {
      const { head, hint } = explain(error);
      $("#login-error").textContent = `${head}：${hint}`;
    }
  }

  function logout() {
    localStorage.removeItem("rq_token");
    state.token = "";
    // 账号登录用的是 HttpOnly Cookie，必须服务端清；否则刷新后又被自动登录回来
    fetch("/logout", { method: "POST" })
      .catch(() => {})
      .finally(() => {
        location.hash = "";
        location.reload();
      });
  }

  function renderNav() {
    let previousGroup = "";
    $("#nav").innerHTML = NAV.map(
      ([path, label, idx, key, group]) => {
        const heading = group && group !== previousGroup ? `<div class="nav-group">${escapeHtml(group)}</div>` : "";
        previousGroup = group;
        return `${heading}<a href="#${path}" data-path="${path}"><span class="idx">${idx}</span>${escapeHtml(state.i18n?.[key] ?? label)}</a>`;
      },
    ).join("");
  }

  async function applyLocale(locale) {
    try {
      const catalogData = await api("GET", `/i18n/${encodeURIComponent(locale)}`);
      state.i18n = catalogData.messages;
      state.locale = locale;
      localStorage.setItem("rq_locale", locale);
      renderNav();
      toast(`界面语言已切换为 ${locale}（术语与账本保持原枚举）`);
    } catch (error) {
      toast(explain(error).head, true);
    }
  }

  /* ---------------- 投研回测（阶段 I） ---------------- */

  const pct = (value) => `${(Number(value) * 100).toFixed(2)}%`;
  const num = (value, digits = 4) => Number(value).toFixed(digits);

  /** 合成示例数据：仅用于演示交互，非真实行情 */
  function sampleBacktestPayload() {
    const days = [];
    const cursor = new Date("2023-01-02T00:00:00Z");
    while (days.length < 120) {
      const weekday = cursor.getUTCDay();
      if (weekday !== 0 && weekday !== 6) days.push(cursor.toISOString().slice(0, 10));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    const build = (id, rate) => ({
      fund_id: id,
      points: days.map((date, index) => ({ date, nav: Number(((1 + rate) ** index).toFixed(6)) })),
    });
    return {
      series: [build("fund-a", 0.0005), build("fund-b", 0.0002)],
      benchmark: build("bench", 0.0003),
      strategy: { kind: "equal_weight", rebalance: "monthly" },
      costs: { commission_bps: 8, slippage_bps: 12 },
      initial_capital: 100000,
      split_ratio: 0.7,
      risk_free_rate: 0.02,
    };
  }

  function drawEquityCurve(canvas, portfolio, benchmark) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const pad = 34;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#fffdf8";
    ctx.fillRect(0, 0, w, h);
    const normalise = (points) => {
      const first = points[0] && points[0].value;
      return first > 0 ? points.map((point) => point.value / first) : points.map(() => 1);
    };
    const portfolioSeries = normalise(portfolio);
    const benchmarkSeries = normalise(benchmark);
    const all = [...portfolioSeries, ...benchmarkSeries];
    if (all.length === 0) return;
    const min = Math.min(...all);
    const max = Math.max(...all);
    const span = max - min || 1;
    const toX = (index, total) => pad + (index / Math.max(1, total - 1)) * (w - pad * 2);
    const toY = (value) => h - pad - ((value - min) / span) * (h - pad * 2);
    const drawLine = (values, color) => {
      ctx.beginPath();
      values.forEach((value, index) => {
        const x = toX(index, values.length);
        const y = toY(value);
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    };
    ctx.strokeStyle = "#d9d2c5";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad, h - pad);
    ctx.lineTo(w - pad, h - pad);
    ctx.stroke();
    drawLine(benchmarkSeries, "#a8742b");
    drawLine(portfolioSeries, "#7a2e2e");
    ctx.font = "12px sans-serif";
    ctx.fillStyle = "#7a2e2e";
    ctx.fillText("组合", pad, 16);
    ctx.fillStyle = "#a8742b";
    ctx.fillText("基准", pad + 46, 16);
    ctx.fillStyle = "#8b8378";
    ctx.fillText(`${min.toFixed(3)} ~ ${max.toFixed(3)}（归一化净值）`, pad + 100, 16);
  }

  function paintBenchReport(report, box) {
    const rows = report.categories
      .map((item) => `<tr><td>${escapeHtml(item.category)}</td><td>${item.passed}/${item.total}</td><td>${item.passed === item.total ? badge("全部通过", "ok") : badge("存在失败", "bad")}</td></tr>`)
      .join("");
    const failures = report.failures.length
      ? `<table><thead><tr><th>用例</th><th>期望</th><th>实际</th><th>偏差</th><th>容差</th></tr></thead><tbody>${report.failures
          .map((item) => `<tr><td class="mono">${escapeHtml(item.caseId)}</td><td>${item.expected}</td><td>${item.actual}</td><td>${item.deviation}</td><td>${item.tolerance.kind} ${item.tolerance.value}</td></tr>`)
          .join("")}</tbody></table>`
      : `<p class="muted">无失败用例。</p>`;
    box.innerHTML = `<p>${badge(report.failed === 0 ? "基准全绿" : `失败 ${report.failed} 条`, report.failed === 0 ? "ok" : "bad")}
      <span class="muted">共 ${report.total} 条，最大相对偏差 ${report.maxRelativeDeviation.toExponential(2)}</span></p>
      <table><thead><tr><th>类别</th><th>通过</th><th>状态</th></tr></thead><tbody>${rows}</tbody></table>
      <h3>失败明细</h3>${failures}
      <p class="muted">${escapeHtml(report.scope)}</p>`;
  }

  function paintBacktest(res, box) {
    const report = res.report;
    if (report.status === "blocked") {
      box.innerHTML = `<p>${badge("数据质量门阻断", "bad")} <span class="mono">${escapeHtml(res.run_id)}</span></p>
        <p class="error">${escapeHtml(res.blocked_reason || "数据未通过质量门")}</p>
        <table><thead><tr><th>检查项</th><th>结果</th><th>说明</th></tr></thead><tbody>${report.dataQuality.checks
          .map((check) => `<tr><td>${escapeHtml(check.name)}</td><td>${check.passed ? badge("通过", "ok") : badge(check.critical ? "未通过" : "告警", check.critical ? "bad" : "warn")}</td><td class="muted">${escapeHtml(check.detail)}</td></tr>`)
          .join("")}</tbody></table>`;
      return;
    }
    const metricRow = (label, key) =>
      `<tr><th>${label}</th><td>${pct(report[key].totalReturn)}</td><td>${pct(report[key].annualizedReturn)}</td><td>${pct(report[key].annualizedVolatility)}</td><td>${num(report[key].sharpe, 2)}</td><td>${pct(report[key].maxDrawdown)}</td><td>${num(report[key].turnover, 3)}</td></tr>`;
    box.innerHTML = `<p>${badge("回测完成", "ok")} <span class="mono">${escapeHtml(res.run_id)}</span>
      <span class="muted">成本合计 ${report.costs.totalPaid.toFixed(2)}（佣金 ${report.costs.commissionPaid.toFixed(2)} / 滑点 ${report.costs.slippagePaid.toFixed(2)}）</span></p>
      <table><thead><tr><th>区间</th><th>累计收益</th><th>年化收益</th><th>年化波动</th><th>夏普</th><th>最大回撤</th><th>换手</th></tr></thead><tbody>
        ${metricRow("样本内", "inSample")}
        ${metricRow("样本外", "outOfSample")}
        ${metricRow("全区间", "full")}
        ${metricRow("基准", "benchmark")}
      </tbody></table>
      <p class="muted">超额收益 ${pct(report.relative.excessReturn)} · 跟踪误差 ${pct(report.relative.trackingError)} · 信息比率 ${num(report.relative.informationRatio, 2)}</p>
      ${report.significance ? `<table>
        <tr><th>样本外显著性</th><td>PSR ${num(report.significance.psr, 3)} · DSR ${num(report.significance.deflatedSharpe, 3)} · 试验 ${report.significance.trials} · 观测 ${report.significance.observations} 日</td></tr>
        <tr><th>结论</th><td>${badge(
          report.significance.verdict === "significant" ? "显著（DSR ≥ 0.95）" : report.significance.verdict === "insufficient_sample" ? "样本不足，不予判定" : "不显著",
          report.significance.verdict === "significant" ? "ok" : report.significance.verdict === "insufficient_sample" ? "warn" : "bad",
        )} <span class="muted">期望最大夏普 ${num(report.significance.expectedMaxSharpe, 3)}</span></td></tr>
        <tr><th>泄漏检查</th><td>${report.leakage.ok ? badge("未发现阻断项", "ok") : badge("存在阻断项", "bad")} ${report.leakage.findings.map((item) => escapeHtml(item.message)).join("；")}</td></tr>
      </table>` : ""}
      <canvas id="bt-curve" width="720" height="260" style="width:100%;border:1px solid var(--line);border-radius:8px;margin:10px 0"></canvas>
      <p class="lead">${escapeHtml(report.biasStatement)}</p>
      <p class="muted">幸存者偏差：${escapeHtml(report.survivorship.note)}</p>
      ${report.warnings.length ? `<p class="error">告警：${report.warnings.map((item) => escapeHtml(item)).join("；")}</p>` : ""}
      <details><summary class="muted">数据质量检查（${report.dataQuality.checks.length} 项）</summary>
        <table><tbody>${report.dataQuality.checks.map((check) => `<tr><td>${escapeHtml(check.name)}</td><td>${check.passed ? badge("通过", "ok") : badge(check.critical ? "未通过" : "告警", check.critical ? "bad" : "warn")}</td><td class="muted">${escapeHtml(check.detail)}</td></tr>`).join("")}</tbody></table>
      </details>
      <p class="muted">假设：${report.assumptions.map((item) => escapeHtml(item)).join("；")}</p>`;
    drawEquityCurve($("#bt-curve"), report.curves.portfolio, report.curves.benchmark);
  }

  /* ---------------- 3D 场景渲染（零依赖：canvas 2D + 手写投影） ---------------- */

  function drawAgentScene(canvas, scene, view) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#fffdf8";
    ctx.fillRect(0, 0, w, h);
    const cy = Math.cos(view.yaw);
    const sy = Math.sin(view.yaw);
    const cp = Math.cos(view.pitch);
    const sp = Math.sin(view.pitch);
    const project = (node) => {
      const x1 = node.x * cy + node.z * sy;
      const z1 = -node.x * sy + node.z * cy;
      const y1 = node.y * cp - z1 * sp;
      const z2 = node.y * sp + z1 * cp;
      const k = Math.max(0.35, view.distance / Math.max(1, view.distance + z2));
      return { x: w / 2 + x1 * 11 * k, y: h / 2 + y1 * 11 * k, k };
    };
    const positions = new Map();
    for (const node of scene.nodes) positions.set(node.id, project(node));
    ctx.strokeStyle = "rgba(139,131,120,.55)";
    ctx.lineWidth = 1;
    for (const edge of scene.edges) {
      const from = positions.get(edge.from);
      const to = positions.get(edge.to);
      if (!from || !to) continue;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    }
    for (const node of scene.nodes) {
      const p = positions.get(node.id);
      if (!p) continue;
      const isClaim = node.kind === "claim";
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(2.5, 5 * p.k), 0, Math.PI * 2);
      ctx.fillStyle = isClaim ? "#7a2e2e" : "#5b5348";
      ctx.fill();
      if (p.k > 0.62) {
        ctx.fillStyle = "#1f1c17";
        ctx.font = "11px ui-monospace, monospace";
        ctx.fillText(String(node.label).slice(0, 18), p.x + 8, p.y + 4);
      }
    }
    ctx.fillStyle = "#8b8378";
    ctx.font = "12px sans-serif";
    ctx.fillText(`节点 ${scene.nodes.length} · 连线 ${scene.edges.length} · 拖动旋转 / 滚轮缩放`, 14, h - 14);
  }

  function downloadBlob(name, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /** 渲染多 Agent 产物：文字段落 + SVG 图 + 可交互 3D 场景 */
  function paintBundle(res, box) {
    const bundle = res.bundle;
    const model = res.model || { configured: false, applied: false, cached: false, modelVersion: null, degradationReason: null };
    const modelLine = model.configured
      ? `${badge(model.applied ? (model.cached ? "模型改写（缓存）" : "模型改写") : "模型降级（规则产物）", model.applied ? "ok" : "warn")}
         <span class="mono muted">${escapeHtml(model.modelVersion || "")}</span>
         ${model.candidate ? `<span class="muted">候选 ${escapeHtml(model.candidate)} · ${model.tokensUsed ?? 0} tokens</span>` : ""}
         ${model.degradationReason ? `<span class="error">${escapeHtml(model.degradationReason)}</span>` : ""}`
      : `${badge("规则产物", "warn")} <span class="muted">未配置外部模型（RQ_MODEL_* 齐备后自动启用）</span>`;
    const sections = bundle.text.sections
      .map((section) => `<h3>${escapeHtml(section.heading)}</h3><pre class="out">${escapeHtml(section.body)}</pre>`)
      .join("");
    box.innerHTML = `<h2>${escapeHtml(bundle.text.title)}</h2>
      <p class="lead">${escapeHtml(bundle.text.summary)}</p>
      <p>${badge(`Receipt ${res.receipt_state}`, res.receipt_state === "ALLOW" ? "ok" : "warn")} ${badge(`运行 ${res.run_id}`)}</p>
      <p class="muted">${modelLine}</p>
      <p class="muted mono">产物指纹 ${escapeHtml(bundle.bundleId)}</p>
      ${sections}
      <p class="muted">回放：<span class="mono">${escapeHtml(res.replay_url)}</span>（读取运行时快照，不重新执行 Agent）</p>`;

    const artifacts = $("#agent-artifacts");
    artifacts.hidden = false;
    artifacts.innerHTML = `<h2>可视化产物</h2>
      <div class="grid two">
        <div><h3>证据图（SVG）</h3><div id="agent-chart"></div></div>
        <div>
          <h3>3D 证据场（可交互）</h3>
          <canvas id="agent-canvas" width="720" height="420" style="width:100%;border:1px solid var(--line);border-radius:8px;background:#fffdf8"></canvas>
          <div class="row" style="margin-top:10px">
            <button type="button" id="btn-reset">重置视角</button>
            <button type="button" id="btn-png">导出快照 PNG</button>
            <button type="button" id="btn-json">导出产物 JSON</button>
          </div>
        </div>
      </div>`;

    $("#agent-chart").innerHTML = bundle.charts
      .map((chart) => `<p class="muted">${escapeHtml(chart.title)}</p>${chart.svg}`)
      .join("");

    const canvas = $("#agent-canvas");
    const view = {
      yaw: bundle.scene3d.camera.yaw,
      pitch: bundle.scene3d.camera.pitch,
      distance: bundle.scene3d.camera.distance,
    };
    const draw = () => drawAgentScene(canvas, bundle.scene3d, view);
    draw();

    let dragging = null;
    canvas.addEventListener("pointerdown", (event) => {
      canvas.setPointerCapture(event.pointerId);
      dragging = { x: event.clientX, y: event.clientY, yaw: view.yaw, pitch: view.pitch };
    });
    canvas.addEventListener("pointermove", (event) => {
      if (!dragging) return;
      view.yaw = dragging.yaw + (event.clientX - dragging.x) * 0.01;
      view.pitch = Math.max(-1.2, Math.min(1.2, dragging.pitch + (event.clientY - dragging.y) * 0.008));
      draw();
    });
    canvas.addEventListener("pointerup", () => {
      dragging = null;
    });
    canvas.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        view.distance = Math.max(14, Math.min(90, view.distance + (event.deltaY > 0 ? 3 : -3)));
        draw();
      },
      { passive: false },
    );
    $("#btn-reset").addEventListener("click", () => {
      view.yaw = bundle.scene3d.camera.yaw;
      view.pitch = bundle.scene3d.camera.pitch;
      view.distance = bundle.scene3d.camera.distance;
      draw();
    });
    $("#btn-png").addEventListener("click", () => {
      canvas.toBlob((blob) => {
        if (blob) downloadBlob(`agents-${res.run_id}.png`, blob);
      });
    });
    $("#btn-json").addEventListener("click", () => {
      downloadBlob(`agents-${res.run_id}.json`, new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" }));
    });
  }

  /* ---------------- 视图 ---------------- */

  const VIEWS = {
    "/a": {
      title: "提交假设",
      hint: "结构化提交与对话式预筛，断链会被保留并标记，不会静默删除",
      render() {
        return `
          <div class="grid two">
            <form class="card" id="form-a">
              <h2>结构化假设</h2>
              <p class="lead">提交后进入 HOLD，通道由验证器成熟度评级派生。</p>
              <label>提交者 ID<input name="submitter_id" value="provider-1" required></label>
              <label>自然语言描述<textarea name="natural_language" required>L 型配体可将催化活性提升 3 倍</textarea></label>
              <label>结构化主张<textarea name="structured_claim" required>在 80℃、pH 7 条件下，L 配体使转化率由 30% 提升至 90%</textarea></label>
              <label>领域标签
                <select name="domain_tag">
                  <option value="material">材料</option>
                  <option value="medical">医药</option>
                  <option value="agriculture">农业</option>
                  <option value="energy_materials">能源材料</option>
                  <option value="earth_system">地球系统</option>
                  <option value="fusion">聚变</option>
                  <option value="general">通用</option>
                </select>
              </label>
              <div class="row">
                <button class="primary" type="submit">提交</button>
                <button class="primary" type="button" id="btn-submit-screen">提交并预筛（一步）</button>
                <span class="muted" id="hint-a"></span>
              </div>
            </form>

            <form class="card" id="form-l0">
              <h2>对话式预筛（L0）</h2>
              <p class="lead">真实执行引用存在性、主张—证据支撑、表述强度三项检查。</p>
              <label>你的表述<textarea name="message" required>我们的实验证明 L 配体一定能让活性提升 3 倍</textarea></label>
              <label>引用标识（逗号分隔）<input name="references" placeholder="doi:10.1000/xyz, ref-2"></label>
              <label>主张强度 / 证据强度
                <div class="row">
                  <select name="claim_strength"><option value="proof">证明</option><option value="suggestion">提示</option></select>
                  <select name="evidence_strength"><option value="suggestion">提示</option><option value="proof">证明</option></select>
                </div>
              </label>
              <div class="row"><button class="primary" type="submit">运行预筛</button></div>
              <div id="out-l0"></div>
            </form>
          </div>
          <div class="card" id="out-a"><p class="muted">提交结果将显示在这里。</p></div>`;
      },
      mount() {
        const formA = $("#form-a");
        const showNextStep = (next) => {
          if (!next) return "";
          return `<p>${badge(`下一步：${next.label}`, "ok")}
            <button type="button" class="linklike" data-route="${escapeHtml(next.route)}">带编号前往</button>
            <span class="muted">${escapeHtml(next.reason)}</span></p>
            ${next.blockers && next.blockers.length ? `<p class="muted">前置提醒：${next.blockers.map((b) => escapeHtml(b)).join("；")}</p>` : ""}`;
        };
        const bindNext = (box) => {
          const button = box.querySelector("[data-route]");
          if (button) button.addEventListener("click", () => { location.hash = `#${button.dataset.route}`; });
        };

        formA.addEventListener("submit", async (event) => {
          event.preventDefault();
          const form = new FormData(event.target);
          const box = $("#out-a");
          try {
            const res = await api("POST", "/hypothesis", Object.fromEntries(form));
            rememberClaim(res.hypothesis_id);
            const next = await api("GET", `/workflow/claim/${encodeURIComponent(res.hypothesis_id)}/next`).catch(() => null);
            box.innerHTML = `<h2>${badge("已提交 · HOLD", "warn")}</h2>
              <table><tr><th>主张编号</th><td class="mono">${res.hypothesis_id}</td></tr>
              <tr><th>通道</th><td>${badge(res.channel)}</td></tr>
              <tr><th>当前状态</th><td>${badge(res.receipt_state)}</td></tr></table>
              ${showNextStep(next)}
              <p class="muted">编号已自动记住：去「L1 计算验证」等页面会自动带入。</p>`;
            $("#hint-a").textContent = res.hypothesis_id;
            bindNext(box);
          } catch (error) {
            fail(box, error);
          }
        });

        // 一步完成"提交 + L0 预筛"，并直接给出下一步入口（旧路径需要两次请求 + 手工搬运编号）
        $("#btn-submit-screen").addEventListener("click", async () => {
          const data = new FormData(formA);
          const box = $("#out-a");
          try {
            const res = await api("POST", "/workflow/hypothesis-and-screen", {
              hypothesis: {
                submitter_id: data.get("submitter_id"),
                natural_language: data.get("natural_language"),
                structured_claim: data.get("structured_claim"),
                domain_tag: data.get("domain_tag"),
              },
              screening: {
                message: String(data.get("natural_language") || ""),
                claim_strength: "proof",
                evidence_strength: "suggestion",
              },
            });
            rememberClaim(res.hypothesis_id);
            const p = res.l0_preview;
            box.innerHTML = `<h2>${badge("已提交并完成预筛", "ok")}</h2>
              <table>
                <tr><th>主张编号</th><td class="mono">${escapeHtml(res.hypothesis_id)}</td></tr>
                <tr><th>通道</th><td>${badge(res.channel)}</td></tr>
                <tr><th>L0 完整性</th><td>${p ? badge(p.completeness, p.completeness === "complete" ? "ok" : "bad") : "未执行"}</td></tr>
                <tr><th>断链引用</th><td>${p && p.broken_references.length ? p.broken_references.map((r) => badge(r, "bad")).join(" ") : "无"}</td></tr>
                <tr><th>建议表述</th><td>${p && p.suggested_wording ? escapeHtml(p.suggested_wording) : "表述强度与证据匹配"}</td></tr>
              </table>
              ${showNextStep(res.next_step)}`;
            $("#hint-a").textContent = res.hypothesis_id;
            bindNext(box);
          } catch (error) {
            fail(box, error);
          }
        });

        // 键盘：Ctrl/Cmd + Enter 直接提交当前假设表单
        formA.addEventListener("keydown", (event) => {
          if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
            event.preventDefault();
            formA.requestSubmit();
          }
        });

        $("#form-l0").addEventListener("submit", async (event) => {
          event.preventDefault();
          const form = new FormData(event.target);
          const refs = String(form.get("references") || "").split(",").map((s) => s.trim()).filter(Boolean);
          try {
            const res = await api("POST", "/hypothesis/conversational", {
              submitter_id: "provider-1",
              message: form.get("message"),
              references: refs,
              claim_strength: form.get("claim_strength"),
              evidence_strength: form.get("evidence_strength"),
            });
            const p = res.l0_preview;
            $("#out-l0").innerHTML = `<table>
              <tr><th>完整性</th><td>${badge(p.completeness, p.completeness === "complete" ? "ok" : "bad")}</td></tr>
              <tr><th>断链引用</th><td>${p.broken_references.length ? p.broken_references.map((r) => badge(r, "bad")).join(" ") : "无"}</td></tr>
              <tr><th>无可定位支撑</th><td>${p.broken_points.length ? p.broken_points.join("、") : "无"}</td></tr>
              <tr><th>建议表述</th><td>${p.suggested_wording ? escapeHtml(p.suggested_wording) : "表述强度与证据匹配"}</td></tr>
              ${p.hold_reason ? `<tr><th>保留原因</th><td>${escapeHtml(p.hold_reason)}</td></tr>` : ""}
            </table>`;
          } catch (error) {
            fail($("#out-l0"), error);
          }
        });
      },
    },

    "/l1": {
      title: "L1 计算验证",
      hint: "真实执行产物包；无产物包时任务明确失败，不产生任何证据",
      render() {
        return `
          <div class="grid two">
            <form class="card" id="form-l1">
              <h2>提交验证任务</h2>
              <p class="lead">需要先构建产物包。任务状态会实时轮询，直到成功或失败。</p>
              <label>主张编号<input name="claim_id" required placeholder="提交假设后获得"></label>
              <label>产物包引用<input name="artifact_ref" placeholder="sha256:...（在复现页构建）"></label>
              <label>验证预算<input name="budget" value="30s"></label>
              <div class="row"><button class="primary" type="submit">执行</button><span id="l1-status" class="muted"></span></div>
              <ol class="steps" id="l1-steps"><li>queued</li><li>running</li><li>done</li></ol>
            </form>
            <div class="card" id="out-l1"><p class="muted">任务详情将显示在这里。</p></div>
          </div>`;
      },
      mount() {
        prefillClaim(document.querySelector('#form-l1 input[name="claim_id"]'));
        $("#form-l1").addEventListener("submit", async (event) => {
          event.preventDefault();
          const form = new FormData(event.target);
          const box = $("#out-l1");
          try {
            const res = await api("POST", "/verify/compute", {
              claim_id: form.get("claim_id"),
              artifact_ref: form.get("artifact_ref") || undefined,
              budget: form.get("budget") || undefined,
            });
            paintJob(res, box);
            pollJob(res.verify_job_id, box);
          } catch (error) {
            fail(box, error);
          }
        });
      },
    },

    "/c": {
      title: "复现确认",
      hint: "构建产物包 → 真实沙箱执行 → 哈希比对，不一致即触发异常标注",
      render() {
        return `
          <form class="card" id="form-artifact">
            <h2>构建可复现产物包</h2>
            <p class="lead">五要素缺一不可：代码引用、环境锁定、一键入口、输入哈希、验证预算。</p>
            <div class="grid two">
              <label>主张编号<input name="claim_id" required></label>
              <label>代码引用（沙箱内相对路径）<input name="code_ref" value="main.js" required></label>
              <label>环境锁定<input name="env_lock" value="node-22-lock" required></label>
              <label>一键入口<input name="one_click_entry" value="node main.js" required></label>
              <label>输入哈希<input name="input_hash" value="sha256:input" required></label>
              <label>验证预算<input name="budget" value="30s" required></label>
            </div>
            <div class="row"><button class="primary" type="submit">构建</button><span id="artifact-ref" class="mono muted"></span></div>
          </form>

          <form class="card" id="form-reproduce">
            <h2>独立复现</h2>
            <p class="lead">复现者与构建者分离；输出哈希不一致将标记异常。</p>
            <div class="grid two">
              <label>主张编号<input name="claim_id" required></label>
              <label>产物包引用<input name="artifact_ref" required></label>
              <label>复现者 ID<input name="reproducer_id" value="reproducer-1" required></label>
            </div>
            <div class="row"><button class="primary" type="submit">执行复现</button></div>
            <div id="out-reproduce"></div>
          </form>`;
      },
      mount() {
        document.querySelectorAll('#form-artifact input[name="claim_id"], #form-reproduce input[name="claim_id"]').forEach(prefillClaim);
        $("#form-artifact").addEventListener("submit", async (event) => {
          event.preventDefault();
          const form = new FormData(event.target);
          try {
            const res = await api("POST", "/artifact/build", Object.fromEntries(form));
            $("#artifact-ref").textContent = res.artifact_ref;
            $("#form-reproduce").querySelector('[name="artifact_ref"]').value = res.artifact_ref;
            $("#form-reproduce").querySelector('[name="claim_id"]').value = form.get("claim_id");
            toast("产物包已构建");
          } catch (error) {
            toast(explain(error).head, true);
          }
        });

        $("#form-reproduce").addEventListener("submit", async (event) => {
          event.preventDefault();
          const form = new FormData(event.target);
          const box = $("#out-reproduce");
          try {
            const res = await api("POST", "/reproduce", Object.fromEntries(form));
            box.innerHTML = `<table>
              <tr><th>判定</th><td>${res.consistent ? badge("一致", "ok") : badge("不一致 · 已标记异常", "bad")}</td></tr>
              <tr><th>声明哈希</th><td class="mono">${escapeHtml(res.declaredHash || "-")}</td></tr>
              <tr><th>复算哈希</th><td class="mono">${escapeHtml(res.recomputedHash || "-")}</td></tr>
              <tr><th>产物包</th><td class="mono">${escapeHtml(res.artifactRef)}</td></tr>
            </table>`;
          } catch (error) {
            fail(box, error);
          }
        });
      },
    },

    "/d": {
      title: "导师复核",
      hint: "配方驱动复核；不通过自动退回并给出补充路径，签核必须绑定真实复核事件",
      render() {
        return `
          <div class="grid two">
            <form class="card" id="form-review">
              <h2>单条复核</h2>
              <p class="lead">复核依据来自账本，不采信请求体自报的“已复现/已审计”。</p>
              <label>主张编号<input name="claim_id" required></label>
              <label>领域
                <select name="domain">
                  <option value="general">通用</option><option value="material">材料</option>
                  <option value="medical">医药</option><option value="fusion">聚变</option>
                </select>
              </label>
              <div class="row"><button class="primary" type="submit">开始复核</button></div>
              <div id="out-review"></div>
            </form>

            <form class="card" id="form-signoff">
              <h2>最终签核（SIGNED）</h2>
              <p class="lead">需 Receipt 已 ALLOW、本主张本导师的复核事件，以及另一位导师对当前产物版本提交的 ≥70 分人审评分。</p>
              <label>主张编号<input name="claim_id" required></label>
              <label>复核事件 ID<input name="review_event_id" required></label>
              <label>具名签核引用<input name="human_signoff_ref" required></label>
              <div class="row"><button class="primary" type="submit">签核</button></div>
              <div id="out-signoff"></div>
            </form>
          </div>

          <form class="card" id="form-quality">
            <h2>质量追溯</h2>
            <div class="row">
              <input name="claim_id" placeholder="主张编号" style="max-width:340px" required>
              <button type="submit">查询</button>
            </div>
            <div id="out-quality"></div>
          </form>

          <form class="card" id="form-content-review">
            <h2>内容质量审核（三层）</h2>
            <p class="lead">规则 → 交叉核查 → 人审量表。自动两层只给建议分，评分必须由导师具名提交并留痕。</p>
            <div class="grid two">
              <label>主张编号<input name="claim_id" required></label>
              <label>内容类型
                <select name="kind">
                  <option value="research_memo">研究备忘</option>
                  <option value="backtest_report">回测报告</option>
                  <option value="agent_bundle">多 Agent 产物</option>
                  <option value="signoff_draft">签核稿</option>
                </select>
              </label>
            </div>
            <label>产物版本（自动审核后带入）<input name="artifact_version" required placeholder="账本中的 artifactRef / bundleId"></label>
            <label>待审内容<textarea name="text" rows="6" required placeholder="粘贴研究备忘 / 回测报告 / 产物包全文"></textarea></label>
            <div class="row"><button type="button" id="btn-auto-review">运行自动审核（规则 + 交叉核查）</button></div>
            <div id="out-auto-review"></div>
            <div class="grid two">
              <label>证据充分性（0–4）<input name="evidence_sufficiency" type="number" min="0" max="4" step="1" value="3" required></label>
              <label>方法严谨性（0–4）<input name="method_rigor" type="number" min="0" max="4" step="1" value="3" required></label>
              <label>表述准确性（0–4）<input name="wording_accuracy" type="number" min="0" max="4" step="1" value="3" required></label>
              <label>可复现性（0–4）<input name="reproducibility" type="number" min="0" max="4" step="1" value="2" required></label>
              <label>风险披露（0–4）<input name="risk_disclosure" type="number" min="0" max="4" step="1" value="3" required></label>
            </div>
            <div class="row">
              <input name="note" placeholder="评语（可选）" style="max-width:420px">
              <button type="button" id="btn-score-review">提交人审评分</button>
            </div>
            <div id="out-score-review"></div>
            <h3 style="margin:18px 0 6px">抽检一致性（双评）</h3>
            <p class="lead">留空主张清单即按时间窗与领域自动构建抽样框；分层抽取，只有两位导师对当前产物版本都评过的样本计入。</p>
            <div class="row">
              <input name="sampling_claims" placeholder="主张编号（逗号分隔；留空=自动抽样框）" style="max-width:380px">
              <input name="sampling_reviewer_a" placeholder="评分者 A" style="max-width:170px">
              <input name="sampling_reviewer_b" placeholder="评分者 B" style="max-width:170px">
            </div>
            <div class="row">
              <input name="sampling_from" placeholder="起始时间（ISO，可选）" style="max-width:210px">
              <input name="sampling_to" placeholder="结束时间（ISO，可选）" style="max-width:210px">
              <input name="sampling_domains" placeholder="领域标签，逗号分隔（可选）" style="max-width:250px">
            </div>
            <div class="row">
              <input name="sampling_ratio" type="number" min="0.01" max="1" step="0.01" value="1" title="抽样比例" style="max-width:110px">
              <input name="sampling_min" type="number" min="1" max="200" step="1" value="2" title="最小完整样本量" style="max-width:110px">
              <input name="sampling_per_stratum" type="number" min="0" max="50" step="1" value="1" title="每层最小样本数" style="max-width:110px">
              <input name="sampling_seed" placeholder="种子（可选，用于复算）" style="max-width:240px">
              <button type="button" id="btn-sampling">计算一致性</button>
            </div>
            <div id="out-sampling"></div>
          </form>

          <form class="card" id="form-export">
            <h2>成果导出（硬门禁）</h2>
            <p class="lead">需已完成 L2 签核、当前产物版本有 ≥70 分且非本人提交的评分、并存在人类贡献锚点；每次导出写 export_granted 留痕。</p>
            <div class="row">
              <input name="claim_id" required placeholder="主张编号">
              <button type="button" id="btn-export">生成导出包</button>
            </div>
            <div id="out-export"></div>
          </form>`;
      },
      mount() {
        prefillClaim(document.querySelector('#form-export input[name="claim_id"]'));
        $("#form-review").addEventListener("submit", async (event) => {
          event.preventDefault();
          const form = new FormData(event.target);
          const box = $("#out-review");
          try {
            const res = await api("POST", "/l2/review", Object.fromEntries(form));
            box.innerHTML = `<table>
              <tr><th>结论</th><td>${res.passed ? badge("通过 · 待签核", "ok") : badge("退回", "bad")}</td></tr>
              <tr><th>配方</th><td class="mono">${escapeHtml(res.recipe_id)} v${res.recipe_version}${res.fallback_used ? "（内置基线）" : ""}</td></tr>
              <tr><th>复核事件</th><td class="mono">${escapeHtml(res.review_event_id)}</td></tr>
              <tr><th>耗时</th><td>${res.elapsed_ms} ms</td></tr>
            </table>
            ${res.retreat_reason ? `<p class="lead">退回原因：${escapeHtml(res.retreat_reason.supplementPath || "")}</p>` : ""}
            <table><tbody>${(res.results || []).map((r) => `<tr><td class="mono">${escapeHtml(r.checkId)}</td><td>${r.passed ? badge("通过", "ok") : badge("未通过", "bad")}</td><td class="muted">${escapeHtml(r.basisRef || "")}</td></tr>`).join("")}</tbody></table>`;
            $("#form-signoff").querySelector('[name="claim_id"]').value = form.get("claim_id");
            $("#form-signoff").querySelector('[name="review_event_id"]').value = res.review_event_id || "";
          } catch (error) {
            fail(box, error);
          }
        });

        $("#form-signoff").addEventListener("submit", async (event) => {
          event.preventDefault();
          const form = new FormData(event.target);
          try {
            const res = await api("POST", "/l2/signoff", Object.fromEntries(form));
            $("#out-signoff").innerHTML = `<p>${badge("SIGNED", "ok")} 记录 ${escapeHtml(res.record_id)}</p>
              <p class="muted mono">账本事件 ${escapeHtml(res.ledger_event_id || "")}</p>`;
          } catch (error) {
            fail($("#out-signoff"), error);
          }
        });

        $("#form-content-review").addEventListener("submit", (event) => event.preventDefault());

        $("#btn-auto-review").addEventListener("click", async () => {
          const data = new FormData($("#form-content-review"));
          const box = $("#out-auto-review");
          try {
            const res = await api("POST", "/review/content/audit", {
              claim_id: data.get("claim_id"),
              kind: data.get("kind"),
              text: data.get("text"),
            });
            $("#form-content-review").querySelector('[name="artifact_version"]').value = res.artifact_version || "";
            const rows = [
              ...res.rules.findings.map((f) => `<tr><td>规则</td><td>${badge(f.severity, f.severity === "blocker" ? "bad" : "warn")}</td><td>${escapeHtml(f.message)}</td></tr>`),
              ...res.cross_check.findings.map((f) => `<tr><td>交叉核查</td><td>${badge(f.severity, f.severity === "blocker" ? "bad" : "warn")}</td><td>${escapeHtml(f.message)}</td></tr>`),
            ].join("");
            box.innerHTML = `<table>
              <tr><th>规则层</th><td>${res.rules.passed ? badge("通过", "ok") : badge("未通过", "bad")} · ${res.rules.score} 分</td></tr>
              <tr><th>交叉核查</th><td>${res.cross_check.passed ? badge("通过", "ok") : badge("未通过", "bad")} · ${res.cross_check.score} 分（核对 ${res.cross_check.checked_numbers} 个数字）</td></tr>
              <tr><th>建议分</th><td>${res.auto_score}</td></tr>
              <tr><th>人工</th><td>${badge("必须人审", "warn")}</td></tr>
            </table>
            ${rows ? `<table><thead><tr><th>层</th><th>级别</th><th>说明</th></tr></thead><tbody>${rows}</tbody></table>` : `<p class="muted">两层均无问题项。</p>`}`;
          } catch (error) {
            fail(box, error);
          }
        });

        $("#btn-score-review").addEventListener("click", async () => {
          const data = new FormData($("#form-content-review"));
          const box = $("#out-score-review");
          const scores = {
            evidence_sufficiency: Number(data.get("evidence_sufficiency")),
            method_rigor: Number(data.get("method_rigor")),
            wording_accuracy: Number(data.get("wording_accuracy")),
            reproducibility: Number(data.get("reproducibility")),
            risk_disclosure: Number(data.get("risk_disclosure")),
          };
          try {
            const res = await api("POST", "/review/content/score", {
              claim_id: data.get("claim_id"),
              kind: data.get("kind"),
              artifact_version: data.get("artifact_version"),
              scores,
              note: data.get("note") || undefined,
            });
            box.innerHTML = `<p>${badge(`${res.grade} 级 · ${res.weighted} 分`, res.weighted >= 70 ? "ok" : "warn")}
              评分人 <span class="mono">${escapeHtml(res.reviewer)}</span> · 版本 <span class="mono">${escapeHtml(res.artifact_version)}</span> · Receipt 保持 ${badge(res.receipt_state)}</p>
              <p class="muted mono">账本事件 ${escapeHtml(res.event_id)}</p>`;
          } catch (error) {
            fail(box, error);
          }
        });

        $("#btn-sampling").addEventListener("click", async () => {
          const data = new FormData($("#form-content-review"));
          const box = $("#out-sampling");
          const claimIds = String(data.get("sampling_claims") || "").split(",").map((s) => s.trim()).filter(Boolean);
          const domains = String(data.get("sampling_domains") || "").split(",").map((s) => s.trim()).filter(Boolean);
          try {
            const res = await api("POST", "/review/content/sampling/report", {
              ...(claimIds.length
                ? { claim_ids: claimIds }
                : {
                    frame: {
                      from: String(data.get("sampling_from") || "") || undefined,
                      to: String(data.get("sampling_to") || "") || undefined,
                      domain_tags: domains.length ? domains : undefined,
                    },
                  }),
              reviewers: [String(data.get("sampling_reviewer_a") || ""), String(data.get("sampling_reviewer_b") || "")],
              sample_ratio: Number(data.get("sampling_ratio") || 1),
              min_samples: Number(data.get("sampling_min") || 2),
              min_per_stratum: Number(data.get("sampling_per_stratum") || 0),
              seed: String(data.get("sampling_seed") || "") || undefined,
            });
            const report = res.report;
            const strataLine = res.sampling.strata.length
              ? res.sampling.strata.map((s) => `${escapeHtml(s.domain)} ${s.selected_claim_ids.length}/${s.size}`).join(" · ")
              : "无";
            box.innerHTML = `<table>
              <tr><th>随机计划</th><td>抽样框 ${res.sampling.frame_size} → 计划 ${res.sampling.target_size} · 比例 ${res.sampling.sample_ratio} · 每层至少 ${res.sampling.min_per_stratum}</td></tr>
              <tr><th>分层结果</th><td>${strataLine}</td></tr>
              <tr><th>样本覆盖</th><td>${res.coverage.submitted}/${res.coverage.required} · 完整配对 ${res.coverage.complete_pairs}/${res.sampling.min_samples} · 旧版本 ${res.coverage.stale}</td></tr>
              <tr><th>加权 kappa</th><td>${report ? report.weighted_kappa : "样本不足"}</td></tr>
              <tr><th>一致率</th><td>${report ? report.exact_agreement : "-"}</td></tr>
              <tr><th>样本量</th><td>${badge(res.sample_size_sufficient ? "达到最小样本量" : "低于最小样本量", res.sample_size_sufficient ? "ok" : "bad")}</td></tr>
              <tr><th>结论</th><td>${badge(res.passed ? "达标（≥0.8）" : "未达标", res.passed ? "ok" : "bad")}</td></tr>
            </table>
            <p class="muted mono">种子 ${escapeHtml(res.sampling.seed)} · 选中 ${res.sampling.selected_claim_ids.map((id) => escapeHtml(id)).join("、") || "无"}</p>
            ${res.missing.length ? `<p class="muted">缺失/失效：${res.missing.map((m) => `${escapeHtml(m.claim_id)} ${m.missing_reviewers.length ? `缺 ${m.missing_reviewers.map(escapeHtml).join("、")}` : ""}${m.stale_reviewers.length ? ` 旧版本 ${m.stale_reviewers.map(escapeHtml).join("、")}` : ""}`).join("；")}</p>` : ""}`;
          } catch (error) {
            fail(box, error);
          }
        });

        $("#btn-export").addEventListener("click", async () => {
          const data = new FormData($("#form-export"));
          const box = $("#out-export");
          const claimId = String(data.get("claim_id") || "").trim();
          try {
            const res = await api("POST", `/export/claim/${encodeURIComponent(claimId)}`);
            const m = res.manifest;
            box.innerHTML = `<p>${badge("导出包已生成", "ok")} <span class="mono">${escapeHtml(res.manifest_hash)}</span></p>
              <table>
                <tr><th>主张 / 版本</th><td class="mono">${escapeHtml(m.claim_id)} · ${escapeHtml(m.artifact_version)}</td></tr>
                <tr><th>评分</th><td>${escapeHtml(m.content_review.reviewer)} · ${m.content_review.weighted} 分 · ${escapeHtml(m.content_review.grade)} 级</td></tr>
                <tr><th>人类锚点</th><td>${m.human_anchor.count} 条（${m.human_anchor.contributors.map(escapeHtml).join("、")}）</td></tr>
                <tr><th>Receipt</th><td>${badge(m.receipt_state)} · 状态 ${escapeHtml(m.status_label)}</td></tr>
              </table>
              <p class="muted">${escapeHtml(m.disclaimer)}</p>
              <p class="muted mono">留痕事件 ${escapeHtml(res.event_id)}</p>`;
          } catch (error) {
            fail(box, error);
          }
        });

        $("#form-quality").addEventListener("submit", async (event) => {
          event.preventDefault();
          const claimId = new FormData(event.target).get("claim_id");
          const box = $("#out-quality");
          try {
            const records = await api("GET", `/l2/quality/${encodeURIComponent(claimId)}`);
            box.innerHTML = records.length
              ? `<table><thead><tr><th>结论</th><th>导师</th><th>配方</th><th>签核引用</th></tr></thead><tbody>${records
                  .map((r) => `<tr><td>${badge(r.conclusion, r.conclusion === "SIGNED" ? "ok" : "warn")}</td><td class="mono">${escapeHtml(r.mentor_id)}</td><td class="mono">${escapeHtml(r.recipe_id)} v${r.recipe_version}</td><td class="mono">${escapeHtml(r.human_signoff_ref || "-")}</td></tr>`)
                  .join("")}</tbody></table>`
              : `<div class="empty">该主张暂无质量记录</div>`;
          } catch (error) {
            fail(box, error);
          }
        });
      },
    },

    "/b": {
      title: "微验证与阴性标注",
      hint: "标注用于阴性知识库；未回应既有失败记录会在锦标赛中降级",
      render() {
        return `
          <div class="grid two">
            <form class="card" id="form-micro">
              <h2>微任务标注</h2>
              <label>任务编号<input name="task_id" value="task-1" required></label>
              <label>你的判断<input name="label" placeholder="支持 / 反驳 / uncertain" required></label>
              <div class="row"><button class="primary" type="submit">提交</button></div>
              <div id="out-micro"></div>
            </form>

            <form class="card" id="form-nk">
              <h2>阴性知识标注</h2>
              <label>失败类别
                <select name="failure_class">
                  <option value="synthesis_infeasible">合成不可行</option>
                  <option value="characterization_failed">表征失败</option>
                  <option value="phase_misidentification">物相误判</option>
                  <option value="mechanism_not_causal">机制非因果</option>
                  <option value="model_artifact">模型伪影</option>
                  <option value="reproducibility_failure">不可复现</option>
                  <option value="negative_result">阴性结果</option>
                  <option value="boundary_condition">边界条件</option>
                  <option value="route_infeasible">路线不可行</option>
                </select>
              </label>
              <label>作用范围<input name="scope" value="material/catalyst" required></label>
              <label>证据引用<input name="evidence_ref" value="evidence:fragment:1" required></label>
              <label>可执行含义<textarea name="actionable_implication" required>该配体体系在含水条件下失活，后续路线需先做脱水验证</textarea></label>
              <label>领域标签<input name="domain_tag" value="material" required></label>
              <div class="row"><button class="primary" type="submit">记录失败</button></div>
              <div id="out-nk"></div>
            </form>
          </div>
          <div class="card"><h2>已有阴性知识</h2><div id="nk-list"><p class="muted">加载中…</p></div></div>`;
      },
      mount() {
        loadNegativeKnowledge();

        $("#form-micro").addEventListener("submit", async (event) => {
          event.preventDefault();
          const form = new FormData(event.target);
          try {
            const res = await api("POST", "/microtask/submit", {
              contributor_id: "annotator-1",
              task_id: form.get("task_id"),
              label: form.get("label"),
            });
            $("#out-micro").innerHTML = `<p>${res.consistent ? badge("与证据一致", "ok") : badge("与证据不一致", "bad")}</p>
              <p class="lead">${escapeHtml(res.feedback)}</p><p class="muted">下一题难度：${escapeHtml(res.next_difficulty)}</p>`;
          } catch (error) {
            fail($("#out-micro"), error);
          }
        });

        $("#form-nk").addEventListener("submit", async (event) => {
          event.preventDefault();
          const form = new FormData(event.target);
          try {
            const res = await api("POST", "/negative-knowledge", Object.fromEntries(form));
            $("#out-nk").innerHTML = `<p>${badge("已记录", "ok")} <span class="mono">${escapeHtml(res.id)}</span></p>`;
            loadNegativeKnowledge();
          } catch (error) {
            fail($("#out-nk"), error);
          }
        });
      },
    },

    "/trace": {
      title: "贡献轨迹",
      hint: "假设当前位置、标注被采纳情况、复现异常均来自账本投影",
      render() {
        return `<form class="card" id="form-trace">
          <h2>查询贡献者轨迹</h2>
          <div class="row"><input name="contributor_id" value="provider-1" style="max-width:320px" required><button class="primary" type="submit">查询</button></div>
          <div id="out-trace"></div>
        </form>`;
      },
      mount() {
        $("#form-trace").addEventListener("submit", async (event) => {
          event.preventDefault();
          const id = new FormData(event.target).get("contributor_id");
          const box = $("#out-trace");
          try {
            const res = await api("GET", `/contributor/${encodeURIComponent(id)}/trajectory`);
            box.innerHTML = (res.trajectory || []).length
              ? `<table><thead><tr><th>主张</th><th>阶段</th><th>时间</th></tr></thead><tbody>${res.trajectory
                  .map((t) => `<tr><td class="mono">${escapeHtml(t.claim_id || t.claimId || "-")}</td><td>${escapeHtml(t.stage || t.event_type || "-")}</td><td class="muted">${escapeHtml(t.occurred_at || t.created_at || "")}</td></tr>`)
                  .join("")}</tbody></table>`
              : `<div class="empty">该贡献者暂无轨迹事件（账本中尚无其参与记录）</div>`;
          } catch (error) {
            fail(box, error);
          }
        });
      },
    },

    "/gap": {
      title: "可验证性与证据缺口",
      hint: "裁决输入来自假设的真实领域与成熟度矩阵，不是常量",
      render() {
        return `<form class="card" id="form-gap">
          <h2>查询主张的验证边界</h2>
          <div class="row"><input name="claim_id" placeholder="主张编号" style="max-width:340px" required><button class="primary" type="submit">裁决</button></div>
          <div id="out-gap"></div>
        </form>`;
      },
      mount() {
        $("#form-gap").addEventListener("submit", async (event) => {
          event.preventDefault();
          const claimId = new FormData(event.target).get("claim_id");
          const box = $("#out-gap");
          try {
            const verdict = await api("GET", `/verifiability/${encodeURIComponent(claimId)}`);
            box.innerHTML = `<table>
              <tr><th>裁决</th><td>${badge(verdict.verdict, verdict.verdict === "verifiable" ? "ok" : "warn")}</td></tr>
              <tr><th>通道</th><td>${badge(verdict.channel)}</td></tr>
              <tr><th>验证器存在性</th><td>${escapeHtml(verdict.bases.verifierExistence)}</td></tr>
              <tr><th>判别力</th><td>${escapeHtml(verdict.bases.discriminativePower)}</td></tr>
              <tr><th>预算声明</th><td>${escapeHtml(verdict.bases.budgetDeclarability)}</td></tr>
              ${verdict.evidence_gap ? `<tr><th>缺口</th><td class="mono">${escapeHtml(JSON.stringify(verdict.evidence_gap))}</td></tr>` : ""}
            </table>`;
          } catch (error) {
            fail(box, error);
          }
        });
      },
    },

    "/campaigns": {
      title: "科研闭环",
      render() {
        return `
          <form class="card" id="form-campaign">
            <h2>创建科研闭环</h2>
            <p class="lead">假设 → 候选 → 验证 → 失败回流。候选数不等于成果：登记为已验证的主张必须能回溯到账本。</p>
            <div class="row">
              <input name="title" required placeholder="闭环标题，如：某类材料筛选">
              <input name="domain_tag" required placeholder="领域标签，如 material">
            </div>
            <textarea name="objective" rows="2" required placeholder="研究目标（要发现什么、如何判定成立）"></textarea>
            <button type="submit">创建闭环</button>
            <div id="out-campaign"></div>
          </form>
          <form class="card" id="form-round">
            <h2>登记回合</h2>
            <input name="campaign_id" required placeholder="闭环编号">
            <div class="row"><input name="started_at" type="date" required><input name="ended_at" type="date" required></div>
            <div class="row">
              <input name="candidates" type="number" min="0" required placeholder="候选数">
              <input name="validated" type="number" min="0" required placeholder="已验证数">
              <input name="cost_units" type="number" min="0" step="0.01" required placeholder="成本单位">
            </div>
            <input name="failure_classes" placeholder='失败分类 JSON，如 {"evidence_insufficient":2}'>
            <input name="validated_claim_ids" placeholder="已验证主张编号，逗号分隔（可选，但填写后才可回溯）">
            <button type="submit">结算回合并计算 KPI</button>
          </form>
          <div class="card" id="campaign-report"><p class="muted">创建闭环或结算回合后，这里显示 KPI 与回流重点。</p></div>`;
      },
      mount() {
        const LAST_CAMPAIGN = "rq_last_campaign";
        const reportBox = $("#campaign-report");
        const render = (report) => {
          const t = report.totals;
          const fmt = (value, digits = 3) => (value === null || value === undefined ? "—" : Number(value.toFixed(digits)));
          reportBox.innerHTML = `<h2>闭环 KPI</h2>
            <table>
              <tr><th>回合 / 候选 / 已验证</th><td>${t.rounds} / ${t.candidates} / ${t.validated}</td></tr>
              <tr><th>命中率</th><td>${t.hitRate === null ? "—" : (t.hitRate * 100).toFixed(1) + "%"}</td></tr>
              <tr><th>单位验证成本</th><td>${fmt(t.costPerValidated)}</td></tr>
              <tr><th>单位时间发现数</th><td>${fmt(t.validatedPerDay)} / 天（跨度 ${t.days} 天）</td></tr>
            </table>
            <table><tr><th>回合</th><th>候选</th><th>验证</th><th>命中率</th><th>成本/验证</th><th>回溯</th></tr>
              ${report.rounds.map((r) => `<tr><td>${r.index}</td><td>${r.candidates}</td><td>${r.validated}</td><td>${r.hitRate === null ? "—" : (r.hitRate * 100).toFixed(1) + "%"}</td><td>${fmt(r.costPerValidated)}</td><td>${r.validatedEvidence === "ledger_linked" ? badge("可回溯", "ok") : badge("仅登记", "warn")}</td></tr>`).join("")}
            </table>
            <p><strong>下一回合重点：</strong>${escapeHtml(report.nextFocus)}</p>
            <p class="muted">${escapeHtml(report.evidenceNote)}</p>`;
        };
        const load = async (campaignId) => {
          try {
            render(await api("GET", `/campaigns/${encodeURIComponent(campaignId)}`));
          } catch (error) {
            fail(reportBox, error);
          }
        };
        const lastCampaign = localStorage.getItem(LAST_CAMPAIGN);
        if (lastCampaign) {
          $("#form-round").querySelector('[name="campaign_id"]').value = lastCampaign;
          load(lastCampaign);
        }

        $("#form-campaign").addEventListener("submit", async (event) => {
          event.preventDefault();
          const data = new FormData(event.target);
          try {
            const res = await api("POST", "/campaigns", {
              title: data.get("title"),
              objective: data.get("objective"),
              domain_tag: data.get("domain_tag"),
            });
            localStorage.setItem(LAST_CAMPAIGN, res.campaign_id);
            $("#form-round").querySelector('[name="campaign_id"]').value = res.campaign_id;
            $("#out-campaign").innerHTML = `<p>${badge("闭环已创建", "ok")} <span class="mono">${escapeHtml(res.campaign_id)}</span></p>`;
            await load(res.campaign_id);
          } catch (error) {
            fail($("#out-campaign"), error);
          }
        });

        $("#form-round").addEventListener("submit", async (event) => {
          event.preventDefault();
          const data = new FormData(event.target);
          const campaignId = String(data.get("campaign_id") || "").trim();
          let failureClasses = {};
          const rawFailure = String(data.get("failure_classes") || "").trim();
          if (rawFailure) {
            try {
              failureClasses = JSON.parse(rawFailure);
            } catch {
              fail(reportBox, new Error("失败分类必须是合法 JSON，例如 {\"evidence_insufficient\":2}"));
              return;
            }
          }
          const ids = String(data.get("validated_claim_ids") || "").split(/[,，\s]+/).filter(Boolean);
          try {
            const res = await api("POST", `/campaigns/${encodeURIComponent(campaignId)}/rounds`, {
              started_at: data.get("started_at"),
              ended_at: data.get("ended_at"),
              candidates: Number(data.get("candidates")),
              validated: Number(data.get("validated")),
              cost_units: Number(data.get("cost_units")),
              failure_classes: failureClasses,
              ...(ids.length ? { validated_claim_ids: ids } : {}),
            });
            localStorage.setItem(LAST_CAMPAIGN, campaignId);
            render(res.report);
          } catch (error) {
            fail(reportBox, error);
          }
        });
      },
    },
    "/translate": {
      title: "成果转化",
      hint: "产出始终是 draft_for_human_review；无人类锚点或核心章节含 AI 正文即阻断",
      render() {
        return `<div class="grid two">
          <form class="card" id="form-patent">
            <h2>专利工作稿</h2>
            <p class="lead">请求体按契约提交；任何缺少交底或披露的请求会被拒绝。此外，当前产物版本必须有 ≥70 分且非本人提交的人审评分（可在「导师复核」页完成）。</p>
            <label>请求 JSON<textarea name="payload" rows="12" class="mono">{
  "claim_id": "c1",
  "inventor_ids": ["inventor-1"],
  "technical_disclosure": {
    "disclosure_id": "td1", "claim_id": "c1",
    "technical_field": "催化材料", "technical_problem": "活性不足",
    "core_structure_or_steps": "L 配体配位", "cooperation_relation": "配体-金属协同",
    "technical_effect": "转化率提升", "confirmation_status": "confirmed",
    "ai_model_required_fields": { "necessary_modules_and_layers": "无", "training_steps_and_params": "无" }
  },
  "features": [{ "claim_feature_id": "f1" }],
  "disclosure": {
    "statement_id": "ds1", "user": "inventor-1", "tool_name": "RQ", "tool_version": "6.0",
    "time_range": "2026-12", "prompt_summary": "草拟", "participation_sections": ["说明书"],
    "responsibility_statement": "发明人承担全部责任", "draft_hash_binding": "sha256:d", "version": 1
  }
}</textarea></label>
            <div class="row"><button class="primary" type="submit">生成工作稿</button></div>
            <div id="out-patent"></div>
          </form>

          <form class="card" id="form-compliance">
            <h2>合规状态</h2>
            <p class="lead">只回放生成时真实计算的报告，缺失即 404。</p>
            <div class="row"><input name="draft_id" placeholder="工作稿 ID" style="max-width:300px" required><button type="submit">查询</button></div>
            <div id="out-compliance"></div>
          </form>
        </div>`;
      },
      mount() {
        $("#form-patent").addEventListener("submit", async (event) => {
          event.preventDefault();
          const box = $("#out-patent");
          let payload;
          try {
            payload = JSON.parse(new FormData(event.target).get("payload"));
          } catch {
            box.innerHTML = `<p class="error">JSON 格式不合法，请检查括号与引号。</p>`;
            return;
          }
          try {
            const res = await api("POST", "/translate/patent", payload);
            box.innerHTML = `<p>${badge(res.draft.status_label, "warn")} <span class="mono">${escapeHtml(res.draft.draft_id)}</span></p>
              <table>
                <tr><th>无人类锚点</th><td>${res.compliance_report.no_human_anchor_found.count}</td></tr>
                <tr><th>AI 建议未核实</th><td>${res.compliance_report.ai_suggested_unverified.count}</td></tr>
                <tr><th>披露完整度</th><td>${res.compliance_report.disclosure_completeness}%</td></tr>
                <tr><th>评分门禁</th><td>${escapeHtml(res.content_gate.reviewer)} · ${res.content_gate.weighted} 分 · ${escapeHtml(res.content_gate.grade)} 级<br><span class="mono muted">${escapeHtml(res.content_gate.artifact_version)}</span></td></tr>
              </table>
              ${(res.blocking_notices || []).map((n) => `<p class="error">${escapeHtml(n.action)}</p>`).join("")}`;
            $("#form-compliance").querySelector('[name="draft_id"]').value = res.draft.draft_id;
          } catch (error) {
            fail(box, error);
          }
        });

        $("#form-compliance").addEventListener("submit", async (event) => {
          event.preventDefault();
          const draftId = new FormData(event.target).get("draft_id");
          try {
            out($("#out-compliance"), await api("GET", `/translate/compliance/${encodeURIComponent(draftId)}`));
          } catch (error) {
            fail($("#out-compliance"), error);
          }
        });
      },
    },
    "/global": {
      title: "法域与合规",
      hint: "跨境只出摘要；差距报告只认账本事实；删除以密钥销毁实现且不破坏链",
      render() {
        return `
          <div class="card">
            <h2>界面语言</h2>
            <p class="lead">只切换展示文案；封闭词汇的枚举值与账本哈希保持不变。</p>
            <div class="row">
              <select id="locale-select" style="max-width:220px">
                <option value="zh-CN"${state.locale === "zh-CN" ? " selected" : ""}>简体中文</option>
                <option value="en-US"${state.locale === "en-US" ? " selected" : ""}>English (US)</option>
              </select>
              <button id="locale-apply">应用</button>
            </div>
          </div>

          <div class="grid two">
            <form class="card" id="form-gap-report">
              <h2>合规差距报告</h2>
              <p class="lead">按法域列出必需附件与账本已满足项。</p>
              <label>法域
                <select name="code"><option value="CN">中国大陆</option><option value="EU">European Union</option><option value="US">United States</option></select>
              </label>
              <label>主张编号<input name="claim_id" required></label>
              <div class="row"><button class="primary" type="submit">生成报告</button></div>
              <div id="out-gap-report"></div>
            </form>

            <form class="card" id="form-digest">
              <h2>跨境摘要</h2>
              <p class="lead">输出主张引用与哈希摘要，原始载荷留在驻留区域。</p>
              <div class="row">
                <select name="from"><option value="CN">CN</option><option value="EU">EU</option><option value="US">US</option></select>
                <span class="muted">→</span>
                <select name="to"><option value="EU">EU</option><option value="CN">CN</option><option value="US">US</option></select>
              </div>
              <label>主张编号<input name="claim_id" required></label>
              <div class="row"><button class="primary" type="submit">生成摘要</button></div>
              <div id="out-digest"></div>
            </form>
          </div>

          <form class="card" id="form-erase">
            <h2>删除权（加密擦除）</h2>
            <p class="lead">销毁该主张的字段密钥：账本链保持完整，但数据不再可解密。需管理员角色。</p>
            <div class="row"><input name="claim_id" placeholder="主张编号" style="max-width:340px" required><button class="danger" type="submit">销毁密钥</button></div>
            <div id="out-erase"></div>
          </form>`;
      },
      mount() {
        $("#locale-apply").addEventListener("click", () => applyLocale($("#locale-select").value));

        $("#form-gap-report").addEventListener("submit", async (event) => {
          event.preventDefault();
          const form = new FormData(event.target);
          const box = $("#out-gap-report");
          try {
            const report = await api(
              "GET",
              `/gap-report/${encodeURIComponent(form.get("code"))}/${encodeURIComponent(form.get("claim_id"))}`,
            );
            box.innerHTML = `<p>${report.complete ? badge("合规项齐备", "ok") : badge(`缺口 ${report.gaps.length} 项`, "bad")} <span class="muted mono">${escapeHtml(report.profileVersion)}</span></p>
              <table>
                <tr><th>必需</th><td>${report.required.map((item) => badge(item)).join(" ")}</td></tr>
                <tr><th>已满足</th><td>${report.satisfied.length ? report.satisfied.map((item) => badge(item, "ok")).join(" ") : "无"}</td></tr>
                <tr><th>缺口</th><td>${report.gaps.length ? report.gaps.map((item) => badge(item, "bad")).join(" ") : "无"}</td></tr>
              </table>`;
          } catch (error) {
            fail(box, error);
          }
        });

        $("#form-digest").addEventListener("submit", async (event) => {
          event.preventDefault();
          const form = new FormData(event.target);
          const box = $("#out-digest");
          try {
            const res = await api("POST", "/residency/digest", {
              claim_id: form.get("claim_id"),
              from: form.get("from"),
              to: form.get("to"),
            });
            box.innerHTML = `<p>${res.allowed ? badge("允许出境（仅摘要）", "ok") : badge("拒绝", "bad")}</p>
              <p class="lead">${escapeHtml(res.reason)}</p>
              ${res.digest ? `<pre class="out">${escapeHtml(JSON.stringify(res.digest, null, 2))}</pre>` : ""}`;
          } catch (error) {
            fail(box, error);
          }
        });

        $("#form-erase").addEventListener("submit", async (event) => {
          event.preventDefault();
          const claimId = new FormData(event.target).get("claim_id");
          if (!window.confirm("确认销毁该主张的字段密钥？此操作不可逆，但账本链保持完整。")) return;
          const box = $("#out-erase");
          try {
            const res = await api("POST", `/erasure/${encodeURIComponent(claimId)}`);
            box.innerHTML = `<p>${badge("已销毁", "ok")} 账本校验：${res.chain_verified ? badge("通过", "ok") : badge("异常", "bad")}</p>
              <p class="muted">Receipt 保持 ${escapeHtml(res.receipt_state)}；载荷可读：${res.payload_readable ? "是" : "否"}</p>
              <p class="mono muted">墓碑 ${escapeHtml(res.ledger_event_id)}</p>`;
          } catch (error) {
            fail(box, error);
          }
        });
      },
    },

    "/agents": {
      title: "多 Agent 协作",
      hint: "问题分解 → 专职 Agent 分工 → 证据校验 → 文字 / 图 / 3D 产物；无账本锚点的结论一律剔除",
      render() {
        return `
          <div class="grid two">
            <form class="card" id="form-agents">
              <h2>向多 Agent 团队提问</h2>
              <p class="lead">4 个子任务：证据摘要 → 取证计划 / 可视化（并行）→ 证据校验。</p>
              <label>主张编号<input name="claim_id" required placeholder="提交假设后获得"></label>
              <label>问题<textarea name="question" required>这条主张下一步最该补什么证据？现在能不能签核？</textarea></label>
              <div class="row">
                <button type="button" id="btn-decompose">仅分解</button>
                <button class="primary" type="submit">运行并生成产物</button>
              </div>
              <div id="out-plan"></div>
            </form>
            <div class="card" id="out-agents"><p class="muted">产物将显示在这里。</p></div>
          </div>
          <div class="card" id="agent-artifacts" hidden></div>`;
      },
      mount() {
        const form = $("#form-agents");
        prefillClaim(form.querySelector('input[name="claim_id"]'));
        const readForm = () => {
          const data = new FormData(form);
          return {
            claim_id: String(data.get("claim_id") || "").trim(),
            question: String(data.get("question") || "").trim(),
          };
        };

        $("#btn-decompose").addEventListener("click", async () => {
          const payload = readForm();
          if (!payload.claim_id) {
            toast("请先填写主张编号", true);
            return;
          }
          try {
            const res = await api("POST", "/agents/decompose", payload);
            $("#out-plan").innerHTML = `<table>
              <tr><th>账本事件</th><td>${res.evidence_count} 条</td></tr>
              <tr><th>子任务</th><td>${res.subtasks.map((task) => badge(`${task.id} ${task.role}`)).join(" ")}</td></tr>
              <tr><th>并行波次</th><td>${res.parallel_groups.map((group, index) => `第 ${index + 1} 波：${group.join(" + ")}`).join("；")}</td></tr>
            </table>`;
          } catch (error) {
            fail($("#out-plan"), error);
          }
        });

        form.addEventListener("submit", async (event) => {
          event.preventDefault();
          const box = $("#out-agents");
          try {
            const res = await api("POST", "/agents/run", readForm());
            paintBundle(res, box);
          } catch (error) {
            fail(box, error);
          }
        });
      },
    },

    "/research": {
      title: "投研回测与准确性基准",
      hint: "数值结论必须与领域基准对照；回测先过数据质量门，报告含样本内外指标与偏差声明",
      render() {
        return `
          <div class="grid two">
            <div class="card">
              <h2>准确性基准（Q-01）</h2>
              <p class="lead">58 条可判定计算：期望值为离线固化的常量，运行时求解器走独立实现路径。</p>
              <div class="row">
                <select id="bench-category" style="max-width:220px">
                  <option value="">全部类别</option>
                  <option value="compounding">复利与贴现</option>
                  <option value="bond">债券</option>
                  <option value="portfolio">组合与风险</option>
                  <option value="performance">绩效</option>
                  <option value="option">期权</option>
                  <option value="trading">交易与成本</option>
                  <option value="valuation">估值</option>
                </select>
                <button class="primary" id="btn-bench-run">运行核验</button>
              </div>
              <div id="out-bench"></div>
            </div>

            <form class="card" id="form-accuracy">
              <h2>单值核验</h2>
              <p class="lead">把一条数值结论挂到基准上：越界即判失败；填写主张编号会写入账本留痕，但不改 Receipt。</p>
              <label>基准用例<input name="case_id" value="BM-01" required></label>
              <label>实际值<input name="actual_value" id="accuracy-value" required></label>
              <label>主张编号（可选）<input name="claim_id" placeholder="提交假设后获得"></label>
              <div class="row"><button class="primary" type="submit">核验</button><button type="button" id="btn-fill-expected">填入期望值</button></div>
              <div id="out-accuracy"></div>
            </form>
          </div>

          <form class="card" id="form-backtest">
            <h2>组合回测（Q-02）</h2>
            <p class="lead">请求 JSON：示例为合成序列（非真实行情）；净值非法、样本外不足等会被数据质量门直接阻断。</p>
            <label>回测请求<textarea name="payload" rows="14" class="mono" id="backtest-payload"></textarea></label>
            <div class="row">
              <button class="primary" type="submit">运行回测</button>
              <button type="button" id="btn-sample">恢复示例数据</button>
            </div>
            <div id="out-backtest"></div>
          </form>`;
      },
      mount() {
        prefillClaim(document.querySelector('#form-accuracy input[name="claim_id"]'));
        const payloadBox = $("#backtest-payload");
        payloadBox.value = JSON.stringify(sampleBacktestPayload(), null, 2);

        $("#btn-sample").addEventListener("click", () => {
          payloadBox.value = JSON.stringify(sampleBacktestPayload(), null, 2);
          toast("已恢复示例数据（合成序列，非真实行情）");
        });

        $("#btn-bench-run").addEventListener("click", async () => {
          const category = $("#bench-category").value;
          const box = $("#out-bench");
          box.innerHTML = `<p class="muted">核验中…</p>`;
          try {
            const report = await api("POST", "/accuracy/run", category ? { category } : {});
            paintBenchReport(report, box);
          } catch (error) {
            fail(box, error);
          }
        });

        $("#btn-fill-expected").addEventListener("click", () => {
          $("#accuracy-value").value = String(Number((10000 * 1.0725 ** 7).toFixed(6)));
          toast("已填入 BM-01 的期望值");
        });

        $("#form-accuracy").addEventListener("submit", async (event) => {
          event.preventDefault();
          const data = new FormData(event.target);
          const box = $("#out-accuracy");
          const payload = {
            case_id: String(data.get("case_id") || "").trim(),
            actual_value: Number(data.get("actual_value")),
            ...(String(data.get("claim_id") || "").trim() ? { claim_id: String(data.get("claim_id")).trim() } : {}),
          };
          try {
            const verdict = await api("POST", "/accuracy/check", payload);
            box.innerHTML = `<p>${badge(verdict.verdict === "within_tolerance" ? "容差内" : "超出容差", verdict.passed ? "ok" : "bad")} <span class="mono">${escapeHtml(verdict.caseId)}</span></p>
              <p class="lead">${escapeHtml(verdict.statement)}</p>
              <table>
                <tr><th>期望值</th><td>${verdict.expected ?? "-"}</td></tr>
                <tr><th>绝对偏差</th><td>${verdict.deviation}</td></tr>
                <tr><th>相对偏差</th><td>${verdict.relativeDeviation === null ? "不适用" : verdict.relativeDeviation.toExponential(3)}</td></tr>
                ${verdict.ledger_event_id ? `<tr><th>账本留痕</th><td class="mono">${escapeHtml(verdict.ledger_event_id)}</td></tr>` : ""}
              </table>`;
          } catch (error) {
            fail(box, error);
          }
        });

        $("#form-backtest").addEventListener("submit", async (event) => {
          event.preventDefault();
          const box = $("#out-backtest");
          let payload;
          try {
            payload = JSON.parse(payloadBox.value);
          } catch {
            box.innerHTML = `<p class="error">JSON 不合法，请检查括号与引号。</p>`;
            return;
          }
          try {
            const res = await api("POST", "/backtest/run", payload);
            paintBacktest(res, box);
          } catch (error) {
            fail(box, error);
          }
        });
      },
    },
  };

  if (window.createResearchViews) {
    Object.assign(VIEWS, window.createResearchViews({
      api, escapeHtml, badge, fail, toast, getToken: () => state.token,
    }));
  }

  if (window.createStarterViews) {
    Object.assign(VIEWS, window.createStarterViews({ api, escapeHtml, badge, fail, toast }));
  }
  if (window.createWorkbenchViews) {
    Object.assign(VIEWS, window.createWorkbenchViews({ api, escapeHtml, badge, fail, toast }));
  }

  if (window.createAssistantViews) {
    Object.assign(VIEWS, window.createAssistantViews({ api, escapeHtml, badge, fail, toast }));
  }

  if (window.createDataViews) {
    Object.assign(VIEWS, window.createDataViews({ api, escapeHtml, badge, fail, toast }));
  }

  if (window.createContributionViews) {
    Object.assign(VIEWS, window.createContributionViews({ api, escapeHtml, badge, fail, toast }));
  }

  if (window.createAuditViews) {
    Object.assign(VIEWS, window.createAuditViews({ api, escapeHtml, badge, fail, toast }));
  }

  if (window.createPassportViews) {
    Object.assign(VIEWS, window.createPassportViews({ api, escapeHtml, badge, fail, toast }));
  }

  if (window.createCommentViews) {
    Object.assign(VIEWS, window.createCommentViews({ api, escapeHtml, badge, fail, toast }));
  }

  if (window.createLiteratureViews) {
    Object.assign(VIEWS, window.createLiteratureViews({ api, escapeHtml, badge, fail, toast }));
  }

  if (window.createMaterialViews) {
    Object.assign(VIEWS, window.createMaterialViews({ api, escapeHtml, badge, fail, toast }));
  }

  /* ---------------- L1 任务轮询 ---------------- */

  function paintJob(job, box) {
    const state = job.status;
    box.innerHTML = `<h2>任务 ${escapeHtml(job.verify_job_id)}</h2>
      <p>${badge(state, state === "succeeded" ? "ok" : state === "failed" ? "bad" : "warn")}</p>
      ${job.failure_reason ? `<p class="error">${escapeHtml(job.failure_reason)}</p>` : ""}
      ${job.evidence_fragment_refs && job.evidence_fragment_refs.length ? `<p class="muted mono">证据片段：${escapeHtml(job.evidence_fragment_refs.join(", "))}</p>` : ""}`;
    const steps = document.querySelectorAll("#l1-steps li");
    steps.forEach((li, i) => {
      const order = { queued: 0, running: 1, succeeded: 2, failed: 2 };
      li.classList.toggle("done", i <= (order[state] ?? 0));
    });
  }

  async function pollJob(jobId, box, attempt = 0) {
    if (attempt > 20) return;
    try {
      const job = await api("GET", `/verify/jobs/${encodeURIComponent(jobId)}`);
      paintJob(job, box);
      if (job.status === "succeeded" || job.status === "failed") return;
      setTimeout(() => pollJob(jobId, box, attempt + 1), 1200);
    } catch (error) {
      fail(box, error);
    }
  }

  async function loadNegativeKnowledge() {
    const box = $("#nk-list");
    if (!box) return;
    try {
      const res = await api("GET", "/negative-knowledge/query?domain=material");
      box.innerHTML = (res.records || []).length
        ? `<table><thead><tr><th>失败类别</th><th>范围</th><th>可执行含义</th></tr></thead><tbody>${res.records
            .map((r) => `<tr><td>${badge(r.failureClass || r.failure_class)}</td><td class="mono">${escapeHtml(r.scope)}</td><td>${escapeHtml(r.actionableImplication || r.actionable_implication)}</td></tr>`)
            .join("")}</tbody></table>`
        : `<div class="empty">暂无阴性知识记录</div>`;
    } catch (error) {
      fail(box, error);
    }
  }

  /* ---------------- 路由 ---------------- */

  function setNavOpen(open) {
    $("#sidebar").classList.toggle("open", open);
    $("#nav-scrim").hidden = !open;
    $("#nav-toggle").setAttribute("aria-expanded", String(open));
    $("#nav-toggle").setAttribute("aria-label", open ? "关闭功能导航" : "打开功能导航");
  }

  function route() {
    // 会话可能来自 Cookie（state.token 为空），因此以“工作台是否已展开”为准
    if ($("#app").hidden) return;
    const path = (location.hash || "#/home").slice(1);
    const view = VIEWS[path] || VIEWS["/home"];
    document.querySelectorAll("#nav a").forEach((a) => {
      a.classList.toggle("active", a.dataset.path === path || (!VIEWS[path] && a.dataset.path === "/home"));
    });
    const current = NAV.find(([navPath]) => navPath === path);
    $("#section-label").textContent = current?.[4] ?? "研究工作区";
    $("#title").textContent = view.title;
    $("#receipt-hint").textContent = view.hint;
    $("#view").innerHTML = view.render();
    view.mount();
    setNavOpen(false);
    // 全局预填：任何视图里的"主张编号"输入框都自动带入最近一次编号（少一步复制粘贴）
    document.querySelectorAll('#view input[name="claim_id"]').forEach(prefillClaim);
  }

  /* ---------------- 启动 ---------------- */

  window.addEventListener("hashchange", route);

  document.addEventListener("DOMContentLoaded", () => {
    const params = new URLSearchParams(location.search);
    const fromUrl = params.get("token");
    if (fromUrl) {
      state.token = fromUrl;
      history.replaceState({}, "", location.pathname + location.hash);
    }
    const enterWithToken = () => {
      state.token = $("#token-input").value.trim();
      if (!state.token) {
        $("#login-error").textContent = "请先粘贴令牌";
        return;
      }
      $("#login-error").textContent = "";
      enter();
    };
    $("#login-form").addEventListener("submit", (event) => {
      event.preventDefault();
      // 有口令就走账号登录（服务端换 HttpOnly Cookie）；只填了令牌则按令牌登录
      const password = $("#password-input").value;
      if (!password) {
        enterWithToken();
        return;
      }
      const username = $("#account-input").value.trim();
      if (!username) {
        $("#login-error").textContent = "请填写账号";
        return;
      }
      $("#login-error").textContent = "";
      api("POST", "/login", { username, password })
        .then(() => {
          localStorage.removeItem("rq_token");
          location.reload();
        })
        .catch((error) => {
          $("#login-error").textContent = error.message || "登录失败";
        });
    });
    $("#token-login").addEventListener("click", enterWithToken);
    $("#logout").addEventListener("click", logout);
    $("#nav-toggle").addEventListener("click", () => {
      setNavOpen($("#nav-toggle").getAttribute("aria-expanded") !== "true");
    });
    $("#nav-scrim").addEventListener("click", () => setNavOpen(false));
    $("#nav").addEventListener("click", (event) => {
      if (event.target.closest("a")) setNavOpen(false);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") setNavOpen(false);
    });
    if (window.RQ_DEMO) {
      // 演示模式没有后端：不走令牌/Cookie 探测，直接进演示外壳
      enter();
    } else if (state.token) {
      $("#token-input").value = state.token;
      enter();
    } else {
      // 可能是同源 Cookie 会话：静默探测，失败则停留在登录页且不打扰用户
      api("GET", "/ledger/human-contribution/ping")
        .then(() => enter())
        .catch(() => {});
    }
  });
})();
