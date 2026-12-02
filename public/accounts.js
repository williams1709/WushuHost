
(async function () {
  const nav = document.getElementById("accountsNav");
  const page = document.querySelector(
    '.workspace-page[data-view="accounts"]'
  );

  if (!nav || !page) return;

  const permissions = [
    ["server.view", "View server status"],
    ["server.start", "Start server"],
    ["server.stop", "Stop server"],
    ["server.restart", "Restart server"],
    ["plugins.manage", "Manage plugins"],
    ["files.manage", "Manage server files"],
    ["console.use", "Use server console"]
  ];

  async function api(url, options = {}) {
    const response = await fetch(url, {
      credentials: "same-origin",
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {})
      }
    });

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.toLowerCase().includes("application/json")) {
      throw new Error("WushuHost returned a web page instead of API data. Restart the website and try again.");
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Request failed.");
    return data;
  }

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  try {
    const session = await api("/api/auth/me");

    const sidebarUsername = document.getElementById("sidebarUsername");
    const sidebarRole = document.getElementById("sidebarRole");
    if (session.authenticated) {
      if (sidebarUsername) sidebarUsername.textContent = session.user.username;
      if (sidebarRole) sidebarRole.textContent = session.user.role === "owner" ? "Server owner" : "Dashboard user";
    }

    if (!session.authenticated || session.user.role !== "owner") {
      nav.hidden = true;
      page.replaceChildren(element("p", "Access denied."));
      if (location.hash === "#accounts") {
        document.querySelector('[data-page="dashboard"]')?.click();
      }
      return;
    }

    nav.hidden = false;

    const heading = element("h2", "Dashboard Accounts");
    const description = element(
      "p",
      "Create accounts and control exactly what each user can access."
    );

    const createCard = element("div", undefined, "card");
    createCard.append(
      heading,
      description,
      element("h3", "Create account")
    );

    const form = element("form");
    form.innerHTML = `
      <label>Username</label>
      <input name="username" required minlength="3" maxlength="24"
        pattern="[A-Za-z0-9_-]+" placeholder="New username">
      <label>Password (minimum 12 characters)</label>
      <input name="password" type="password" required minlength="12"
        placeholder="Create a strong password">
      <button type="submit">Create account</button>
    `;

    createCard.append(form);

    const listCard = element("div", undefined, "card");
    listCard.append(element("h3", "Existing accounts"));

    const message = element("p", "");
    const userList = element("div");
    listCard.append(message, userList);

    page.replaceChildren(createCard, listCard);

    async function loadAccounts() {
      const result = await api("/api/accounts");
      userList.replaceChildren();

      result.users.forEach(user => {
        const card = element("div", " ", "card");
        const name = element("h3", user.username);
        const status = element(
          "p",
          `${user.role.toUpperCase()} · ${user.disabled ? "DISABLED" : "ACTIVE"}`
        );

        const registered = element("p", `Registered: ${formatDate(user.createdAt)}`);
        const lastLogin = element("p", `Last successful login: ${formatDate(user.lastLogin)}`);
        card.append(name, status, registered, lastLogin);

        if (user.role !== "owner") {
          const permissionTitle = element("b", "Permissions");
          const checks = element("div");

          permissions.forEach(([key, label]) => {
            const row = element("label");
            const checkbox = document.createElement("input");
            checkbox.type = "checkbox";
            checkbox.value = key;
            checkbox.checked = (user.permissions || []).includes(key);
            row.append(checkbox, document.createTextNode(" " + label));
            checks.append(row, document.createElement("br"));
          });

          const save = element("button", "Save permissions");
          save.type = "button";
          save.onclick = async () => {
            try {
              const selected = [...checks.querySelectorAll("input:checked")]
                .map(input => input.value);

              await api(`/api/accounts/${encodeURIComponent(user.id)}/permissions`, {
                method: "PATCH",
                body: JSON.stringify({ permissions: selected })
              });

              message.textContent = "Permissions saved.";
              await loadAccounts();
            } catch (error) {
              message.textContent = error.message;
            }
          };

          const toggle = element(
            "button",
            user.disabled ? "Enable account" : "Disable account"
          );
          toggle.type = "button";
          toggle.onclick = async () => {
            try {
              await api(`/api/accounts/${encodeURIComponent(user.id)}/disable`, {
                method: "PATCH",
                body: JSON.stringify({ disabled: !user.disabled })
              });
              await loadAccounts();
            } catch (error) {
              message.textContent = error.message;
            }
          };

          const remove = element("button", "Delete account");
          remove.type = "button";
          remove.onclick = async () => {
            if (!confirm(`Delete account ${user.username}?`)) return;
            try {
              await api(`/api/accounts/${encodeURIComponent(user.id)}`, {
                method: "DELETE"
              });
              await loadAccounts();
            } catch (error) {
              message.textContent = error.message;
            }
          };

          card.append(permissionTitle, checks, save, toggle, remove);
        }

        userList.append(card);
      });
    }

    form.onsubmit = async event => {
      event.preventDefault();
      message.textContent = "";

      const data = new FormData(form);

      try {
        await api("/api/accounts", {
          method: "POST",
          body: JSON.stringify({
            username: data.get("username"),
            password: data.get("password"),
            role: "user"
          })
        });

        form.reset();
        message.textContent = "Account created successfully.";
        await loadAccounts();
      } catch (error) {
        message.textContent = error.message;
      }
    };

    await loadAccounts();
  } catch (error) {
    page.textContent = "Could not load Accounts: " + error.message;
  }

  function formatDate(value) {
    if (!value) return "Never";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Unknown" : date.toLocaleString();
  }
})();
