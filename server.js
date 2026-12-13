require("dotenv").config();

const express = require("express");
const path = require("path");
const { Rcon } = require("rcon-client");
const { spawn } = require("child_process");
const multer = require("multer");

const app = express();
app.set("trust proxy", "loopback");
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: "10kb" }));
require('./auth')(app);
app.use((req, res, next) => {
    if ((req.path === "/" || req.path === "/index.html") &&
        !req.session?.user) {
        return res.redirect("/login.html");
    }
    next();
});
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (req, res) => {
    res.json({
        success: true,
        website: "WushuHost",
        status: "online"
    });
});

app.get("/api/minecraft/status", async (req, res) => {
    let rcon;

    try {
        if (!process.env.RCON_PASSWORD) {
            throw new Error("RCON_PASSWORD missing from .env");
        }

        rcon = await Rcon.connect({
            host: process.env.RCON_HOST || "127.0.0.1",
            port: Number(process.env.RCON_PORT || 25575),
            password: process.env.RCON_PASSWORD
        });

        const result = await rcon.send("list");

        res.json({
            success: true,
            online: true,
            server: "Wushu Gang SMP",
            address: "127.0.0.1:25565",
            players: result
        });

    } catch (error) {
        console.error("Minecraft connection error:", error.message);

        res.status(503).json({
            success: false,
            online: false,
            message: "Minecraft server unavailable. Check that it is running and RCON is enabled."
        });

    } finally {
        if (rcon) {
            try {
                await rcon.end();
            } catch (_) {}
        }
    }
});


// WUSHUHOST ORIGINAL SERVER IMPORT
const ORIGINAL_MC_DIR = "C:\\Users\\willi\\OneDrive\\Desktop\\wushu gang server";
// WUSHUHOST PLUGIN UPLOAD
const pluginUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 100 * 1024 * 1024 }
});

app.post("/api/minecraft/plugins/upload", (req, res) => {
    pluginUpload.single("plugin")(req, res, (error) => {
        if (error) {
            return res.status(400).json({
                success: false,
                error: error.code === "LIMIT_FILE_SIZE"
                    ? "Maximum plugin size is 100 MB."
                    : "Upload failed."
            });
        }

        try {
            if (!req.file) {
                return res.status(400).json({ success: false, error: "Choose a JAR file." });
            }

            const filename = path.basename(req.file.originalname.replace(/\\/g, "/"));

            if (!/^[a-zA-Z0-9._-]+\.jar$/i.test(filename)) {
                return res.status(400).json({ success: false, error: "Only safely named .jar files are allowed." });
            }

            const fs = require("fs");
            const pluginDir = path.join(ORIGINAL_MC_DIR, "plugins");
            const destination = path.join(pluginDir, filename);

            if (!fs.existsSync(pluginDir)) {
                return res.status(404).json({ success: false, error: "Plugins folder not found." });
            }

            fs.writeFileSync(destination, req.file.buffer, { flag: "wx" });

            res.json({ success: true, message: "Plugin uploaded. Restart the Minecraft server to load it.", name: filename });
        } catch (error) {
            res.status(error.code === "EEXIST" ? 409 : 500).json({
                success: false,
                error: error.code === "EEXIST"
                    ? "A plugin with that filename already exists."
                    : "Could not save plugin."
            });
        }
    });
});
// WUSHUHOST PLUGIN LIST API
app.get("/api/minecraft/plugins", (req, res) => {
    try {
        const fs = require("fs");
        const pluginDir = path.join(ORIGINAL_MC_DIR, "plugins");

        if (!fs.existsSync(pluginDir)) {
            return res.status(404).json({ success: false, error: "Plugins folder not found." });
        }

        const plugins = fs.readdirSync(pluginDir, { withFileTypes: true })
            .filter(item => item.isFile() && item.name.toLowerCase().endsWith(".jar"))
            .map(item => {
                const file = path.join(pluginDir, item.name);
                const stat = fs.statSync(file);
                return {
                    name: item.name,
                    size: stat.size,
                    sizeMB: Number((stat.size / 1048576).toFixed(2))
                };
            })
            .sort((a, b) => a.name.localeCompare(b.name));

        res.json({ success: true, count: plugins.length, plugins });
    } catch (error) {
        res.status(500).json({ success: false, error: "Could not read plugins folder." });
    }
});
let originalMinecraftProcess = null;

async function originalServerIsOnline() {
    let connection;
    try {
        connection = await Rcon.connect({
            host: process.env.RCON_HOST || "127.0.0.1",
            port: Number(process.env.RCON_PORT || 25575),
            password: process.env.RCON_PASSWORD
        });
        return true;
    } catch (_) {
        return false;
    } finally {
        if (connection) {
            try { await connection.end(); } catch (_) {}
        }
    }
}

function launchOriginalMinecraft() {
    if (originalMinecraftProcess && originalMinecraftProcess.exitCode === null) {
        throw new Error("Wushu Gang SMP is already managed by this panel.");
    }

    originalMinecraftProcess = spawn(
        "java",
        ["-Xms2G", "-Xmx4G", "-jar", "paper.jar", "--nogui"],
        {
            cwd: ORIGINAL_MC_DIR,
            windowsHide: true,
            stdio: "ignore"
        }
    );

    originalMinecraftProcess.on("error", error => {
        console.error("Minecraft launch error:", error.message);
        originalMinecraftProcess = null;
    });

    originalMinecraftProcess.on("exit", () => {
        originalMinecraftProcess = null;
    });
}

app.get("/api/minecraft/control/status", async (req, res) => {
    const online = await originalServerIsOnline();
    res.json({
        server: "Wushu Gang SMP",
        running: online
    });
});

app.post("/api/minecraft/start", async (req, res) => {
    try {
        if (await originalServerIsOnline()) {
            return res.status(409).json({ error: "Wushu Gang SMP is already online." });
        }

        launchOriginalMinecraft();
        res.json({ success: true, message: "Original Wushu Gang SMP launch requested." });
    } catch (error) {
        console.error("Minecraft start request failed.");
        res.status(500).json({ error: "Could not start the Minecraft server." });
    }
});

app.post("/api/minecraft/stop", async (req, res) => {
    let connection;
    try {
        connection = await Rcon.connect({
            host: process.env.RCON_HOST || "127.0.0.1",
            port: Number(process.env.RCON_PORT || 25575),
            password: process.env.RCON_PASSWORD
        });

        await connection.send("stop");
        res.json({ success: true, message: "Graceful shutdown requested." });
    } catch (error) {
        console.error("Minecraft stop request failed.");
        res.status(500).json({ error: "Could not stop the Minecraft server." });
    } finally {
        if (connection) {
            try { await connection.end(); } catch (_) {}
        }
    }
});

app.post("/api/minecraft/restart", async (req, res) => {
    let connection;
    try {
        connection = await Rcon.connect({
            host: process.env.RCON_HOST || "127.0.0.1",
            port: Number(process.env.RCON_PORT || 25575),
            password: process.env.RCON_PASSWORD
        });

        await connection.send("stop");
        await connection.end();
        connection = null;

        res.json({ success: true, message: "Shutdown requested. Start the server again after it stops." });
    } catch (error) {
        console.error("Minecraft restart request failed.");
        res.status(500).json({ error: "Could not restart the Minecraft server." });
    } finally {
        if (connection) {
            try { await connection.end(); } catch (_) {}
        }
    }
});
// Port-based online check (works even when RCON is off)
function originalServerIsOnline() {
    return new Promise(resolve => {
        const sock = require("net").connect({ host: "127.0.0.1", port: 25565 });
        const done = ok => { sock.destroy(); resolve(ok); };
        sock.setTimeout(1500);
        sock.on("connect", () => done(true));
        sock.on("timeout", () => done(false));
        sock.on("error", () => done(false));
    });
}
// ===== FILES + CONSOLE API =====
const _fs = require("fs");
const _path = require("path");
const EDITABLE = [".properties", ".yml", ".yaml", ".json", ".txt", ".toml", ".conf", ".cfg", ".log"];

function _safe(rel) {
    const root = _path.resolve(ORIGINAL_MC_DIR);
    const full = _path.resolve(root, rel || ".");
    if (full !== root && !full.toLowerCase().startsWith((root + _path.sep).toLowerCase())) {
        throw new Error("Path outside server folder");
    }
    return full;
}
function _body(req) {
    if (req.body !== undefined) {
        return Promise.resolve(req.body);
    }

    return new Promise((resolve, reject) => {
        let d = "";
        req.on("data", c => {
            d += c;
            if (d.length > 2000000) reject(new Error("Too large"));
        });
        req.on("end", () => {
            try {
                resolve(JSON.parse(d || "{}"));
            } catch (e) {
                reject(e);
            }
        });
    });
}
async function _rcon(cmd) {
    const c = await Rcon.connect({
        host: process.env.RCON_HOST || "127.0.0.1",
        port: Number(process.env.RCON_PORT || 25575),
        password: process.env.RCON_PASSWORD
    });
    try { return await c.send(cmd); } finally { try { await c.end(); } catch (_) {} }
}

app.get("/api/minecraft/files", (req, res) => {
    try {
        const dir = _safe(req.query.path);
        const items = _fs.readdirSync(dir, { withFileTypes: true }).map(e => {
            const st = _fs.statSync(_path.join(dir, e.name));
            return { name: e.name, type: e.isDirectory() ? "folder" : "file", size: st.size, modified: st.mtime };
        }).sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "folder" ? -1 : 1));
        res.json({ path: req.query.path || "", items });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.get("/api/minecraft/files/read", (req, res) => {
    try {
        const f = _safe(req.query.path);
        if (!EDITABLE.includes(_path.extname(f).toLowerCase())) return res.status(400).json({ error: "File type not viewable" });
        if (_fs.statSync(f).size > 1000000) return res.status(400).json({ error: "File too large" });
        res.json({ path: req.query.path, content: _fs.readFileSync(f, "utf8") });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post("/api/minecraft/files/write", async (req, res) => {
    try {
        const b = await _body(req);
        const f = _safe(b.path);
        if (!EDITABLE.includes(_path.extname(f).toLowerCase())) return res.status(400).json({ error: "File type not editable" });
        if (_fs.existsSync(f)) _fs.copyFileSync(f, f + ".bak");
        _fs.writeFileSync(f, String(b.content), "utf8");
        res.json({ success: true, message: "Saved (backup: .bak)" });
    } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post("/api/minecraft/files/create", async (req, res) => {
    try {
        const b = await _body(req);
        const name = typeof b.name === "string" ? b.name.trim() : "";
        const type = b.type;
        const parent = _safe(b.path || "");

        if (!name || name === "." || name === ".." ||
            /[\\/:*?"<>|\x00-\x1f]/.test(name) ||
            /[. ]$/.test(name)) {
            return res.status(400).json({ error: "Invalid name" });
        }

        if (!_fs.existsSync(parent) || !_fs.statSync(parent).isDirectory()) {
            return res.status(400).json({ error: "Parent folder does not exist" });
        }

        const rootReal = _fs.realpathSync(ORIGINAL_MC_DIR);
        const parentReal = _fs.realpathSync(parent);
        if (parentReal !== rootReal &&
            !parentReal.toLowerCase().startsWith((rootReal + _path.sep).toLowerCase())) {
            return res.status(400).json({ error: "Folder outside server directory" });
        }

        const target = _path.join(parentReal, name);
        if (_fs.existsSync(target)) {
            return res.status(409).json({ error: "An item with that name already exists" });
        }

        if (type === "folder") {
            _fs.mkdirSync(target);
        } else if (type === "file") {
            if (!EDITABLE.includes(_path.extname(name).toLowerCase())) {
                return res.status(400).json({ error: "Unsupported file extension" });
            }
            _fs.writeFileSync(target, "", { flag: "wx" });
        } else {
            return res.status(400).json({ error: "Choose file or folder" });
        }

        res.json({ success: true, message: type === "folder" ? "Folder created" : "File created" });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});
app.post("/api/minecraft/files/rename", async (req, res) => {
    try {
        const b = await _body(req);
        const oldPath = typeof b.path === "string" ? b.path : "";
        const newName = typeof b.newName === "string" ? b.newName.trim() : "";

        if (!oldPath || !newName || newName === "." || newName === ".." ||
            /[\\/:*?"<>|\x00-\x1f]/.test(newName) || /[. ]$/.test(newName)) {
            return res.status(400).json({ error: "Invalid path or name" });
        }

        const root = _fs.realpathSync(ORIGINAL_MC_DIR);
        const source = _safe(oldPath);

        if (!_fs.existsSync(source) || _fs.realpathSync(source) === root) {
            return res.status(400).json({ error: "Invalid item" });
        }

        const parent = _fs.realpathSync(_path.dirname(source));
        if (parent !== root &&
            !parent.toLowerCase().startsWith((root + _path.sep).toLowerCase())) {
            return res.status(400).json({ error: "Outside server directory" });
        }

        const destination = _path.join(parent, newName);
        if (_fs.existsSync(destination)) {
            return res.status(409).json({ error: "That name already exists" });
        }

        _fs.renameSync(source, destination);
        res.json({ success: true, message: "Renamed successfully" });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

app.post("/api/minecraft/files/delete", async (req, res) => {
    try {
        const b = await _body(req);
        if (typeof b.path !== "string" || !b.path.trim()) {
            return res.status(400).json({ error: "Invalid path" });
        }

        const root = _fs.realpathSync(ORIGINAL_MC_DIR);
        const target = _safe(b.path);

        if (!_fs.existsSync(target) || _path.resolve(target) === _path.resolve(root)) {
            return res.status(400).json({ error: "Cannot delete this item" });
        }

        const real = _fs.realpathSync(target);
        if (real !== root &&
            !real.toLowerCase().startsWith((root + _path.sep).toLowerCase())) {
            return res.status(400).json({ error: "Outside server directory" });
        }

        _fs.rmSync(target, { recursive: true, force: false });
        res.json({ success: true, message: "Deleted successfully" });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});
app.get("/api/minecraft/console", (req, res) => {
    try {
        const f = _safe("logs/latest.log");
        const size = _fs.statSync(f).size;
        const len = Math.min(size, 200000);
        const fd = _fs.openSync(f, "r");
        const buf = Buffer.alloc(len);
        _fs.readSync(fd, buf, 0, len, size - len);
        _fs.closeSync(fd);
        const lines = buf.toString("utf8").split(/\r?\n/).slice(-(Number(req.query.lines) || 200));
        res.json({ lines });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post("/api/minecraft/console/command", async (req, res) => {
    try {
        const b = await _body(req);
        if (!b.command || typeof b.command !== "string") return res.status(400).json({ error: "No command" });
        res.json({ success: true, response: await _rcon(b.command.replace(/^\//, "")) });
    } catch (e) { res.status(500).json({ error: "Command failed: " + e.message }); }
});
// END WUSHUHOST ORIGINAL SERVER IMPORT

// Keep API failures in JSON so browser clients never try to parse an HTML 404/error page.
app.use("/api", (error, req, res, next) => {
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500
        ? error.status
        : 500;
    if (status >= 500) console.error("API request failed.");
    res.status(status).json({
        error: status === 413 ? "Request body is too large." :
            status >= 500 ? "Request failed." : "Invalid API request."
    });
});

app.use("/api", (req, res) => {
    res.status(404).json({ error: "API route not found." });
});

app.listen(PORT, "127.0.0.1", () => {
    console.log("================================");
    console.log("       WUSHUHOST ONLINE");
    console.log("================================");
    console.log("Website: http://localhost:" + PORT);
    console.log("Minecraft API: /api/minecraft/status");
});







