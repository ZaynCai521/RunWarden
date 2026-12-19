const $ = (id) => document.getElementById(id);
const dialog = document.querySelector("dialog");
const token = location.hash.slice(1);
const agents = new Map([
  ["codex", "Codex"],
  ["claude", "Claude Code"],
  ["antigravity", "Antigravity"],
]);
const effects = ["allow", "ask", "warn", "deny"];
const symbols = new Map(
  Object.entries({
    allow: "✓",
    ask: "?",
    warn: "!",
    deny: "×",
    error: "!",
    unknown: "?",
    blocked: "⊘",
    rejected: "×",
    failed: "!",
    returned: "↩",
    unconfirmed: "…",
  }),
);
const checks = {
  All: () => true,
  Blocked: (c) => c.result === "blocked",
  Warnings: (c) => c.decision === "warn",
  Approvals: (c) => c.approval,
  Errors: (c) => c.decision === "error" || c.result === "failed",
  Unknown: (c) => c.decision === "unknown",
  "Policy errors": (c) => c.decision === "error",
  "Tool failures": (c) => c.result === "failed",
};
let calls = [],
  scoped = [],
  current = {},
  page = "Overview",
  quick = "All",
  offset = 0;
let selected = "",
  tab = "Timeline",
  detail = "",
  loading = false,
  live = true,
  now = Date.now();
const limit = 50;
const escape = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const label = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const agent = (name) => agents.get(name) ?? name;
const project = (id) => (id === current.id ? current.name : id.slice(0, 10));
const format = (time) =>
  new Date(time).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
const count = (n) => n.toLocaleString();
const empty = '<p class="empty">No matching calls. Try a wider time range or different filters.</p>';
const target = (c) => c.actions.map((a) => a.target).join(" · ") || c.reason || "—";
const unique = (values) => [...new Set(values)].sort();
function badge(status) {
  const kind = symbols.has(status) ? status : "unconfirmed";
  return `<span class="badge ${kind}">${symbols.get(kind)} ${label(kind)}</span>`;
}
function outcome(c) {
  const exit = c.response.exitCode;
  return (
    badge(c.result) +
    (typeof exit === "number" ? ` <span class="${exit ? "nonzero" : ""}">Exit ${exit}</span>` : "")
  );
}
function options(id, title, values, display = label) {
  const select = $(id);
  const value = select.value;
  const list = [new Option(title, ""), ...values.map((v) => new Option(display(v), v))];
  select.replaceChildren(...list);
  if (values.includes(value)) select.value = value;
}
function updateFilters() {
  options("project", "All projects", unique(calls.map((c) => c.project)), project);
  options("agent", "All agents", unique(calls.map((c) => c.agent)), agent);
  options("tool", "All tools", unique(calls.map((c) => c.tool)), (v) => v);
  options("decision", "All decisions", [...effects, "unknown", "error", "unconfirmed"]);
  options("result", "All results", ["blocked", "returned", "failed", "rejected", "unconfirmed"]);
  options("session", "All sessions", unique(calls.map((c) => c.session)), (key) => {
    const [id, name, session] = JSON.parse(key);
    return `${agent(name)} · ${project(id)} · ${session}`;
  });
}
function bounds() {
  const range = $("range").value;
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  if (range === "today") return [+day, now];
  if (range === "all") return [calls.at(-1)?.time ?? now, now];
  if (range === "custom") {
    const end = new Date($("end").value + "T00:00");
    end.setDate(end.getDate() + 1);
    return [+new Date($("start").value + "T00:00"), +end - 1];
  }
  return [now - Number(range) * 3600000, now];
}
function table(headings, body) {
  return body
    ? `<div class="scroll"><table><thead><tr>${headings.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`
    : empty;
}
function activityTable(items) {
  const extra = [];
  if (page === "Activity" && $("showProject").checked) extra.push(["Project", (c) => project(c.project)]);
  if (page === "Activity" && $("showSession").checked) extra.push(["Session", (c) => c.sessionId]);
  return table(
    ["Time", "Agent", "Tool", "Target", "Decision", "Result", ...extra.map(([name]) => name)],
    items
      .map(
        (c) =>
          `<tr data-call="${escape(c.id)}"><td><button class="link">${format(c.time)}</button></td>
    <td>${escape(agent(c.agent))}</td><td>${escape(c.tool)}</td>
    <td class="target"><code>${escape(target(c))}</code></td>
    <td>${badge(c.decision)}</td><td>${outcome(c)}</td>${extra.map(([, value]) => `<td>${escape(value(c))}</td>`).join("")}</tr>`,
      )
      .join(""),
  );
}
function panel(title, body, extra = "") {
  return `<section><h2>${title}${extra}</h2>${body}</section>`;
}
function ranking(key) {
  const totals = new Map();
  for (const c of scoped) totals.set(c[key], (totals.get(c[key]) ?? 0) + 1);
  return (
    [...totals]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(
        ([name, n]) =>
          `<div class="rank"><span>${escape(key === "agent" ? agent(name) : name)}</span>
    <meter min="0" max="${scoped.length}" value="${n}"></meter><b>${key === "agent" ? Math.round((n / scoped.length) * 100) + "%" : count(n)}</b></div>`,
      )
      .join("") || empty
  );
}
function timeline(start, end) {
  if (!scoped.length) return empty;
  const size = Math.max(1, (end - start) / 24);
  const bins = Array.from({ length: 24 }, () => [0, 0, 0, 0, 0]);
  for (const c of scoped) {
    const effect = effects.indexOf(c.decision);
    bins[Math.min(23, Math.floor((c.time - start) / size))][effect < 0 ? 4 : effect]++;
  }
  const max = Math.max(...bins.map((b) => b.reduce((a, n) => a + n, 0)));
  return `<div class="chart">${bins
    .map((bin, i) => {
      const info = bin.map((n, j) => (effects[j] ?? "other") + " " + n).join(", ");
      return `<div title="${format(start + i * size)} · ${info}">${bin
        .map((n, j) => `<i class="${effects[j] ?? "other"}" style="height:${(n / max) * 100}%"></i>`)
        .join("")}</div>`;
    })
    .join("")}</div><div class="axis"><small>${format(start)}</small><small>${format(end)}</small></div>
  <div class="legend">${[...effects, "other"].map((e) => `<span class="${e}">● ${label(e)}</span>`).join("")}</div>`;
}
function overview(start, end) {
  const total = (key) => scoped.filter(checks[key]).length;
  const metrics = [
    ["Tool calls", "All", scoped.length],
    ["Sessions", "All", new Set(scoped.map((c) => c.session)).size],
    ["Blocked", "Blocked"],
    ["Approval requests", "Approvals"],
    ["Warnings", "Warnings"],
    ["Unknown tools", "Unknown"],
  ];
  const cards = metrics
    .map(
      ([name, key, n]) =>
        `<button data-filter="${key}">${name}<strong>${count(n ?? total(key))}</strong></button>`,
    )
    .join("");
  const attention = ["Policy errors", "Blocked", "Unknown", "Warnings", "Tool failures"]
    .filter((k) => total(k))
    .map(
      (k) =>
        `<button data-filter="${k}"><b>${total(k)}</b> ${k === "Unknown" ? "Unrecognized tools" : k} →</button>`,
    )
    .join("");
  const sums = effects.map((effect) => scoped.filter((c) => c.decision === effect).length);
  const decisions = sums.reduce((sum, n) => sum + n, 0);
  const policy = effects
    .map(
      (e, i) => `<button class="policy" data-effect="${e}">${badge(e)}
    <b>${count(sums[i])}</b><small>${decisions ? ((100 * sums[i]) / decisions).toFixed(1) + "%" : "—"}</small></button>`,
    )
    .join("");
  return `<div class="metrics">${cards}</div>
    <div class="attention"><b>Needs attention</b>${attention || "No flags in this range"}</div>
    <div class="grid">${panel("Activity timeline", timeline(start, end))}${panel("Policy decisions", policy)}
    ${panel("Agent distribution", ranking("agent"))}${panel("Top tools", ranking("tool"))}</div>
    ${panel("Recent activity", activityTable(scoped.slice(0, 5)), '<button class="link" data-filter="All">View all →</button>')}`;
}
function activity() {
  const keyword = $("search").value.toLowerCase().trim();
  const items = scoped.filter(
    (c) =>
      checks[quick](c) &&
      ["tool", "decision", "result", "session"].every((k) => !$(k).value || $(k).value === c[k]) &&
      (!keyword ||
        [c.tool, target(c), c.sessionId, c.toolUseId, ...c.rules.map((r) => r.pattern)]
          .join(" ")
          .toLowerCase()
          .includes(keyword)),
  );
  $("quick").innerHTML = uniqueQuick()
    .map((k) => `<button class="${quick === k ? "active" : ""}" data-quick="${k}">${k}</button>`)
    .join("");
  if (offset >= items.length) offset = 0;
  return `<section>${activityTable(items.slice(offset, offset + limit))}
    <div class="line"><small>${items.length ? offset + 1 : 0}–${Math.min(offset + limit, items.length)} of ${count(items.length)}</small>
    <button data-step="-1" ${offset ? "" : "disabled"}>Previous</button>
    <button data-step="1" ${offset + limit >= items.length ? "disabled" : ""}>Next</button></div></section>`;
}
function uniqueQuick() {
  const keys = ["All", "Blocked", "Warnings", "Approvals", "Errors", "Unknown"];
  return keys.includes(quick) ? keys : [...keys, quick];
}
function files(items) {
  const paths = new Map();
  for (const c of items) {
    for (const a of c.actions) {
      if (!["file_read", "file_write", "file_delete"].includes(a.actionType)) continue;
      const row = paths.get(a.target) ?? {
        file_read: 0,
        file_write: 0,
        file_delete: 0,
        blocked: 0,
        returned: 0,
      };
      row[a.actionType]++;
      if (c.result === "blocked" || c.result === "returned") row[c.result]++;
      paths.set(a.target, row);
    }
  }
  return (
    `<p>Observed file requests only. Results refer to the entire call. Shell side effects are not visible.</p>` +
    table(
      ["Path", "Read", "Write", "Delete", "Blocked", "Returned"],
      [...paths]
        .map(
          ([path, r]) =>
            `<tr><td><code>${escape(path)}</code></td><td>${r.file_read}</td><td>${r.file_write}</td><td>${r.file_delete}</td><td>${r.blocked}</td><td>${r.returned}</td></tr>`,
        )
        .join(""),
    )
  );
}
function sessions() {
  const groups = new Map();
  for (const c of scoped) {
    let group = groups.get(c.session);
    if (!group) {
      group = { calls: [], last: c.last, blocked: 0, warnings: 0 };
      groups.set(c.session, group);
    }
    group.calls.push(c);
    group.last = Math.max(group.last, c.last);
    if (checks.Blocked(c)) group.blocked++;
    if (checks.Warnings(c)) group.warnings++;
  }
  const span = (g) => {
    const seconds = Math.floor((g.last - g.calls.at(-1).time) / 1000);
    return Math.floor(seconds / 60) + "m " + (seconds % 60) + "s";
  };
  const group = groups.get(selected);
  if (!group) {
    return panel(
      "Sessions in range",
      table(
        ["Agent", "Project", "Session", "First seen", "Observed span", "Calls", "Blocked"],
        [...groups.values()]
          .map((g) => {
            const c = g.calls.at(-1);
            return `<tr data-open="${escape(c.session)}"><td>${escape(agent(c.agent))}</td><td>${escape(project(c.project))}</td>
          <td><button class="link">${escape(c.sessionId)}</button></td><td>${format(c.time)}</td><td>${span(g)}</td>
          <td>${g.calls.length}</td><td>${g.blocked}</td></tr>`;
          })
          .join(""),
      ),
    );
  }
  const items = group.calls.reverse();
  const c = items[0];
  const body =
    tab === "Files"
      ? files(items)
      : tab === "Commands"
        ? activityTable(items.filter((call) => call.actions.some((a) => a.actionType === "command_run")))
        : items
            .map(
              (
                call,
              ) => `<button data-call="${escape(call.id)}" class="event"><small>${format(call.time)}</small>
      <strong>${escape(call.tool)}</strong><code>${escape(target(call))}</code>
      <span>${badge(call.decision)} ${outcome(call)}</span></button>`,
            )
            .join("");
  return `<button class="link" data-page="Sessions">← All sessions</button>
    <section><h2>${escape(agent(c.agent))} / ${escape(project(c.project))} / ${escape(c.sessionId)}</h2>
    <p>${items.length} calls · ${group.blocked} blocked · ${group.warnings} warnings · ${span(group)} observed span</p>
    <div class="line">${["Timeline", "Files", "Commands"].map((t) => `<button data-tab="${t}" class="${tab === t ? "active" : ""}">${t}</button>`).join("")}</div>
    ${body}</section>`;
}
function fields(values, copy = false) {
  return (
    "<dl>" +
    Object.entries(values)
      .filter(([, v]) => v !== undefined && v !== "")
      .map(
        ([k, v]) =>
          `<dt>${k}</dt><dd><span>${escape(v)}</span>${copy ? ' <button class="link" data-copy>Copy</button>' : ""}</dd>`,
      )
      .join("") +
    "</dl>"
  );
}
function rules(list) {
  return Array.isArray(list)
    ? list.map((r) => `<p>${badge(r?.effect)} <code>${escape(r?.pattern)}</code></p>`).join("")
    : "";
}
function showDetails(c) {
  const scroll = dialog.open ? dialog.scrollTop : 0;
  const expanded = dialog.querySelector("details")?.open && detail === c.id;
  detail = c.id;
  dialog.innerHTML = `<h2>Tool call details<button aria-label="Close" id="close">×</button></h2>
    ${badge(c.decision)} ${outcome(c)}
    <h3>General</h3>${fields({ Agent: agent(c.agent), Tool: c.tool, Time: new Date(c.time).toISOString(), Project: project(c.project), Workspace: c.project })}
    <h3>Targets</h3>${
      c.actions
        .map(
          (a) => `<article><b>${escape(a.actionType)}</b>
      <pre>${escape(a.target)}</pre><button data-copy>Copy target</button>
      ${a.effect ? badge(a.effect) : ""} ${a.usedDefault ? "Default" : ""}${rules(a.matchedRules)}</article>`,
        )
        .join("") || "No target recorded"
    }
    <h3>Policy</h3>${fields({ Decision: c.decision, "All default": c.usedDefault, Disposition: c.records.find((r) => r.disposition)?.disposition, Reason: c.reason, "Matched rules": c.rules.length })}
    ${rules(c.rules)}<h3>Execution</h3>${fields({ Result: c.result, "Exit code": c.response.exitCode, Status: c.response.status, "Response present": c.response.present, Type: c.response.type, Bytes: c.response.byteLength, SHA256: c.response.sha256 })}
    <h3>Identifiers</h3>${fields({ Session: c.sessionId, Turn: c.turnId, "Tool use": c.toolUseId }, true)}
    <button data-open="${escape(c.session)}">Open session →</button>
    <details ${expanded ? "open" : ""}><summary>Raw JSON · ${c.records.length} events</summary><pre>${escape(JSON.stringify(c.records, null, 2))}</pre></details>`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = scroll;
}
function render() {
  const [start, end] = bounds();
  scoped = calls.filter(
    (c) =>
      c.time >= start &&
      c.time <= end &&
      (!$("agent").value || c.agent === $("agent").value) &&
      (!$("project").value || c.project === $("project").value),
  );
  $("title").textContent = page;
  $("filters").hidden = page !== "Activity";
  $("dates").hidden = $("range").value !== "custom";
  for (const button of document.querySelectorAll("nav button"))
    button.classList.toggle("active", button.dataset.page === page);
  $("view").innerHTML = !(start <= end)
    ? "Select a valid date range."
    : page === "Overview"
      ? overview(start, end)
      : page === "Activity"
        ? activity()
        : sessions();
}
function reset() {
  for (const id of ["tool", "decision", "result", "session", "search"]) $(id).value = "";
  quick = "All";
}
function navigate(next, session = "") {
  dialog.close();
  selected = session;
  tab = "Timeline";
  page = next;
  offset = 0;
  window.scrollTo(0, 0);
}
document.addEventListener("click", async (event) => {
  const el = event.target.closest("[data-open], [data-call], button");
  if (!el) return;
  const data = el.closest("[data-call], [data-open]")?.dataset ?? el.dataset;
  if (data.call) return showDetails(calls.find((c) => c.id === data.call));
  if (data.open) navigate("Sessions", data.open);
  else if (data.page) navigate(data.page);
  else if (data.filter || data.effect) {
    reset();
    quick = data.filter ?? "All";
    $("decision").value = data.effect ?? "";
    navigate("Activity");
  } else if (data.quick) {
    quick = data.quick;
    offset = 0;
  } else if (data.step) offset += Number(data.step) * limit;
  else if (data.tab) tab = data.tab;
  else if ("copy" in data) {
    try {
      await navigator.clipboard.writeText(el.previousElementSibling.textContent);
      el.textContent = "Copied";
    } catch {
      el.textContent = "Copy unavailable";
    }
    return;
  } else if (el.id === "close") return dialog.close();
  else if (el.id === "reset") {
    reset();
    offset = 0;
  } else if (el.id === "refresh") {
    etag = "";
    return refresh();
  } else if (el.id === "live") {
    live = !live;
    el.setAttribute("aria-pressed", String(live));
    el.textContent = live ? "● Live" : "Ⅱ Paused";
    if (live) await refresh();
    return;
  } else return;
  render();
});
$("search").oninput = () => {
  offset = 0;
  render();
};
document.addEventListener("change", (e) => {
  if (e.target === $("search")) return;
  if (e.target.closest("header")) {
    selected = "";
    $("session").value = "";
  }
  offset = 0;
  render();
});
let etag = "";
async function refresh() {
  if (loading) return;
  loading = true;
  try {
    const headers = { Authorization: "Bearer " + token };
    if (etag) headers["If-None-Match"] = etag;
    const response = await fetch("/api/audit", { headers });
    if (response.status === 304) {
      const before = bounds()[0];
      now = Date.now();
      const after = bounds()[0];
      if (before !== after && calls.some((c) => c.time >= before && c.time < after)) render();
      return;
    }
    if (!response.ok) throw new Error();
    const data = await response.json();
    now = Date.now();
    $("notice").textContent = data.skipped
      ? `${data.skipped} incomplete or unsupported records skipped.`
      : "";
    calls = data.calls;
    current = data.current;
    updateFilters();
    if (dialog.open) {
      const call = calls.find((c) => c.id === detail);
      if (call) showDetails(call);
      else dialog.close();
    }
    render();
    etag = response.headers.get("ETag");
  } catch {
    etag = "";
    $("notice").textContent =
      "Unable to refresh. Check the server and use the full URL printed by rward dashboard.";
  } finally {
    loading = false;
  }
}
const today = new Date(now - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
$("start").value = $("end").value = today;
refresh();
setInterval(() => {
  if (live && !document.hidden) refresh();
}, 3000);
