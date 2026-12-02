const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const session = require("express-session");
const FileStore = require("session-file-store")(session);

module.exports = function configureAuth(app) {
    const dataDir = path.join(__dirname, "data");
    const usersFile = path.join(dataDir, "users.json");
    const activityFile = path.join(dataDir, "login-activity.json");
    const sessionsDir = path.join(dataDir, "sessions");
    const DEFAULT_PERMISSIONS = ["server.view", "server.start", "server.stop"];
    const ALLOWED_PERMISSIONS = [
        ...DEFAULT_PERMISSIONS,
        "server.restart", "plugins.manage", "files.manage", "console.use"
    ];
    const MAX_ACTIVITY_EVENTS = 5000;
    const RATE_WINDOW_MS = 15 * 60 * 1000;
    const rateLimits = new Map();

    fs.mkdirSync(sessionsDir, { recursive: true });
    if (!fs.existsSync(usersFile)) fs.writeFileSync(usersFile, "[]", "utf8");
    if (!fs.existsSync(activityFile)) fs.writeFileSync(activityFile, "[]", "utf8");
    if (!process.env.SESSION_SECRET) throw new Error("SESSION_SECRET missing from .env");

    function getUsers() {
        const users = JSON.parse(fs.readFileSync(usersFile, "utf8"));
        if (!Array.isArray(users)) throw new Error("Invalid account storage.");
        return users;
    }

    function saveUsers(users) {
        const temp = usersFile + ".tmp";
        fs.writeFileSync(temp, JSON.stringify(users, null, 2), { encoding: "utf8", mode: 0o600 });
        fs.renameSync(temp, usersFile);
    }

    function publicUser(user) {
        return {
            id: user.id,
            username: user.username,
            role: user.role,
            permissions: user.role === "owner" ? ["*"] : (user.permissions || []),
            disabled: user.disabled === true,
            createdAt: user.createdAt || null,
            lastLogin: user.lastLogin || null
        };
    }

    function recordActivity(username, outcome) {
        try {
            let events = JSON.parse(fs.readFileSync(activityFile, "utf8"));
            if (!Array.isArray(events)) events = [];
            events.push({ username: String(username || "").slice(0, 24), timestamp: new Date().toISOString(), outcome });
            if (events.length > MAX_ACTIVITY_EVENTS) events = events.slice(-MAX_ACTIVITY_EVENTS);
            const temp = activityFile + ".tmp";
            fs.writeFileSync(temp, JSON.stringify(events, null, 2), { encoding: "utf8", mode: 0o600 });
            fs.renameSync(temp, activityFile);
        } catch (error) {
            console.error("Login activity storage unavailable.");
        }
    }

    function limited(key, maximum) {
        const now = Date.now();
        let entry = rateLimits.get(key);
        if (!entry || entry.resetAt <= now) {
            entry = { count: 0, resetAt: now + RATE_WINDOW_MS };
            rateLimits.set(key, entry);
        }
        entry.count += 1;
        if (rateLimits.size > 10000) {
            for (const [oldKey, oldEntry] of rateLimits) {
                if (oldEntry.resetAt <= now) rateLimits.delete(oldKey);
            }
        }
        return entry.count <= maximum;
    }

    function rateLimit(maximum, label) {
        return (req, res, next) => {
            const address = String(req.ip || req.socket?.remoteAddress || "unknown").slice(0, 80);
            if (!limited(`${label}:${address}`, maximum)) {
                if (label === "login") recordActivity(String(req.body?.username || "").trim().slice(0, 24), "failure");
                return res.status(429).json({ error: "Too many attempts. Please try again later." });
            }
            next();
        };
    }

    function requireLogin(req, res, next) {
        if (!req.session.user) return res.status(401).json({ error: "Please log in." });
        let user;
        try { user = getUsers().find(item => item.id === req.session.user.id); }
        catch (_) { return res.status(500).json({ error: "Authentication unavailable." }); }
        if (!user || user.disabled) {
            return req.session.destroy(() => res.status(401).json({ error: "Account unavailable." }));
        }
        req.session.user = publicUser(user);
        req.authUser = user;
        next();
    }

    function requireOwner(req, res, next) {
        if (!req.authUser || req.authUser.role !== "owner") {
            return res.status(403).json({ error: "Owner permission required." });
        }
        next();
    }

    app.use(session({
        name: "wushuhost.sid",
        secret: process.env.SESSION_SECRET,
        store: new FileStore({ path: sessionsDir, ttl: 604800, retries: 0, logFn: function () {} }),
        resave: false,
        saveUninitialized: false,
        cookie: {
            httpOnly: true,
            sameSite: "lax",
            secure: process.env.COOKIE_SECURE === "true",
            maxAge: 7 * 24 * 60 * 60 * 1000
        }
    }));

    const sendDashboard = (req, res, next) => {
        if (!req.session.user) return res.redirect("/login.html");
        let user;
        try { user = getUsers().find(item => item.id === req.session.user.id); }
        catch (_) { return res.status(503).send("Authentication unavailable."); }
        if (!user || user.disabled) {
            return req.session.destroy(() => res.redirect("/login.html"));
        }
        req.session.user = publicUser(user);
        res.sendFile(path.join(__dirname, "public", "index.html"));
    };
    app.get("/", sendDashboard);
    app.get("/index.html", sendDashboard);
    app.get("/setup.html", (req, res) => res.status(404).send("Not found."));

    // The legacy setup endpoint is retired; Owner accounts are never created publicly.
    app.post("/api/auth/setup-owner", (req, res) => res.status(404).json({ error: "Not found." }));

    app.post("/api/auth/register", rateLimit(5, "register"), async (req, res) => {
        let username = "";
        try {
            username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
            const password = typeof req.body?.password === "string" ? req.body.password : "";
            if (!/^[a-zA-Z0-9_-]{3,24}$/.test(username)) {
                return res.status(400).json({ error: "Username must be 3–24 letters, numbers, underscores, or hyphens." });
            }
            if (username.toLowerCase() === "owner") {
                return res.status(400).json({ error: "That username is reserved." });
            }
            if (password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
                return res.status(400).json({ error: "Password must contain 12–72 UTF-8 bytes." });
            }

            const users = getUsers();
            if (users.some(user => user.username.toLowerCase() === username.toLowerCase())) {
                return res.status(409).json({ error: "Username already exists." });
            }
            const passwordHash = await bcrypt.hash(password, 12);
            // Recheck after hashing to avoid duplicate accounts if requests overlap.
            const currentUsers = getUsers();
            if (currentUsers.some(user => user.username.toLowerCase() === username.toLowerCase())) {
                return res.status(409).json({ error: "Username already exists." });
            }
            const user = {
                id: crypto.randomUUID(), username, passwordHash, role: "user",
                permissions: [...DEFAULT_PERMISSIONS], disabled: false,
                createdAt: new Date().toISOString(), lastLogin: null
            };
            currentUsers.push(user);
            saveUsers(currentUsers);
            return res.status(201).json({ success: true, message: "Account created. You can now sign in." });
        } catch (_) {
            return res.status(500).json({ error: "Could not create account." });
        }
    });

    app.post("/api/auth/login", rateLimit(10, "login"), async (req, res) => {
        const suppliedName = typeof req.body?.username === "string" ? req.body.username.trim().slice(0, 24) : "";
        try {
            const password = typeof req.body?.password === "string" ? req.body.password : "";
            const user = getUsers().find(item => item.username.toLowerCase() === suppliedName.toLowerCase());
            if (!user || user.disabled || !(await bcrypt.compare(password, user.passwordHash))) {
                recordActivity(user?.username || suppliedName, "failure");
                return res.status(401).json({ error: "Invalid username or password." });
            }
            req.session.regenerate(error => {
                if (error) return res.status(500).json({ error: "Login failed." });
                req.session.user = publicUser(user);
                req.session.save(saveError => {
                    if (saveError) return res.status(500).json({ error: "Login failed." });
                    try {
                        const latestUsers = getUsers();
                        const latestUser = latestUsers.find(item => item.id === user.id);
                        if (!latestUser || latestUser.disabled) {
                            return req.session.destroy(() => res.status(401).json({ error: "Invalid username or password." }));
                        }
                        latestUser.lastLogin = new Date().toISOString();
                        saveUsers(latestUsers);
                        req.session.user = publicUser(latestUser);
                        recordActivity(latestUser.username, "success");
                        return res.json({ success: true, user: publicUser(latestUser) });
                    } catch (_) {
                        return res.status(500).json({ error: "Login failed." });
                    }
                });
            });
        } catch (_) {
            return res.status(500).json({ error: "Login failed." });
        }
    });

    app.get("/api/auth/me", (req, res) => {
        if (!req.session.user) return res.json({ authenticated: false });
        let user;
        try { user = getUsers().find(item => item.id === req.session.user.id); }
        catch (_) { return res.status(500).json({ error: "Authentication unavailable." }); }
        if (!user || user.disabled) {
            return req.session.destroy(() => res.json({ authenticated: false }));
        }
        req.session.user = publicUser(user);
        res.json({ authenticated: true, user: publicUser(user) });
    });

    app.post("/api/auth/logout", (req, res) => {
        req.session.destroy(() => {
            res.clearCookie("wushuhost.sid");
            res.json({ success: true });
        });
    });

    app.get("/api/accounts", requireLogin, requireOwner, (req, res) => {
        res.json({ users: getUsers().map(publicUser) });
    });

    app.post("/api/accounts", requireLogin, requireOwner, async (req, res) => {
        try {
            const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
            const password = typeof req.body?.password === "string" ? req.body.password : "";
            if (!/^[a-zA-Z0-9_-]{3,24}$/.test(username) || username.toLowerCase() === "owner") {
                return res.status(400).json({ error: "Invalid username." });
            }
            if (password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
                return res.status(400).json({ error: "Password must contain 12–72 UTF-8 bytes." });
            }
            if (req.body?.role !== "user") return res.status(400).json({ error: "Invalid account role." });
            const users = getUsers();
            if (users.some(user => user.username.toLowerCase() === username.toLowerCase())) {
                return res.status(409).json({ error: "Username already exists." });
            }
            const passwordHash = await bcrypt.hash(password, 12);
            const currentUsers = getUsers();
            if (currentUsers.some(user => user.username.toLowerCase() === username.toLowerCase())) {
                return res.status(409).json({ error: "Username already exists." });
            }
            const user = {
                id: crypto.randomUUID(), username, passwordHash, role: "user",
                permissions: [...DEFAULT_PERMISSIONS], disabled: false,
                createdAt: new Date().toISOString(), lastLogin: null
            };
            currentUsers.push(user);
            saveUsers(currentUsers);
            res.status(201).json({ success: true, user: publicUser(user) });
        } catch (_) {
            res.status(500).json({ error: "Could not create account." });
        }
    });

    app.patch("/api/accounts/:id/permissions", requireLogin, requireOwner, (req, res) => {
        const permissions = req.body?.permissions;
        if (!Array.isArray(permissions) || permissions.some(item => !ALLOWED_PERMISSIONS.includes(item))) {
            return res.status(400).json({ error: "Invalid permissions list." });
        }
        const users = getUsers();
        const user = users.find(item => item.id === req.params.id);
        if (!user || user.role === "owner") return res.status(404).json({ error: "Account not found." });
        user.permissions = [...new Set(permissions)];
        saveUsers(users);
        res.json({ success: true, user: publicUser(user) });
    });

    app.patch("/api/accounts/:id/disable", requireLogin, requireOwner, (req, res) => {
        if (typeof req.body?.disabled !== "boolean") return res.status(400).json({ error: "Invalid account status." });
        const users = getUsers();
        const user = users.find(item => item.id === req.params.id);
        if (!user || user.role === "owner") return res.status(404).json({ error: "Account not found." });
        user.disabled = req.body.disabled;
        saveUsers(users);
        res.json({ success: true });
    });

    app.delete("/api/accounts/:id", requireLogin, requireOwner, (req, res) => {
        const users = getUsers();
        const user = users.find(item => item.id === req.params.id);
        if (!user || user.role === "owner") return res.status(404).json({ error: "Account not found." });
        saveUsers(users.filter(item => item.id !== req.params.id));
        res.json({ success: true });
    });

    app.get("/api/login-activity", requireLogin, requireOwner, (req, res) => {
        try {
            const events = JSON.parse(fs.readFileSync(activityFile, "utf8"));
            const safeEvents = Array.isArray(events) ? events.slice(-1000).reverse() : [];
            res.json({ events: safeEvents });
        } catch (_) {
            res.status(500).json({ error: "Could not load login activity." });
        }
    });

    app.use("/api/minecraft", requireLogin);
    app.use("/api/minecraft", (req, res, next) => {
        if (req.authUser?.role === "owner") return next();
        const routes = [
            ["GET", "/status", "server.view"], ["GET", "/control/status", "server.view"],
            ["POST", "/start", "server.start"], ["POST", "/stop", "server.stop"],
            ["POST", "/restart", "server.restart"], ["GET", "/plugins", "plugins.manage"],
            ["POST", "/plugins/upload", "plugins.manage"], ["GET", "/files", "files.manage"],
            ["GET", "/files/read", "files.manage"], ["POST", "/files/write", "files.manage"],
            ["POST", "/files/create", "files.manage"], ["POST", "/files/rename", "files.manage"],
            ["POST", "/files/delete", "files.manage"], ["GET", "/console", "console.use"],
            ["POST", "/console/command", "console.use"]
        ];
        const route = routes.find(item => item[0] === req.method && item[1] === req.path);
        if (route && (req.session.user.permissions || []).includes(route[2])) return next();
        return res.status(403).json({ error: "You do not have permission to perform this action." });
    });
    console.log("WushuHost authentication initialized.");
};
