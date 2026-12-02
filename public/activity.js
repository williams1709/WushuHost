(async function () {
  const nav = document.getElementById("loginActivityNav");
  const page = document.querySelector('.workspace-page[data-view="login-activity"]');
  if (!nav || !page) return;

  const style = document.createElement("style");
  style.textContent = `
    .activity-tools{display:flex;gap:10px;flex-wrap:wrap;margin:15px 0}
    .activity-tools input,.activity-tools select{background:#090e19;color:#e9edfa;border:1px solid #34445d;border-radius:9px;padding:10px 12px}
    .activity-tools input{flex:1;min-width:180px}
    .activity-table-wrap{width:100%;overflow-x:auto}
    .activity-table{width:100%;border-collapse:collapse;font-size:13px;min-width:650px}
    .activity-table th,.activity-table td{text-align:left;padding:12px 10px;border-bottom:1px solid #263247;white-space:nowrap}
    .activity-table th{color:#91a2bb;font-weight:650}
    .activity-muted{color:#91a0ba}
    .activity-success{color:#65dba0}.activity-failure{color:#ff8495}
  `;
  document.head.appendChild(style);

  function node(tag, text, className) {
    const item = document.createElement(tag);
    if (text !== undefined) item.textContent = text;
    if (className) item.className = className;
    return item;
  }

  function date(value) {
    if (!value) return "Never";
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? "Unknown" : parsed.toLocaleString();
  }

  async function api(url) {
    const response = await fetch(url, { credentials: "same-origin", cache: "no-store" });
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.toLowerCase().includes("application/json")) {
      throw new Error("WushuHost returned a web page instead of API data. Restart the website and try again.");
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load login activity.");
    return data;
  }

  try {
    const session = await api("/api/auth/me");
    if (!session.authenticated || session.user.role !== "owner") {
      nav.hidden = true;
      page.replaceChildren(node("p", "Access denied."));
      if (location.hash === "#login-activity") {
        document.querySelector('[data-page="dashboard"]')?.click();
      }
      return;
    }

    nav.hidden = false;
    const accountsCard = node("div", undefined, "card");
    accountsCard.append(node("h2", "Account overview"), node("p", "Registration, last successful login, and account status."));
    const accountsWrap = node("div", undefined, "activity-table-wrap");
    const accountsTable = node("table", undefined, "activity-table");
    const accountsHead = node("thead");
    const accountsHeadRow = node("tr");
    ["Username", "Registered", "Last successful login", "Status"].forEach(label => accountsHeadRow.append(node("th", label)));
    accountsHead.append(accountsHeadRow);
    const accountsBody = node("tbody");
    accountsTable.append(accountsHead, accountsBody);
    accountsWrap.append(accountsTable);
    accountsCard.append(accountsWrap);

    const eventsCard = node("div", undefined, "card");
    eventsCard.append(node("h2", "Login history"), node("p", "Successful and failed sign-in attempts. Up to 1,000 recent events are shown."));
    const tools = node("div", undefined, "activity-tools");
    const search = document.createElement("input");
    search.type = "search"; search.placeholder = "Search username or timestamp"; search.setAttribute("aria-label", "Search login activity");
    const filter = document.createElement("select"); filter.setAttribute("aria-label", "Filter login outcomes");
    [["all", "All attempts"], ["success", "Successful"], ["failure", "Failed"]].forEach(([value, label]) => {
      const option = document.createElement("option"); option.value = value; option.textContent = label; filter.append(option);
    });
    tools.append(search, filter);
    const status = node("p", "Loading login activity...", "activity-muted");
    const eventsWrap = node("div", undefined, "activity-table-wrap");
    const eventsTable = node("table", undefined, "activity-table");
    const eventsHead = node("thead");
    const eventsHeadRow = node("tr");
    ["Username", "Timestamp", "Result"].forEach(label => eventsHeadRow.append(node("th", label)));
    eventsHead.append(eventsHeadRow);
    const eventsBody = node("tbody");
    eventsTable.append(eventsHead, eventsBody);
    eventsWrap.append(eventsTable);
    eventsCard.append(tools, status, eventsWrap);
    page.replaceChildren(accountsCard, eventsCard);

    const [accounts, activity] = await Promise.all([api("/api/accounts"), api("/api/login-activity")]);
    accounts.users.forEach(user => {
      const row = node("tr");
      [user.username, date(user.createdAt), date(user.lastLogin), user.disabled ? "Disabled" : "Active"].forEach(value => row.append(node("td", value)));
      accountsBody.append(row);
    });

    const events = Array.isArray(activity.events) ? activity.events : [];
    function renderEvents() {
      const query = search.value.trim().toLowerCase();
      const outcome = filter.value;
      const filtered = events.filter(event => {
        const matchesOutcome = outcome === "all" || event.outcome === outcome;
        const matchesSearch = !query || `${event.username} ${event.timestamp}`.toLowerCase().includes(query);
        return matchesOutcome && matchesSearch;
      });
      eventsBody.replaceChildren();
      filtered.forEach(event => {
        const row = node("tr");
        row.append(node("td", event.username || "Unknown"), node("td", date(event.timestamp)));
        row.append(node("td", event.outcome === "success" ? "Successful" : "Failed", event.outcome === "success" ? "activity-success" : "activity-failure"));
        eventsBody.append(row);
      });
      status.textContent = `${filtered.length} of ${events.length} attempts`;
      if (!filtered.length) status.textContent += " · No matching attempts.";
    }
    search.addEventListener("input", renderEvents);
    filter.addEventListener("change", renderEvents);
    renderEvents();
  } catch (_) {
    nav.hidden = true;
    page.replaceChildren(node("p", "Could not load login activity. Please refresh and try again."));
  }
})();
