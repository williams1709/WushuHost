(function () {
  var $ = function (id) { return document.getElementById(id); };
  var btnStart = $("btnStart"), btnStop = $("btnStop"), btnRestart = $("btnRestart");
  var busy = false, online = false;

  function toast(msg, ok) {
    var t = document.createElement("div");
    t.textContent = msg;
    t.style.cssText = "position:fixed;right:24px;bottom:24px;max-width:360px;padding:14px 18px;border-radius:10px;" +
      "color:#fff;font-weight:600;z-index:9999;box-shadow:0 8px 24px rgba(0,0,0,.4);background:" + (ok ? "#16a34a" : "#dc2626");
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 5000);
  }

  function api(path, method, body) {
    return fetch(path, {
      method: method || "GET",
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error(j.error || ("Request failed (" + r.status + ")"));
        return j;
      });
    });
  }

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function paintButtons() {
    btnStart.disabled = busy || online;
    btnStop.disabled = busy || !online;
    btnRestart.disabled = busy || !online;
    [btnStart, btnStop, btnRestart].forEach(function (b) {
      b.style.opacity = b.disabled ? "0.45" : "1";
      b.style.cursor = b.disabled ? "not-allowed" : "pointer";
    });
  }

  function paintStatus(isOnline, label) {
    var badge = $("serverStatus");
    badge.textContent = label || (isOnline ? "\u25CF SERVER ONLINE" : "\u25CF SERVER OFFLINE");
    badge.style.color = isOnline ? "#4ade80" : "#f87171";
    badge.style.background = isOnline ? "rgba(34,197,94,.15)" : "rgba(239,68,68,.15)";
    $("statusValue").textContent = label ? "Working" : (isOnline ? "Online" : "Offline");
    if (!isOnline) $("playerValue").textContent = "Unavailable";
  }

  function refreshPlayers() {
    api("/api/minecraft/console/command", "POST", { command: "list" }).then(function (j) {
      var m = /There are (\d+)/i.exec(j.response || "");
      $("playerValue").textContent = m ? m[1] : "0";
    }).catch(function () { $("playerValue").textContent = "--"; });
  }

  function refresh() {
    return api("/api/minecraft/control/status").then(function (j) {
      online = !!j.running;
      if (!busy) paintStatus(online);
      paintButtons();
      if (online && !busy) refreshPlayers();
    }).catch(function () {
      online = false;
      if (!busy) paintStatus(false);
      paintButtons();
    });
  }

  function waitFor(state, ms) {
    var end = Date.now() + ms;
    function poll() {
      return api("/api/minecraft/control/status").then(function (j) {
        if (!!j.running === state) return true;
        if (Date.now() > end) return false;
        return sleep(2000).then(poll);
      }).catch(function () {
        if (!state) return true;
        if (Date.now() > end) return false;
        return sleep(2000).then(poll);
      });
    }
    return poll();
  }

  function run(label, fn) {
    busy = true; paintButtons(); paintStatus(online, "\u25CF " + label);
    return fn().catch(function (e) { toast(e.message, false); })
      .then(function () { busy = false; return refresh(); });
  }

  btnStart.addEventListener("click", function () {
    run("STARTING...", function () {
      return api("/api/minecraft/start", "POST").then(function () {
        toast("Starting server. This takes 30 to 60 seconds.", true);
        return waitFor(true, 150000);
      }).then(function (ok) { if (ok) toast("Server is online.", true); else toast("Server did not come online in time. Check logs.", false); });
    });
  });

  btnStop.addEventListener("click", function () {
    if (!confirm("Stop Wushu Gang SMP? Players will be disconnected.")) return;
    run("STOPPING...", function () {
      return api("/api/minecraft/stop", "POST").then(function () {
        return waitFor(false, 90000);
      }).then(function (ok) { if (ok) toast("Server stopped. World saved.", true); else toast("Still shutting down. Wait a bit.", false); });
    });
  });

  btnRestart.addEventListener("click", function () {
    if (!confirm("Restart Wushu Gang SMP? Players will be disconnected.")) return;
    run("RESTARTING...", function () {
      return api("/api/minecraft/restart", "POST").then(function () {
        return waitFor(false, 90000);
      }).then(function (stopped) {
        if (!stopped) throw new Error("Server did not stop in time.");
        return sleep(3000).then(function () { return api("/api/minecraft/start", "POST"); });
      }).then(function () {
        return waitFor(true, 150000);
      }).then(function (ok) { if (ok) toast("Server restarted.", true); else toast("Server did not come back online. Check logs.", false); });
    });
  });

  paintButtons();
  refresh();
  setInterval(refresh, 5000);
})();