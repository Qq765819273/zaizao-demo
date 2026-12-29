/* AgnesCode 重建版交互：本地脚本模拟回复，不发起任何网络请求 */
(function () {
  "use strict";

  var scroll = document.getElementById("chatScroll");
  var composer = document.getElementById("composer");
  var input = document.getElementById("input");
  var sendBtn = document.getElementById("send");
  var suggest = document.getElementById("suggest");
  var busy = false;

  /* ---------- 侧栏 tab ---------- */
  var railTabs = document.querySelectorAll("[data-rail]");
  railTabs.forEach(function (tab) {
    tab.addEventListener("click", function () {
      railTabs.forEach(function (t) {
        t.classList.toggle("is-active", t === tab);
        t.setAttribute("aria-selected", t === tab ? "true" : "false");
      });
      document.querySelectorAll("[data-rail-panel]").forEach(function (panel) {
        panel.classList.toggle("is-active", panel.getAttribute("data-rail-panel") === tab.getAttribute("data-rail"));
      });
    });
  });

  /* ---------- 右侧 tab ---------- */
  var paneTabs = document.querySelectorAll("[data-pane]");
  paneTabs.forEach(function (tab) {
    tab.addEventListener("click", function () {
      paneTabs.forEach(function (t) {
        t.classList.toggle("is-active", t === tab);
        t.setAttribute("aria-selected", t === tab ? "true" : "false");
      });
      document.querySelectorAll("[data-pane-panel]").forEach(function (panel) {
        panel.classList.toggle("is-active", panel.getAttribute("data-pane-panel") === tab.getAttribute("data-pane"));
      });
    });
  });

  /* ---------- 文件树 ---------- */
  var fileSnippets = {
    "aggregate.ts": {
      label: "src/orders/aggregate.ts",
      code: [
        'import { formatLocalDay } from "./time"',
        '',
        'type Order = { id: string; createdAt: Date; amount: number }',
        '',
        'export function groupByDay(orders: Order[]): Map<string, number> {',
        '  const out = new Map<string, number>()',
        '  for (const o of orders) {',
        '    const key = formatLocalDay(new Date(o.createdAt))',
        '    out.set(key, (out.get(key) ?? 0) + o.amount)',
        '  }',
        '  return out',
        '}'
      ].join("\n")
    },
    "time.ts": {
      label: "src/orders/time.ts",
      code: [
        'export function formatLocalDay(d: Date): string {',
        '  const y = d.getFullYear()',
        '  const m = String(d.getMonth() + 1).padStart(2, "0")',
        '  const day = String(d.getDate()).padStart(2, "0")',
        '  return `${y}-${m}-${day}`',
        '}',
        '',
        'export function formatDayInZone(d: Date, timeZone: string): string {',
        '  return new Intl.DateTimeFormat("en-CA", {',
        '    timeZone,',
        '    year: "numeric",',
        '    month: "2-digit",',
        '    day: "2-digit",',
        '  }).format(d)',
        '}'
      ].join("\n")
    },
    "upload.ts": {
      label: "src/api/upload.ts",
      code: [
        'export async function upload(file: File, idemKey: string) {',
        '  const res = await fetch("/api/upload", {',
        '    method: "POST",',
        '    headers: { "Idempotency-Key": idemKey },',
        '    body: file,',
        '  })',
        '  if (!res.ok) throw new Error(`upload failed: ${res.status}`)',
        '  return res.json()',
        '}'
      ].join("\n")
    }
  };

  var codeBlock = document.getElementById("codeBlock");
  var paneMetaLabel = document.querySelector(".pane__meta span");

  document.querySelectorAll(".file-tree li[data-file]").forEach(function (item) {
    item.addEventListener("click", function () {
      var name = item.getAttribute("data-file");
      var snippet = fileSnippets[name];
      if (!snippet) return;

      document.querySelectorAll(".file-tree li[data-file]").forEach(function (li) {
        li.classList.toggle("is-open", li === item);
      });
      codeBlock.textContent = snippet.code;
      highlight(codeBlock);
      if (paneMetaLabel) paneMetaLabel.textContent = snippet.label;

      // 同步切到代码页签
      var codeTab = document.querySelector('[data-pane="code"]');
      if (codeTab) codeTab.click();
    });
  });

  /* ---------- 代码高亮（极简 tokenizer） ---------- */
  function escapeHtml(text) {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  // 单次扫描分词，避免在已生成的标签属性里误替换
  var TOKEN_RE = /(\/\/[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(const|let|var|function|return|export|import|from|if|else|for|of|new|throw|type|async|await|interface|class|extends)\b|\b(string|number|boolean|void|Map|Date|File|Promise|Array|Record)\b|\b(\d+(?:\.\d+)?)\b/g;

  function highlight(el) {
    if (!el || el.dataset.highlighted === "1") return;
    var text = el.textContent;
    var out = "";
    var last = 0;
    var m;
    TOKEN_RE.lastIndex = 0;
    while ((m = TOKEN_RE.exec(text)) !== null) {
      out += escapeHtml(text.slice(last, m.index));
      var cls = m[1] ? "tok-com" : m[2] ? "tok-str" : m[3] ? "tok-key" : m[4] ? "tok-type" : "tok-num";
      out += '<span class="' + cls + '">' + escapeHtml(m[0]) + "</span>";
      last = m.index + m[0].length;
    }
    out += escapeHtml(text.slice(last));
    el.innerHTML = out;
    el.dataset.highlighted = "1";
  }

  document.querySelectorAll("pre.code code").forEach(highlight);

  /* ---------- 内置回复脚本 ---------- */
  var replies = [
    {
      match: ["单测", "测试", "test"],
      html:
        '<p>建议按「跨日边界 + 时区 + 空输入」三类写用例，避免只测 happy path：</p>' +
        '<pre class="code" data-lang="ts"><code>' +
        escapeHtml('it("东八区凌晨算当天", () => {\n  const res = groupByDay([{ id: "a", createdAt: new Date(2026, 0, 1, 0, 30), amount: 2 }])\n  expect(res.get("2026-01-01")).toBe(2)\n})\n\nit("空数组返回空 Map", () => {\n  expect(groupByDay([]).size).toBe(0)\n})') +
        "</code></pre>" +
        "<p>凌晨 00:30 这条是最容易漏的用例，原实现会把它算进 12 月 31 日。</p>"
    },
    {
      match: ["dayjs", "库", "依赖"],
      html:
        "<p>不建议为了一个格式化函数引入 dayjs。当前逻辑不足 10 行，而且 <code>Intl.DateTimeFormat</code> 已经覆盖了时区场景。</p>" +
        "<p>如果项目里本来就有 dayjs，用 <code>dayjs(o.createdAt).format(\"YYYY-MM-DD\")</code> 语义更直白，但要确认时区插件已加载，否则跨时区结果仍会飘。</p>"
    },
    {
      match: ["utc", "别的", "还有", "检查"],
      html:
        "<p>在这个仓库里还有两处同类写法值得一起改：</p>" +
        "<ul><li><code>src/reports/daily.ts</code> 用 <code>toISOString().slice(0, 10)</code> 做日报键</li>" +
        "<li><code>src/api/export.ts</code> 把本地时间直接拼进文件名</li></ul>" +
        "<p>两处都会在凌晨时段偏移一天，建议统一走 <code>formatLocalDay</code>。演示环境不做实际改动。</p>"
    },
    {
      match: ["夏令时", "dst", "时区"],
      html:
        "<p>本地日历字段（<code>getDate</code> 等）在夏令时切换当天仍然正确；风险在于用时间戳整除 86400000 的写法，那会按 UTC 天切分。</p>" +
        "<p>要做跨时区对齐时，显式传时区给 <code>Intl.DateTimeFormat</code> 最稳，不要依赖运行环境的默认时区。</p>"
    }
  ];

  var fallback =
    "<p>收到。演示环境只内置了少量示例回复，不会真正调用模型，也无法读取你的代码。</p>" +
    "<p>试试点击下方的示例问题，可以看到完整的多轮交互、代码高亮与差异预览效果。</p>";

  function pickReply(text) {
    var lower = text.toLowerCase();
    for (var i = 0; i < replies.length; i++) {
      var hit = replies[i].match.some(function (k) { return lower.indexOf(k.toLowerCase()) > -1; });
      if (hit) return replies[i].html;
    }
    return fallback;
  }

  /* ---------- 渲染消息 ---------- */
  function appendMessage(role, html) {
    var wrap = document.createElement("div");
    wrap.className = "msg msg--" + role;
    var roleLabel = document.createElement("div");
    roleLabel.className = "msg__role";
    roleLabel.textContent = role === "user" ? "你" : "AgnesCode";
    var body = document.createElement("div");
    body.className = "msg__body";
    if (role === "user") {
      body.textContent = html;
    } else {
      body.innerHTML = html;
      body.querySelectorAll("pre.code code").forEach(function (el) { highlight(el); });
    }
    wrap.appendChild(roleLabel);
    wrap.appendChild(body);
    scroll.appendChild(wrap);
    scroll.scrollTop = scroll.scrollHeight;
    return wrap;
  }

  function appendThinking() {
    var wrap = document.createElement("div");
    wrap.className = "msg msg--bot";
    wrap.innerHTML = '<div class="msg__role">AgnesCode</div><div class="msg__body"><p class="thinking">正在组织改动<span class="dots">…</span></p></div>';
    scroll.appendChild(wrap);
    scroll.scrollTop = scroll.scrollHeight;
    return wrap;
  }

  function setBusy(state) {
    busy = state;
    sendBtn.disabled = state;
    suggest.querySelectorAll("button").forEach(function (b) { b.disabled = state; });
  }

  function ask(text) {
    if (busy) return;
    var clean = text.trim();
    if (!clean) return;

    appendMessage("user", clean);
    input.value = "";
    autoResize();
    setBusy(true);

    var thinking = appendThinking();
    var delay = 620 + Math.min(clean.length * 12, 700);

    window.setTimeout(function () {
      thinking.remove();
      appendMessage("bot", pickReply(clean));
      setBusy(false);
      input.focus();
    }, delay);
  }

  /* ---------- 输入区 ---------- */
  function autoResize() {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 160) + "px";
  }

  input.addEventListener("input", autoResize);
  input.addEventListener("keydown", function (event) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      composer.requestSubmit ? composer.requestSubmit() : ask(input.value);
    }
  });

  composer.addEventListener("submit", function (event) {
    event.preventDefault();
    ask(input.value);
  });

  suggest.querySelectorAll("button").forEach(function (btn) {
    btn.addEventListener("click", function () {
      ask(btn.textContent);
    });
  });

  /* ---------- 清空 / 复制 ---------- */
  var clearBtn = document.getElementById("clearChat");
  if (clearBtn) {
    clearBtn.addEventListener("click", function () {
      if (busy) return;
      scroll.innerHTML =
        '<div class="msg msg--bot"><div class="msg__role">AgnesCode</div>' +
        '<div class="msg__body"><p>会话已清空。这是演示环境，输入任意问题都可以看到模拟回复，但不会连接模型。</p>' +
        '<p>可以先点下面的示例问题试试。</p></div></div>';
    });
  }

  var copyBtn = document.getElementById("copyCode");
  if (copyBtn) {
    copyBtn.addEventListener("click", function () {
      var text = codeBlock.textContent;
      var done = function () {
        copyBtn.textContent = "已复制";
        window.setTimeout(function () { copyBtn.textContent = "复制"; }, 1600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { copyBtn.textContent = "复制失败"; });
      } else {
        copyBtn.textContent = "请手动选择";
      }
    });
  }

  /* ---------- 会话列表点击 ---------- */
  document.querySelectorAll(".chat-list li").forEach(function (li) {
    li.addEventListener("click", function () {
      document.querySelectorAll(".chat-list li").forEach(function (x) { x.classList.toggle("is-active", x === li); });
      var title = li.querySelector("span").textContent;
      var h1 = document.querySelector(".chat__head h1");
      if (h1) h1.textContent = title;
    });
  });

  var newChat = document.getElementById("newChat");
  if (newChat) {
    newChat.addEventListener("click", function () { clearBtn && clearBtn.click(); input.focus(); });
  }

  autoResize();
})();
