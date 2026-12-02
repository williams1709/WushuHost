const fs = require("fs");
const env = {};
fs.readFileSync(__dirname + "\\.env", "utf8").split(/\r?\n/).forEach(l => {
  const m = l.match(/^\s*([^#=]+?)\s*=\s*(.*)\s*$/); if (m) env[m[1]] = m[2];
});
const { Rcon } = require("rcon-client");
(async () => {
  try {
    const c = await Rcon.connect({ host: env.RCON_HOST || "127.0.0.1", port: Number(env.RCON_PORT || 25575), password: env.RCON_PASSWORD });
    await c.send("save-all");
    await c.send("stop");
    await c.end();
    console.log("Stop sent. Server is saving and shutting down.");
  } catch (e) { console.log("Could not stop via RCON: " + e.message + "\nIf RCON is not active yet, type /stop in-game as an operator."); }
})();
