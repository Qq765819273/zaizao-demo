(() => {
  "use strict";

  /**
   * 阶段 AF 前端：科研能力护照。
   * 页面只做只读派生展示：等级、能力清单与缺口全部来自账本事件，
   * 不提供任何"自助升级"或"手工补录"入口，也不显示他人排名。
   */
  window.createPassportViews = function createPassportViews(helpers) {
    const { api, escapeHtml, badge, fail } = helpers;
    const byId = (id) => document.getElementById(id);

    const LEVEL_LABEL = { P0: "入门参与者", P1: "数据实践者", P2: "方案设计者", P3: "可信复核者" };

    function levelPill(level) {
      if (!level) return badge("无记录", "warn");
      return badge(`${level} · ${LEVEL_LABEL[level] || ""}`, level === "P3" ? "ok" : "info");
    }

    function summaryHtml(passport) {
      const counts = passport.counts || {};
      const integrity = passport.integrity || {};
      const chain = integrity.chain_verified
        ? badge("哈希链通过", "ok")
        : badge(`哈希链断裂 @seq ${integrity.broken_at_seq ?? "?"}`, "bad");
      return `<div class="grid two">
        <div>
          <h2>${escapeHtml(passport.user_id)} ${levelPill(passport.level)} ${chain}</h2>
          <p class="lead">${escapeHtml(passport.level_note)}</p>
          <p class="muted">归属本人的账本事件 ${escapeHtml(String(counts.attributed_events ?? 0))} 条 · 已达成能力 ${escapeHtml(
            String(counts.capabilities_achieved ?? 0),
          )} 项 · 首次 ${escapeHtml(String(counts.first_at || "-"))} · 最近 ${escapeHtml(String(counts.last_at || "-"))}</p>
        </div>
        <div>
          <p class="muted">派生方式：${escapeHtml(passport.derived_from)}（不读用户资料、不接受手工填写）</p>
          <p class="muted mono">head_event_hash ${escapeHtml(String(integrity.head_event_hash || "-").slice(0, 22))}…</p>
          <p class="muted">等级只决定默认复杂度（模板与提示深度），不限制阅读，也不改变任何权限点。</p>
        </div>
      </div>`;
    }

    function levelsHtml(passport) {
      const cards = (passport.levels || [])
        .map((level) => {
          const tasks = (level.tasks || [])
            .map(
              (task) =>
                `<li>${task.achieved ? "✔" : "○"} ${escapeHtml(task.label)}</li>`,
            )
            .join("");
          return `<div class="card">
            <h3>${escapeHtml(level.level)} · ${escapeHtml(level.label)} ${level.achieved ? badge("已达成", "ok") : badge("未达成", "warn")}</h3>
            <p class="muted">${escapeHtml(level.summary)}</p>
            <ul>${tasks}</ul>
          </div>`;
        })
        .join("");
      return `<div class="grid two">${cards}</div>`;
    }

    function capabilitiesHtml(passport) {
      const rows = (passport.capabilities || [])
        .map(
          (item) => `<tr>
            <td>${escapeHtml(item.level)}</td>
            <td>${escapeHtml(item.label)}</td>
            <td>${item.achieved ? badge("已达成", "ok") : badge("未达成", "warn")}</td>
            <td>${escapeHtml(String(item.count))}</td>
            <td class="muted mono">${escapeHtml(String(item.latest_at || "-"))}</td>
            <td class="muted mono">${escapeHtml(item.evidence)}</td>
          </tr>`,
        )
        .join("");
      const gaps = (passport.gaps || []).map((gap) => `<li>${escapeHtml(gap)}</li>`).join("");
      const next = (passport.next_steps || []).map((step) => `<li>${escapeHtml(step)}</li>`).join("");
      return `<table>
          <thead><tr><th>等级</th><th>能力</th><th>状态</th><th>次数</th><th>最近一次</th><th>派生口径</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <div class="grid two">
          <div><h3>下一步（仅提示，不代做）</h3><ul>${next}</ul></div>
          <div><h3>缺口（如实列出，不补写）</h3><ul>${gaps || "<li>无：当前能力清单已全部有账本事件支撑</li>"}</ul></div>
        </div>`;
    }

    function limitsHtml(passport) {
      return (passport.declared_limits || []).map((limit) => `<li>${escapeHtml(limit)}</li>`).join("");
    }

    async function load(userId) {
      const box = byId("pa-summary");
      const levels = byId("pa-levels");
      const caps = byId("pa-caps");
      const limits = byId("pa-limits");
      box.innerHTML = `<p class="muted">正在从账本派生…</p>`;
      try {
        const target = userId && userId !== "self" ? encodeURIComponent(userId) : "self";
        const data = await api("GET", `/passport/${target}`);
        const passport = data.passport;
        box.innerHTML = summaryHtml(passport);
        levels.innerHTML = levelsHtml(passport);
        caps.innerHTML = capabilitiesHtml(passport);
        limits.innerHTML = limitsHtml(passport);
      } catch (error) {
        box.innerHTML = "";
        levels.innerHTML = "";
        caps.innerHTML = "";
        limits.innerHTML = "";
        fail(box, error);
      }
    }

    return {
      "/passport": {
        title: "能力护照",
        hint: "查看由账本事件派生的科研能力等级：只解锁默认复杂度，不限制阅读，也不能手工填写",
        render() {
          return `<section class="card">
            <form id="pa-form" class="row">
              <label>主体<input id="pa-user" value="self" placeholder="self 或用户标识" autocomplete="off" /></label>
              <button type="submit" class="primary">读取护照</button>
              <span class="muted">默认读取本人；查看他人需要管理员权限</span>
            </form>
          </section>
          <section class="card" id="pa-summary">
            <h2>护照摘要</h2>
            <p class="muted">点击「读取护照」：等级、归属事件数、哈希链状态与派生方式。</p>
          </section>
          <section class="card" id="pa-levels">
            <p class="muted">四个等级只表示"做过哪类方法"，未达成的任务会原样列出。</p>
          </section>
          <section class="card" id="pa-caps">
            <h2>能力清单</h2>
            <p class="muted">每项能力都对应具体账本事件与身份字段；没有事件就是未达成。</p>
          </section>
          <section class="card" id="pa-limits">
            <h2>边界声明</h2>
          </section>`;
        },
        mount() {
          byId("pa-form").addEventListener("submit", (event) => {
            event.preventDefault();
            void load(byId("pa-user").value.trim());
          });
        },
      },
    };
  };
})();
