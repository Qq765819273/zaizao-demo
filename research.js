(() => {
  "use strict";

  window.createResearchViews = function createResearchViews(helpers) {
    const { api, escapeHtml, badge, fail, toast, getToken } = helpers;
    const byId = (id) => document.getElementById(id);
    const clone = (value) => JSON.parse(JSON.stringify(value));
    const SVG_NS = "http://www.w3.org/2000/svg";

    const NODE_KINDS = [
      ["literature_search", "文献检索"],
      ["idea_synthesis", "思路综合"],
      ["experiment_design", "实验设计"],
      ["data_processing", "数据处理"],
      ["manuscript_output", "成果输出"],
    ];
    const NODE_STATUSES = [
      ["todo", "待处理"],
      ["in_progress", "进行中"],
      ["blocked", "受阻"],
      ["done", "已完成"],
    ];
    const CATEGORIES = [
      ["literature", "文献"],
      ["statistics", "统计"],
      ["simulation", "仿真"],
      ["writing", "写作"],
      ["patent", "专利"],
      ["visualization", "可视化"],
      ["life_science", "生命科学"],
      ["chemistry", "化学信息"],
      ["machine_learning", "机器学习"],
      ["data", "数据与版本"],
    ];

    function kindLabel(value) {
      const match = NODE_KINDS.find(([id]) => id === value);
      return match ? match[1] : String(value || "未知节点");
    }

    function statusLabel(value) {
      const match = NODE_STATUSES.find(([id]) => id === value);
      return match ? match[1] : String(value || "未知状态");
    }

    function categoryLabel(value) {
      const match = CATEGORIES.find(([id]) => id === value);
      return match ? `${match[1]} · ${match[0]}` : String(value || "未分类");
    }

    function timeLabel(value) {
      if (!value) return "-";
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString("zh-CN");
    }

    function clearFeedback(id) {
      const node = byId(id);
      if (node) node.replaceChildren();
    }

    function showError(id, message) {
      const node = byId(id);
      if (node) node.innerHTML = `<p class="error" role="alert">${escapeHtml(message)}</p>`;
    }

    function safeFileName(value) {
      return String(value || "research-figure")
        .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
        .trim()
        .slice(0, 80) || "research-figure";
    }

    function downloadBlob(name, blob) {
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      try {
        anchor.href = url;
        anchor.download = name;
        anchor.hidden = true;
        document.body.appendChild(anchor);
        anchor.click();
      } finally {
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    }

    function workflowView() {
      let templates = [];
      /** 模板拉取失败时保留原因：下拉必须显示明确的失败态，不能停在“加载中…” */
      let templatesError = "";
      let workflows = [];
      let current = null;
      let selectedId = null;
      let dirty = false;
      let revision = 0;
      let saving = false;
      let savingVersion = null;
      let templateSaving = false;
      let remoteVersion = null;
      let drag = null;
      let nodeSequence = 0;
      let requestSequence = 0;
      let viewEpoch = 0;
      let eventController = null;

      function isActive(epoch) {
        return epoch === viewEpoch && Boolean(byId("wf-canvas"));
      }

      function setLive(connected, text) {
        const indicator = byId("wf-live");
        if (!indicator) return;
        indicator.classList.toggle("connected", connected);
        indicator.textContent = text;
      }

      function stopEvents() {
        if (eventController) eventController.abort();
        eventController = null;
      }

      function onHashChange() {
        viewEpoch += 1;
        stopEvents();
        window.removeEventListener("hashchange", onHashChange);
      }

      function paintDirty() {
        const mark = byId("wf-dirty");
        if (!mark) return;
        mark.hidden = !dirty;
        mark.textContent = dirty ? "有未保存修改" : "";
      }

      function markDirty() {
        if (!current) return;
        dirty = true;
        revision += 1;
        paintDirty();
      }

      function paintRemote() {
        const notice = byId("wf-remote");
        if (!notice) return;
        notice.hidden = remoteVersion === null;
        notice.textContent = remoteVersion === null
          ? ""
          : `远端已更新到 ${typeof remoteVersion === "number" ? `v${remoteVersion}` : "新版本"}；本地修改尚未保存，请确认后重新加载。`;
      }

      function paintTemplates(preferredId) {
        const select = byId("wf-template");
        if (!select) return;
        if (templatesError) {
          select.innerHTML = `<option value="">模板加载失败：${escapeHtml(templatesError)}</option>`;
          select.disabled = true;
          return;
        }
        const previous = preferredId || select.value;
        select.innerHTML = templates.length
          ? templates.map((template) => `<option value="${escapeHtml(template.templateId)}">${escapeHtml(template.name)}${template.builtIn ? "（内置）" : ""}</option>`).join("")
          : `<option value="">暂无可用模板</option>`;
        if (templates.some((template) => template.templateId === previous)) select.value = previous;
        select.disabled = templates.length === 0;
      }

      function paintWorkflowList() {
        const list = byId("wf-list");
        if (!list) return;
        list.innerHTML = workflows.length
          ? workflows.map((workflow) => {
              const active = current && workflow.workflowId === current.workflowId;
              return `<button type="button" class="${active ? "active" : ""}" data-workflow-id="${escapeHtml(workflow.workflowId)}" aria-pressed="${active ? "true" : "false"}">
                ${escapeHtml(workflow.name)}
                <small>v${escapeHtml(workflow.version)} · <span class="mono">${escapeHtml(workflow.workflowId)}</span></small>
              </button>`;
            }).join("")
          : `<div class="empty">尚无工作流，请从模板创建。</div>`;
      }

      function paintToolbar() {
        const name = byId("wf-name");
        const add = byId("wf-add-node");
        const kind = byId("wf-new-kind");
        const save = byId("wf-save");
        const saveTemplate = byId("wf-save-template");
        const reload = byId("wf-reload");
        if (!name || !add || !kind || !save || !saveTemplate || !reload) return;
        name.disabled = !current || saving;
        name.value = current ? String(current.name || "") : "";
        add.disabled = !current || saving;
        kind.disabled = !current || saving;
        save.disabled = !current || saving;
        save.textContent = saving ? "保存中…" : "保存";
        saveTemplate.disabled = !current || saving || templateSaving;
        saveTemplate.textContent = templateSaving ? "保存模板中…" : "存为模板";
        // 模板加载失败时允许用「重新加载」重试，否则没有工作流就没有任何重试入口
        reload.disabled = saving || (!current && !templatesError);
        byId("wf-meta").innerHTML = current
          ? `版本 v${escapeHtml(current.version)} · 更新者 ${escapeHtml(current.updatedBy || "-")} · 更新时间 ${escapeHtml(timeLabel(current.updatedAt))}`
          : "未选择工作流";
        paintDirty();
        paintRemote();
      }

      function nodeMarkup(node) {
        const status = NODE_STATUSES.some(([id]) => id === node.status) ? node.status : "todo";
        return `<span class="node-kind">${escapeHtml(kindLabel(node.kind))}</span>
          <strong>${escapeHtml(node.title)}</strong>
          <small><span class="node-status ${status}"></span>${escapeHtml(statusLabel(node.status))}</small>
          <small>负责人：${escapeHtml(node.assignee || "未指派")}</small>`;
      }

      function nodeElement(id) {
        const canvas = byId("wf-canvas");
        if (!canvas) return null;
        return [...canvas.querySelectorAll(".workflow-node")].find((element) => element.dataset.nodeId === id) || null;
      }

      function selectedNode() {
        return current && current.nodes.find((node) => node.id === selectedId);
      }

      function boundedCoordinate(value, maximum) {
        const numeric = Number(value);
        return Math.max(0, Math.min(maximum, Number.isFinite(numeric) ? numeric : 0));
      }

      function drawEdges() {
        const svg = byId("wf-edges");
        const canvas = byId("wf-canvas");
        if (!svg || !canvas) return;
        svg.replaceChildren();
        if (!current) return;
        for (const edge of current.edges || []) {
          const from = current.nodes.find((node) => node.id === edge.from);
          const to = current.nodes.find((node) => node.id === edge.to);
          if (!from || !to) continue;
          const fromElement = nodeElement(from.id);
          const toElement = nodeElement(to.id);
          const fromHeight = fromElement ? fromElement.offsetHeight : 108;
          const toHeight = toElement ? toElement.offsetHeight : 108;
          const leftToRight = Number(from.x) <= Number(to.x);
          const startX = Number(from.x) + (leftToRight ? 190 : 0);
          const startY = Number(from.y) + fromHeight / 2;
          const endX = Number(to.x) + (leftToRight ? 0 : 190);
          const endY = Number(to.y) + toHeight / 2;
          const bend = Math.max(36, Math.abs(endX - startX) / 2) * (leftToRight ? 1 : -1);
          const path = document.createElementNS(SVG_NS, "path");
          path.setAttribute("d", `M ${startX} ${startY} C ${startX + bend} ${startY}, ${endX - bend} ${endY}, ${endX} ${endY}`);
          path.setAttribute("fill", "none");
          path.setAttribute("stroke", "#78989e");
          path.setAttribute("stroke-width", "1.6");
          svg.appendChild(path);
        }
      }

      function renderCanvas() {
        const canvas = byId("wf-canvas");
        if (!canvas) return;
        canvas.replaceChildren();
        const svg = document.createElementNS(SVG_NS, "svg");
        svg.id = "wf-edges";
        svg.setAttribute("class", "workflow-edges");
        svg.setAttribute("aria-hidden", "true");
        canvas.appendChild(svg);
        if (!current) {
          const empty = document.createElement("div");
          empty.className = "empty";
          empty.textContent = "从左侧选择或创建一个工作流。";
          empty.style.margin = "24px";
          canvas.appendChild(empty);
          return;
        }
        for (const node of current.nodes) {
          const element = document.createElement("div");
          const selected = node.id === selectedId;
          element.className = `workflow-node${selected ? " selected" : ""}`;
          element.dataset.nodeId = node.id;
          element.tabIndex = 0;
          element.setAttribute("role", "button");
          element.setAttribute("aria-pressed", selected ? "true" : "false");
          element.setAttribute("aria-label", `选择节点：${String(node.title || node.id)}`);
          element.style.left = `${boundedCoordinate(node.x, canvas.clientWidth - 190)}px`;
          element.style.top = `${boundedCoordinate(node.y, canvas.clientHeight - 40)}px`;
          element.innerHTML = nodeMarkup(node);
          canvas.appendChild(element);
        }
        drawEdges();
      }

      function updateDoneWarning() {
        const warning = byId("wf-done-warning");
        const node = selectedNode();
        if (!warning) return;
        warning.hidden = !(node && node.status === "done" && !String(node.note || "").trim());
      }

      function renderInspector() {
        const inspector = byId("wf-inspector");
        if (!inspector) return;
        const node = selectedNode();
        if (!node) {
          inspector.innerHTML = `<p class="muted">选择节点后可编辑状态、负责人和说明；方向键移动选中节点。</p>`;
          return;
        }
        inspector.innerHTML = `<div>
            <span class="node-kind">${escapeHtml(kindLabel(node.kind))}</span>
            <strong>${escapeHtml(node.title)}</strong>
          </div>
          <label>状态
            <select id="wf-node-status">
              ${NODE_STATUSES.map(([value, label]) => `<option value="${value}"${node.status === value ? " selected" : ""}>${label}</option>`).join("")}
            </select>
          </label>
          <label>负责人
            <input id="wf-node-assignee" maxlength="120" value="${escapeHtml(node.assignee || "")}" placeholder="姓名或主体标识" />
          </label>
          <label class="wide">说明 / 产出引用
            <textarea id="wf-node-note" rows="2" maxlength="4000" placeholder="记录进展、阻塞原因或完成产出">${escapeHtml(node.note || "")}</textarea>
          </label>
          <p id="wf-done-warning" class="error wide" role="alert" hidden>状态为 done 时必须填写完成说明或产出引用，否则不能保存。</p>`;
        updateDoneWarning();
      }

      function selectNode(id, focus) {
        if (!current || !current.nodes.some((node) => node.id === id)) return;
        selectedId = id;
        const canvas = byId("wf-canvas");
        if (canvas) {
          canvas.querySelectorAll(".workflow-node").forEach((element) => {
            const selected = element.dataset.nodeId === id;
            element.classList.toggle("selected", selected);
            element.setAttribute("aria-pressed", selected ? "true" : "false");
          });
        }
        renderInspector();
        if (focus) {
          const element = nodeElement(id);
          if (element) element.focus();
        }
      }

      function refreshSelectedNode() {
        const node = selectedNode();
        const element = node && nodeElement(node.id);
        if (!node || !element) return;
        element.innerHTML = nodeMarkup(node);
        element.setAttribute("aria-label", `选择节点：${String(node.title || node.id)}`);
        drawEdges();
      }

      function upsertWorkflow(workflow) {
        const index = workflows.findIndex((item) => item.workflowId === workflow.workflowId);
        if (index >= 0) workflows[index] = clone(workflow);
        else workflows.unshift(clone(workflow));
      }

      function paintAll() {
        paintToolbar();
        paintWorkflowList();
        renderCanvas();
        renderInspector();
      }

      async function loadWorkflowById(id, epoch, discardDirty = false) {
        if (!id) return false;
        if (current && dirty && !discardDirty) {
          if (!window.confirm("当前工作流有未保存修改。重新加载会丢弃这些本地修改，是否继续？")) return false;
        }
        const request = ++requestSequence;
        clearFeedback("wf-feedback");
        try {
          const response = await api("GET", `/studio/workflows/${encodeURIComponent(id)}`);
          if (!isActive(epoch) || request !== requestSequence) return false;
          current = clone(response.workflow);
          if (!current.nodes.some((node) => node.id === selectedId)) selectedId = current.nodes[0] ? current.nodes[0].id : null;
          dirty = false;
          remoteVersion = null;
          upsertWorkflow(current);
          paintAll();
          return true;
        } catch (error) {
          if (isActive(epoch) && request === requestSequence) fail(byId("wf-feedback"), error);
          return false;
        }
      }

      async function refreshWorkflowList(epoch) {
        try {
          const response = await api("GET", "/studio/workflows");
          if (!isActive(epoch)) return;
          workflows = Array.isArray(response.workflows) ? response.workflows : [];
          paintWorkflowList();
        } catch (error) {
          if (isActive(epoch)) fail(byId("wf-feedback"), error);
        }
      }

      async function loadInitial(epoch) {
        clearFeedback("wf-feedback");
        // 模板与工作流分开拉取：任一失败都不能让另一个停在“加载中…”，也不能让模板下拉永久空着
        try {
          const templateResponse = await api("GET", "/studio/workflow-templates");
          if (!isActive(epoch)) return;
          templates = Array.isArray(templateResponse.templates) ? templateResponse.templates : [];
          templatesError = "";
          paintTemplates();
        } catch (error) {
          if (!isActive(epoch)) return;
          templatesError = (error && error.message) || "网络不可用，请确认服务已启动";
          paintTemplates();
          fail(byId("wf-feedback"), error);
        }
        try {
          const workflowResponse = await api("GET", "/studio/workflows");
          if (!isActive(epoch)) return;
          workflows = Array.isArray(workflowResponse.workflows) ? workflowResponse.workflows : [];
          paintWorkflowList();
          if (current && dirty && workflows.some((workflow) => workflow.workflowId === current.workflowId)) {
            paintAll();
            return;
          }
          const retained = current && workflows.find((workflow) => workflow.workflowId === current.workflowId);
          const first = retained || workflows[0];
          if (first) await loadWorkflowById(first.workflowId, epoch, true);
          else {
            current = null;
            selectedId = null;
            dirty = false;
            remoteVersion = null;
            paintAll();
          }
        } catch (error) {
          if (isActive(epoch)) fail(byId("wf-feedback"), error);
        }
      }

      function validateBeforeSave() {
        if (!current) return false;
        if (!String(current.name || "").trim()) {
          showError("wf-feedback", "工作流名称不能为空。");
          byId("wf-name").focus();
          return false;
        }
        const incomplete = current.nodes.find((node) => node.status === "done" && !String(node.note || "").trim());
        if (incomplete) {
          selectNode(incomplete.id, true);
          showError("wf-feedback", `节点“${incomplete.title}”已标记为 done，请填写完成说明或产出引用。`);
          toast("完成节点缺少说明，暂不能保存。", true);
          return false;
        }
        return true;
      }

      async function saveWorkflow() {
        if (!current || saving || !validateBeforeSave()) return;
        const epoch = viewEpoch;
        const id = current.workflowId;
        const saveRevision = revision;
        savingVersion = Number(current.version) + 1;
        const payload = {
          base_version: current.version,
          name: String(current.name).trim(),
          nodes: clone(current.nodes),
          edges: clone(current.edges || []),
        };
        saving = true;
        clearFeedback("wf-feedback");
        paintToolbar();
        try {
          const response = await api("PATCH", `/studio/workflows/${encodeURIComponent(id)}`, payload);
          if (!isActive(epoch)) return;
          const returned = response.workflow;
          if (revision === saveRevision) {
            current = clone(returned);
            dirty = false;
            if (!current.nodes.some((node) => node.id === selectedId)) selectedId = current.nodes[0] ? current.nodes[0].id : null;
          } else {
            current.version = returned.version;
            current.updatedBy = returned.updatedBy;
            current.updatedAt = returned.updatedAt;
            dirty = true;
          }
          remoteVersion = null;
          upsertWorkflow(returned);
          paintAll();
          toast(revision === saveRevision ? `工作流已保存为 v${returned.version}。` : `已保存 v${returned.version}；保存期间的新修改仍未保存。`);
          await refreshWorkflowList(epoch);
        } catch (error) {
          if (!isActive(epoch)) return;
          if (error && (error.code === "WORKFLOW_VERSION_CONFLICT" || error.status === 409)) {
            remoteVersion = remoteVersion || "新版本";
            showError("wf-feedback", "保存未执行：远端已有新版本。本地草稿仍保留；请复制需要保留的修改，再点击「重新加载」。");
            toast("版本冲突：本地草稿已保留，未覆盖远端。", true);
          } else {
            fail(byId("wf-feedback"), error);
          }
        } finally {
          saving = false;
          savingVersion = null;
          if (isActive(epoch)) paintToolbar();
        }
      }

      async function saveAsTemplate() {
        if (!current || templateSaving) return;
        const suggested = `${current.name} 模板`;
        const input = window.prompt("模板名称", suggested);
        if (input === null) return;
        const name = input.trim();
        if (!name) {
          showError("wf-feedback", "模板名称不能为空。");
          return;
        }
        const epoch = viewEpoch;
        templateSaving = true;
        clearFeedback("wf-feedback");
        paintToolbar();
        try {
          const response = await api("POST", "/studio/workflow-templates", {
            name,
            description: "由当前工作流图保存；创建实例时节点进度会重置。",
            nodes: clone(current.nodes),
            edges: clone(current.edges || []),
          });
          if (!isActive(epoch)) return;
          const templateResponse = await api("GET", "/studio/workflow-templates");
          if (!isActive(epoch)) return;
          templates = Array.isArray(templateResponse.templates) ? templateResponse.templates : [];
          paintTemplates(response.template_id);
          toast("当前图已保存为模板；新建实例时会重置节点进度。 ");
        } catch (error) {
          if (isActive(epoch)) fail(byId("wf-feedback"), error);
        } finally {
          templateSaving = false;
          if (isActive(epoch)) paintToolbar();
        }
      }

      function addNode() {
        if (!current) return;
        if (current.nodes.length >= 30) {
          toast("工作流最多包含 30 个节点。", true);
          return;
        }
        const kindSelect = byId("wf-new-kind");
        const kind = NODE_KINDS.some(([id]) => id === kindSelect.value) ? kindSelect.value : NODE_KINDS[0][0];
        let id;
        do {
          nodeSequence += 1;
          id = `node_${Date.now().toString(36)}_${nodeSequence}`;
        } while (current.nodes.some((node) => node.id === id));
        const index = current.nodes.length;
        current.nodes.push({
          id,
          kind,
          title: `${kindLabel(kind)} ${index + 1}`,
          x: 40 + (index % 5) * 220,
          y: 30 + (Math.floor(index / 5) % 2) * 160,
          status: "todo",
          assignee: "",
          note: "",
        });
        selectedId = id;
        markDirty();
        renderCanvas();
        renderInspector();
        selectNode(id, true);
      }

      async function createWorkflow(form) {
        const data = new FormData(form);
        const name = String(data.get("name") || "").trim();
        const templateId = String(data.get("template_id") || "");
        const claimId = String(data.get("workflow_claim_id") || "").trim();
        if (!name || !templateId) {
          showError("wf-feedback", "请填写工作流名称并选择模板。");
          return;
        }
        if (current && dirty && !window.confirm("创建并打开新工作流会丢弃当前未保存修改，是否继续？")) return;
        const epoch = viewEpoch;
        const button = form.querySelector('button[type="submit"]');
        button.disabled = true;
        clearFeedback("wf-feedback");
        try {
          const response = await api("POST", "/studio/workflows", {
            name,
            template_id: templateId,
            ...(claimId ? { claim_id: claimId } : {}),
          });
          if (!isActive(epoch)) return;
          await refreshWorkflowList(epoch);
          const loaded = await loadWorkflowById(response.workflow.workflowId, epoch, true);
          if (loaded) {
            form.elements.name.value = "";
            toast("工作流已创建。 ");
          }
        } catch (error) {
          if (isActive(epoch)) fail(byId("wf-feedback"), error);
        } finally {
          if (isActive(epoch)) button.disabled = false;
        }
      }

      async function handleRemoteUpdate(payload) {
        const epoch = viewEpoch;
        if (!current || payload.objectRef !== current.workflowId) return;
        const version = Number(payload.version);
        if (Number.isFinite(version) && version <= Number(current.version)) return;
        if (saving && Number.isFinite(version) && version === savingVersion) return;
        if (dirty) {
          remoteVersion = Number.isFinite(version) ? version : "新版本";
          paintRemote();
          toast("当前工作流存在远端新版本；本地修改未覆盖远端内容。", true);
          return;
        }
        const loaded = await loadWorkflowById(current.workflowId, epoch, true);
        if (loaded && isActive(epoch)) {
          await refreshWorkflowList(epoch);
          toast("已加载当前工作流的远端新版本。 ");
        }
      }

      async function connectEvents(epoch) {
        stopEvents();
        const controller = new AbortController();
        eventController = controller;
        setLive(false, "实时连接中");
        try {
          const token = String(getToken() || "").trim();
          const response = await fetch("/studio/events", {
            headers: {
              accept: "text/event-stream",
              ...(token ? { authorization: /^Bearer\s+/i.test(token) ? token : `Bearer ${token}` } : {}),
            },
            cache: "no-store",
            signal: controller.signal,
          });
          if (!response.ok) throw new Error(`实时接口返回 HTTP ${response.status}`);
          if (!response.body || typeof response.body.getReader !== "function") throw new Error("浏览器不支持实时流读取");
          if (!isActive(epoch)) {
            controller.abort();
            return;
          }
          setLive(false, "等待实时握手");
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";

          const consume = (block) => {
            let eventName = "message";
            const dataLines = [];
            for (const line of block.split(/\r?\n/)) {
              if (!line || line.startsWith(":")) continue;
              const colon = line.indexOf(":");
              const field = colon < 0 ? line : line.slice(0, colon);
              let value = colon < 0 ? "" : line.slice(colon + 1);
              if (value.startsWith(" ")) value = value.slice(1);
              if (field === "event") eventName = value;
              else if (field === "data") dataLines.push(value);
            }
            if (!dataLines.length || !isActive(epoch)) return;
            let payload;
            try {
              payload = JSON.parse(dataLines.join("\n"));
            } catch {
              return;
            }
            if (eventName === "ready" || payload.service === "research-studio") {
              setLive(true, "实时已连接");
              return;
            }
            if (eventName === "workflow_updated" || payload.type === "workflow_updated") void handleRemoteUpdate(payload);
          };

          while (isActive(epoch)) {
            const result = await reader.read();
            if (result.done) break;
            buffer += decoder.decode(result.value, { stream: true });
            let boundary = /\r?\n\r?\n/.exec(buffer);
            while (boundary) {
              const block = buffer.slice(0, boundary.index);
              buffer = buffer.slice(boundary.index + boundary[0].length);
              consume(block);
              boundary = /\r?\n\r?\n/.exec(buffer);
            }
          }
          buffer += decoder.decode();
          if (buffer.trim()) consume(buffer);
          if (isActive(epoch)) setLive(false, "实时连接已结束");
        } catch (error) {
          if (!isActive(epoch) || controller.signal.aborted) return;
          setLive(false, "实时连接不可用");
          toast("实时连接不可用；仍可手动重新加载工作流。", true);
        }
      }

      function bindCanvas() {
        const canvas = byId("wf-canvas");
        canvas.addEventListener("click", (event) => {
          const element = event.target.closest(".workflow-node");
          if (element) selectNode(element.dataset.nodeId);
        });
        canvas.addEventListener("keydown", (event) => {
          const element = event.target.closest(".workflow-node");
          if (!element || !current) return;
          const node = current.nodes.find((item) => item.id === element.dataset.nodeId);
          if (!node) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            selectNode(node.id);
            return;
          }
          const directions = {
            ArrowLeft: [-1, 0],
            ArrowRight: [1, 0],
            ArrowUp: [0, -1],
            ArrowDown: [0, 1],
          };
          const direction = directions[event.key];
          if (!direction) return;
          event.preventDefault();
          selectNode(node.id);
          const step = event.shiftKey ? 1 : 10;
          node.x = boundedCoordinate(Number(node.x) + direction[0] * step, canvas.clientWidth - element.offsetWidth);
          node.y = boundedCoordinate(Number(node.y) + direction[1] * step, canvas.clientHeight - element.offsetHeight);
          element.style.left = `${node.x}px`;
          element.style.top = `${node.y}px`;
          markDirty();
          drawEdges();
        });
        canvas.addEventListener("pointerdown", (event) => {
          const element = event.target.closest(".workflow-node");
          if (!element || !current || event.button !== 0) return;
          const node = current.nodes.find((item) => item.id === element.dataset.nodeId);
          if (!node) return;
          selectNode(node.id);
          element.focus();
          element.setPointerCapture(event.pointerId);
          element.classList.add("dragging");
          drag = {
            pointerId: event.pointerId,
            element,
            node,
            startClientX: event.clientX,
            startClientY: event.clientY,
            startX: Number(node.x),
            startY: Number(node.y),
            moved: false,
          };
        });
        canvas.addEventListener("pointermove", (event) => {
          if (!drag || drag.pointerId !== event.pointerId || !current) return;
          const bounds = canvas.getBoundingClientRect();
          const scale = bounds.width && canvas.clientWidth ? bounds.width / canvas.clientWidth : 1;
          const x = boundedCoordinate(drag.startX + (event.clientX - drag.startClientX) / scale, canvas.clientWidth - drag.element.offsetWidth);
          const y = boundedCoordinate(drag.startY + (event.clientY - drag.startClientY) / scale, canvas.clientHeight - drag.element.offsetHeight);
          if (x === drag.node.x && y === drag.node.y) return;
          drag.node.x = x;
          drag.node.y = y;
          drag.element.style.left = `${x}px`;
          drag.element.style.top = `${y}px`;
          if (!drag.moved) {
            drag.moved = true;
            markDirty();
          }
          drawEdges();
        });
        const endDrag = (event) => {
          if (!drag || drag.pointerId !== event.pointerId) return;
          drag.element.classList.remove("dragging");
          if (drag.element.hasPointerCapture(event.pointerId)) drag.element.releasePointerCapture(event.pointerId);
          drag = null;
        };
        canvas.addEventListener("pointerup", endDrag);
        canvas.addEventListener("pointercancel", endDrag);
      }

      return {
        title: "研究工作流",
        hint: "本地编辑、显式保存、版本留痕；实时通知不会覆盖未保存修改",
        render() {
          return `<section class="studio-summary">
            <div><h2>可协作的研究流程</h2><p>拖拽和检查器只修改本地草稿，点击保存后才写入服务端。</p></div>
            <div class="studio-actions">
              <span id="wf-live" class="live-indicator">实时连接中</span>
              <a href="#/studio/figures">科研绘图</a><a href="#/studio/tools">工具专区</a>
            </div>
          </section>
          <div id="wf-feedback"></div>
          <section class="studio-layout">
            <aside class="workflow-index">
              <h3>从模板创建</h3>
              <form id="wf-create">
                <label>工作流名称<input name="name" required maxlength="160" placeholder="例如：材料复现实验" /></label>
                <label>模板<select id="wf-template" name="template_id" required><option value="">加载中…</option></select></label>
                <label>关联主张（可选）<input name="workflow_claim_id" placeholder="输入已有主张编号；留空则仅创建工作流" /></label>
                <button type="submit" class="primary">创建工作流</button>
              </form>
              <div class="row"><h3>工作流列表</h3><button type="button" id="wf-refresh-list" class="linklike">刷新</button></div>
              <div id="wf-list" class="workflow-list"><div class="empty">正在读取…</div></div>
            </aside>
            <div class="workflow-stage">
              <div class="workflow-toolbar">
                <input id="wf-name" aria-label="工作流名称" maxlength="160" style="flex:1 1 210px;width:auto;min-width:170px;margin:0" disabled />
                <select id="wf-new-kind" aria-label="新增节点类型" style="flex:0 1 140px;width:auto;margin:0" disabled>
                  ${NODE_KINDS.map(([value, label]) => `<option value="${value}">${label}</option>`).join("")}
                </select>
                <button type="button" id="wf-add-node" disabled>新增节点</button>
                <span class="spacer"></span>
                <span id="wf-meta" class="muted">未选择工作流</span>
                <span id="wf-dirty" class="dirty-mark" hidden></span>
                <span id="wf-remote" class="error" hidden></span>
                <button type="button" id="wf-reload" disabled>重新加载</button>
                <button type="button" id="wf-save-template" disabled>存为模板</button>
                <button type="button" id="wf-save" class="primary" disabled>保存</button>
              </div>
              <div class="workflow-canvas-wrap">
                <div id="wf-canvas" class="workflow-canvas" aria-label="工作流节点画布"></div>
              </div>
              <div id="wf-inspector" class="workflow-inspector"><p class="muted">选择节点后可编辑状态、负责人和说明；方向键移动选中节点。</p></div>
            </div>
          </section>`;
        },
        mount() {
          stopEvents();
          window.removeEventListener("hashchange", onHashChange);
          const epoch = ++viewEpoch;
          window.addEventListener("hashchange", onHashChange);
          current = current && Array.isArray(current.nodes) ? current : null;
          paintAll();
          byId("wf-create").addEventListener("submit", (event) => {
            event.preventDefault();
            void createWorkflow(event.currentTarget);
          });
          byId("wf-list").addEventListener("click", (event) => {
            const button = event.target.closest("button[data-workflow-id]");
            if (button) void loadWorkflowById(button.dataset.workflowId, viewEpoch);
          });
          byId("wf-refresh-list").addEventListener("click", () => void refreshWorkflowList(viewEpoch));
          byId("wf-name").addEventListener("input", (event) => {
            if (!current) return;
            current.name = event.target.value;
            markDirty();
          });
          byId("wf-add-node").addEventListener("click", addNode);
          byId("wf-save").addEventListener("click", () => void saveWorkflow());
          byId("wf-save-template").addEventListener("click", () => void saveAsTemplate());
          byId("wf-reload").addEventListener("click", () => {
            if (templatesError) {
              void loadInitial(viewEpoch);
              return;
            }
            if (current) void loadWorkflowById(current.workflowId, viewEpoch);
          });
          byId("wf-inspector").addEventListener("input", (event) => {
            const node = selectedNode();
            if (!node) return;
            if (event.target.id === "wf-node-assignee") {
              node.assignee = event.target.value;
              markDirty();
              refreshSelectedNode();
            } else if (event.target.id === "wf-node-note") {
              node.note = event.target.value;
              markDirty();
              updateDoneWarning();
            }
          });
          byId("wf-inspector").addEventListener("change", (event) => {
            const node = selectedNode();
            if (!node || event.target.id !== "wf-node-status") return;
            node.status = event.target.value;
            markDirty();
            refreshSelectedNode();
            updateDoneWarning();
            if (node.status === "done" && !String(node.note || "").trim()) toast("done 节点需要完成说明或产出引用。", true);
          });
          bindCanvas();
          void loadInitial(epoch);
          void connectEvents(epoch);
        },
      };
    }

    function figureView() {
      let currentFigure = null;
      let figures = [];

      function updateKindForm() {
        const kind = byId("figure-kind").value;
        const schematic = kind === "schematic";
        const data = byId("figure-data");
        const help = byId("figure-data-help");
        byId("figure-x-label").disabled = schematic;
        byId("figure-y-label").disabled = schematic;
        byId("figure-x-label").required = !schematic;
        byId("figure-y-label").required = !schematic;
        if (kind === "bar") {
          data.placeholder = "对照组,1.2\n实验组,2.4";
          help.textContent = "柱状图每行 label,y；至少 2 行，最多 100 行。";
        } else if (schematic) {
          data.placeholder = "整理原始数据\n执行统计检验\n人工复核结果";
          help.textContent = "示意图每行一个步骤；至少 2 步，最多 8 步。";
        } else {
          data.placeholder = "0,1.0\n1,1.8\n2,1.4";
          help.textContent = "折线图 / 散点图每行 x,y；至少 2 行，最多 100 行。";
        }
      }

      function finiteNumber(value, lineNumber) {
        const text = String(value || "").trim();
        const number = Number(text);
        if (!text || !Number.isFinite(number)) throw new Error(`第 ${lineNumber} 行包含无效数值。`);
        return number;
      }

      function figurePayload(form) {
        const data = new FormData(form);
        const kind = String(data.get("kind") || "line");
        const text = String(data.get("data") || "");
        const lines = text.split(/\r?\n/).map((line, index) => ({ text: line.trim(), number: index + 1 })).filter((line) => line.text);
        const payload = {
          kind,
          title: String(data.get("title") || "").trim(),
          caption: String(data.get("caption") || "").trim(),
          x_label: kind === "schematic" ? "" : String(data.get("x_label") || "").trim(),
          y_label: kind === "schematic" ? "" : String(data.get("y_label") || "").trim(),
          source_note: String(data.get("source_note") || "").trim(),
          width_mm: Number(data.get("width_mm")),
        };
        if (kind === "schematic") {
          if (lines.length < 2 || lines.length > 8) throw new Error("示意图需要 2–8 个非空步骤。 ");
          payload.steps = lines.map((line) => line.text);
          return payload;
        }
        if (lines.length < 2 || lines.length > 100) throw new Error("图表需要 2–100 行有效数据。 ");
        payload.points = lines.map((line) => {
          const columns = line.text.split(",").map((column) => column.trim());
          if (columns.length !== 2) throw new Error(`第 ${line.number} 行应恰好包含两列，以英文逗号分隔。`);
          if (kind === "bar") {
            if (!columns[0]) throw new Error(`第 ${line.number} 行缺少柱状图标签。`);
            return { label: columns[0], y: finiteNumber(columns[1], line.number) };
          }
          return { x: finiteNumber(columns[0], line.number), y: finiteNumber(columns[1], line.number) };
        });
        return payload;
      }

      function renderHistory() {
        const history = byId("figure-history");
        if (!history) return;
        history.innerHTML = figures.length
          ? figures.map((figure) => `<button type="button" data-figure-id="${escapeHtml(figure.figureId)}" aria-pressed="${currentFigure && currentFigure.figureId === figure.figureId ? "true" : "false"}" title="${escapeHtml(timeLabel(figure.createdAt))}">${escapeHtml(figure.title || figure.figureId)}</button>`).join("")
          : `<span class="muted">暂无历史图形。</span>`;
      }

      function showFigure(figure) {
        currentFigure = figure;
        byId("figure-title").textContent = String(figure.title || "科研图草稿");
        byId("figure-meta").innerHTML = `${badge("本地规则草稿", "warn")} <span class="mono">${escapeHtml(figure.figureId)}</span> <span>${escapeHtml(figure.widthMm)} mm · ${escapeHtml(figure.status || "draft_for_human_review")}</span>`;
        const canvas = byId("figure-canvas");
        if (typeof figure.svg !== "string" || !figure.svg.trim()) {
          showError("figure-feedback", "服务端未返回可显示的 SVG。 ");
          return;
        }
        clearFeedback("figure-feedback");
        // 唯一允许直接插入的服务端标记：由本地确定性绘图器生成并转义内容的 figure.svg。
        canvas.innerHTML = figure.svg;
        byId("figure-download-svg").disabled = false;
        byId("figure-png-300").disabled = false;
        byId("figure-png-600").disabled = false;
        renderHistory();
      }

      async function loadHistory() {
        try {
          const response = await api("GET", "/studio/figures");
          figures = Array.isArray(response.figures) ? response.figures : [];
          renderHistory();
        } catch (error) {
          if (byId("figure-feedback")) fail(byId("figure-feedback"), error);
        }
      }

      async function loadFigure(id) {
        clearFeedback("figure-feedback");
        try {
          const response = await api("GET", `/studio/figures/${encodeURIComponent(id)}`);
          if (byId("figure-canvas")) showFigure(response.figure);
        } catch (error) {
          if (byId("figure-feedback")) fail(byId("figure-feedback"), error);
        }
      }

      function exportSvg() {
        if (!currentFigure) return;
        downloadBlob(`${safeFileName(currentFigure.title)}.svg`, new Blob([currentFigure.svg], { type: "image/svg+xml;charset=utf-8" }));
      }

      async function exportPng(dpi, button) {
        if (!currentFigure) return;
        const figure = currentFigure;
        const widthMm = Number(figure.widthMm);
        if (![85, 174].includes(widthMm) || ![300, 600].includes(dpi)) {
          showError("figure-feedback", "图形宽度或导出 DPI 不受支持。 ");
          return;
        }
        button.disabled = true;
        clearFeedback("figure-feedback");
        const svgUrl = URL.createObjectURL(new Blob([figure.svg], { type: "image/svg+xml;charset=utf-8" }));
        try {
          const image = await new Promise((resolve, reject) => {
            const element = new Image();
            element.onload = () => resolve(element);
            element.onerror = () => reject(new Error("SVG 无法载入图像导出器。"));
            element.src = svgUrl;
          });
          const pixelWidth = Math.round((widthMm / 25.4) * dpi);
          const previewSvg = byId("figure-canvas").querySelector("svg");
          let ratio = 0.65;
          if (previewSvg) {
            const viewBox = String(previewSvg.getAttribute("viewBox") || "").trim().split(/[ ,]+/).map(Number);
            if (viewBox.length === 4 && viewBox.every(Number.isFinite) && viewBox[2] > 0 && viewBox[3] > 0) ratio = viewBox[3] / viewBox[2];
          }
          const canvas = document.createElement("canvas");
          canvas.width = pixelWidth;
          canvas.height = Math.round(pixelWidth * ratio);
          const context = canvas.getContext("2d");
          if (!context) throw new Error("浏览器无法创建 PNG 画布。 ");
          context.fillStyle = "#ffffff";
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
          if (!blob) throw new Error("浏览器未能生成 PNG 文件。 ");
          downloadBlob(`${safeFileName(figure.title)}-${dpi}dpi.png`, blob);
          toast(`已生成 ${dpi} DPI PNG（宽 ${pixelWidth} 像素）。`);
        } catch (error) {
          showError("figure-feedback", error.message || "PNG 导出失败。 ");
          toast("PNG 导出失败，请改用 SVG 或稍后重试。", true);
        } finally {
          URL.revokeObjectURL(svgUrl);
          if (currentFigure === figure) button.disabled = false;
        }
      }

      return {
        title: "科研绘图",
        hint: "本地确定性规则草稿；SVG 与 PNG 导出不代表数据验证或期刊认证",
        render() {
          return `<section class="studio-summary">
            <div><h2>可回溯的科研图草稿</h2><p>显式记录数据来源与图注，导出后仍需人工复核。</p></div>
            <div class="studio-actions"><a href="#/studio">研究工作流</a><a href="#/studio/tools">工具专区</a></div>
          </section>
          <div class="figure-layout">
            <form id="figure-form" class="card figure-form">
              <h2>图形定义</h2><p class="lead">数据仅在提交时发送至本地规则绘图接口。</p>
              <label>类型
                <select id="figure-kind" name="kind"><option value="line">折线图</option><option value="bar">柱状图</option><option value="scatter">散点图</option><option value="schematic">示意图</option></select>
              </label>
              <label>标题<input name="title" required maxlength="180" placeholder="图形标题" /></label>
              <label>图注（可选）<textarea name="caption" rows="2" placeholder="补充样本、条件与读图说明"></textarea></label>
              <div class="grid two">
                <label>X 轴标题<input id="figure-x-label" name="x_label" required placeholder="例如：时间 / h" /></label>
                <label>Y 轴标题<input id="figure-y-label" name="y_label" required placeholder="例如：信号 / a.u." /></label>
              </div>
              <label>来源说明<textarea name="source_note" rows="2" required placeholder="数据集、实验记录或演示数据来源"></textarea></label>
              <label>成图宽度<select name="width_mm"><option value="85">85 mm（单栏）</option><option value="174">174 mm（双栏）</option></select></label>
              <label>数据文本<textarea id="figure-data" name="data" rows="9" required spellcheck="false"></textarea></label>
              <p id="figure-data-help" class="muted"></p>
              <button id="figure-submit" type="submit" class="primary">生成规则草稿</button>
            </form>
            <section class="card figure-preview">
              <div class="figure-preview-head">
                <div><h2 id="figure-title">图形预览</h2><div id="figure-meta" class="row muted">尚未生成图形</div></div>
                <div class="row">
                  <button type="button" id="figure-download-svg" disabled>下载 SVG</button>
                  <button type="button" id="figure-png-300" disabled>PNG 300 DPI</button>
                  <button type="button" id="figure-png-600" disabled>PNG 600 DPI</button>
                </div>
              </div>
              <p class="lead">本地规则草稿，非 AI 生成，亦非期刊官方认证；提交前须人工复核数据、图注、来源与版式。</p>
              <div id="figure-feedback"></div>
              <div id="figure-canvas" class="figure-canvas"><p class="muted">生成图形或从历史记录重新加载后在此预览。</p></div>
              <h3>历史图形</h3>
              <div id="figure-history" class="figure-history"><span class="muted">正在读取…</span></div>
            </section>
          </div>`;
        },
        mount() {
          updateKindForm();
          byId("figure-kind").addEventListener("change", updateKindForm);
          byId("figure-form").addEventListener("submit", async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            let payload;
            try {
              payload = figurePayload(form);
            } catch (error) {
              showError("figure-feedback", error.message);
              byId("figure-data").focus();
              return;
            }
            const button = byId("figure-submit");
            button.disabled = true;
            clearFeedback("figure-feedback");
            try {
              const response = await api("POST", "/studio/figures", payload);
              if (!byId("figure-canvas")) return;
              showFigure(response.figure);
              await loadHistory();
              toast("已生成本地规则草稿，请进行人工复核。 ");
            } catch (error) {
              if (byId("figure-feedback")) fail(byId("figure-feedback"), error);
            } finally {
              if (byId("figure-submit")) button.disabled = false;
            }
          });
          byId("figure-history").addEventListener("click", (event) => {
            const button = event.target.closest("button[data-figure-id]");
            if (button) void loadFigure(button.dataset.figureId);
          });
          byId("figure-download-svg").addEventListener("click", exportSvg);
          byId("figure-png-300").addEventListener("click", (event) => void exportPng(300, event.currentTarget));
          byId("figure-png-600").addEventListener("click", (event) => void exportPng(600, event.currentTarget));
          if (currentFigure) showFigure(currentFigure);
          void loadHistory();
        },
      };
    }

    function toolView() {
      let tools = [];

      function filters() {
        const form = byId("tool-filter");
        const data = new FormData(form);
        const params = new URLSearchParams();
        for (const key of ["q", "category", "node_kind"]) {
          const value = String(data.get(key) || "").trim();
          if (value) params.set(key, value);
        }
        const query = params.toString();
        return query ? `?${query}` : "";
      }

      function renderTools() {
        const list = byId("tool-list");
        if (!list) return;
        list.innerHTML = tools.length
          ? tools.map((tool) => {
              const external = tool.integration === "external_launch";
              const initials = String(tool.name || tool.id).trim().slice(0, 2).toUpperCase();
              return `<li class="tool-row">
                <div class="tool-icon" aria-hidden="true">${escapeHtml(initials)}</div>
                <div>
                  <h3>${escapeHtml(tool.name)}</h3>
                  <div class="tool-meta">${badge(categoryLabel(tool.category))}${badge(external ? "external_launch" : "internal", external ? "warn" : "ok")}</div>
                  <p>${escapeHtml(tool.description)}</p>
                  <p class="muted">学术边界：${escapeHtml(tool.academicNote)}</p>
                  <div class="tool-meta">${badge(tool.verificationStatus || "metadata_only", tool.verificationStatus === "executable_tested" ? "ok" : "warn")}<span class="muted">目录 ${escapeHtml(tool.catalogVersion || "未标版")}</span></div>
                  <details class="tool-capabilities"><summary>能力与限制</summary><strong>能力</strong><ul>${(tool.capabilities || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul><strong>限制</strong><ul>${(tool.limitations || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul></details>
                  <p class="tool-reason">推荐理由：${escapeHtml(tool.reason)}</p>
                </div>
                <button type="button" data-tool-id="${escapeHtml(tool.id)}">${external ? "记录并启动" : "进入工作区"}</button>
              </li>`;
            }).join("")
          : `<li class="empty">没有匹配的工具，请调整筛选条件。</li>`;
      }

      async function loadTools() {
        clearFeedback("tool-feedback");
        try {
          const response = await api("GET", `/studio/tools${filters()}`);
          tools = Array.isArray(response.tools) ? response.tools : [];
          renderTools();
        } catch (error) {
          if (byId("tool-feedback")) fail(byId("tool-feedback"), error);
        }
      }

      function renderUsage(usage) {
        const list = byId("usage-list");
        if (!list) return;
        list.innerHTML = usage.length
          ? usage.map((item) => `<li>
              <strong class="mono">${escapeHtml(item.tool_id)}</strong> ${badge(categoryLabel(item.category))}
              <small>${escapeHtml(timeLabel(item.invoked_at))} · outcome=${escapeHtml(item.outcome)}</small>
              <small>仅启动请求${item.workflow_id ? ` · 工作流 ${escapeHtml(item.workflow_id)}` : ""}${item.node_id ? ` · 节点 ${escapeHtml(item.node_id)}` : ""}</small>
            </li>`).join("")
          : `<li class="muted">暂无使用记录。</li>`;
      }

      async function loadUsage() {
        try {
          const response = await api("GET", "/studio/tool-usage");
          if (byId("usage-list")) renderUsage(Array.isArray(response.usage) ? response.usage : []);
        } catch (error) {
          if (byId("usage-list")) fail(byId("usage-list"), error);
        }
      }

      function validExternalUrl(value) {
        try {
          const url = new URL(String(value));
          return url.protocol === "https:" || url.protocol === "http:";
        } catch {
          return false;
        }
      }

      async function invokeTool(tool, popup, button) {
        const external = tool.integration === "external_launch";
        button.disabled = true;
        clearFeedback("tool-feedback");
        try {
          const response = await api("POST", `/studio/tools/${encodeURIComponent(tool.id)}/invocations`, {});
          const invocation = response.invocation || {};
          if (external) {
            if (!validExternalUrl(invocation.launch_url)) throw new Error("服务端未返回有效的 HTTP(S) 启动地址；启动请求记录可能已留痕。 ");
            popup.location = invocation.launch_url;
          } else {
            const route = String(invocation.route || "");
            if (!route.startsWith("/") || route.startsWith("//")) throw new Error("服务端未返回有效的内部路由；启动请求记录可能已留痕。 ");
            location.hash = `#${route}`;
          }
          toast("已记录 launch_requested：仅表示启动请求，不代表已连接、登录或执行成功。 ");
          if (external && byId("tool-list")) {
            void loadUsage();
            void loadTools();
          }
        } catch (error) {
          if (popup && !popup.closed) popup.close();
          if (byId("tool-feedback")) fail(byId("tool-feedback"), error);
          toast(external ? "外部启动未完成，弹窗已关闭。" : "内部工具启动未完成。", true);
        } finally {
          button.disabled = false;
        }
      }

      return {
        title: "科研工具专区",
        hint: "按节点与类别发现工具；launch_requested 只表示启动请求已留痕",
        render() {
          return `<section class="studio-summary">
            <div><h2>有边界的工具入口</h2><p>推荐依据公开显示；启动外部页面不等于 API 连接、数据上传或分析完成。</p></div>
            <div class="studio-actions"><a href="#/assistant">自然语言科研助手</a><a href="#/studio">研究工作流</a><a href="#/studio/figures">科研绘图</a></div>
          </section>
          <section class="card">
            <form id="tool-filter" class="tool-filter">
              <label>关键词<input name="q" placeholder="搜索名称、用途或学术边界" /></label>
              <label>类别<select name="category"><option value="">全部类别</option>${CATEGORIES.map(([value, label]) => `<option value="${value}">${label}</option>`).join("")}</select></label>
              <label>工作流节点<select name="node_kind"><option value="">全部节点</option>${NODE_KINDS.map(([value, label]) => `<option value="${value}">${label}</option>`).join("")}</select></label>
              <button type="submit" class="primary">筛选工具</button>
            </form>
            <div id="tool-feedback"></div>
            <div class="tool-layout">
              <ul id="tool-list" class="tool-list"><li class="empty">正在读取工具目录…</li></ul>
              <aside class="usage-panel"><h3>最近使用记录</h3><p class="muted">launch_requested 仅表示启动请求已记录，不证明工具执行成功。</p><ul id="usage-list" class="usage-list"><li class="muted">正在读取…</li></ul></aside>
            </div>
          </section>`;
        },
        mount() {
          byId("tool-filter").addEventListener("submit", (event) => {
            event.preventDefault();
            void loadTools();
          });
          byId("tool-list").addEventListener("click", (event) => {
            const button = event.target.closest("button[data-tool-id]");
            if (!button) return;
            const tool = tools.find((item) => item.id === button.dataset.toolId);
            if (!tool) return;
            if (tool.integration === "external_launch") {
              const popup = window.open("about:blank", "_blank");
              if (!popup) {
                showError("tool-feedback", "浏览器阻止了弹窗，未记录启动请求。请允许本站弹窗后重试。 ");
                return;
              }
              try {
                popup.opener = null;
              } catch {
                // 某些浏览器不允许设置 opener；后续导航仍只在已打开页面中进行。
              }
              void invokeTool(tool, popup, button);
            } else {
              void invokeTool(tool, null, button);
            }
          });
          void loadTools();
          void loadUsage();
        },
      };
    }

    return {
      "/studio": workflowView(),
      "/studio/figures": figureView(),
      "/studio/tools": toolView(),
    };
  };
})();
