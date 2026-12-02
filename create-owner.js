const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");

(async () => {
    const username = process.env.WUSHU_OWNER_USERNAME;
    const password = process.env.WUSHU_OWNER_PASSWORD;
    const file = path.join(__dirname, "data", "users.json");

    if (!/^[a-zA-Z0-9_-]{3,24}$/.test(username || "")) {
        throw new Error("Username must be 3-24 valid characters.");
    }

    if (!password || password.length < 12) {
        throw new Error("Password must be at least 12 characters.");
    }

    const users = JSON.parse(fs.readFileSync(file, "utf8"));

    if (users.length !== 0) {
        throw new Error("An account already exists. No changes made.");
    }

    const owner = {
        id: crypto.randomUUID(),
        username,
        passwordHash: await bcrypt.hash(password, 12),
        role: "owner",
        disabled: false,
        createdAt: new Date().toISOString()
    };

    fs.writeFileSync(file + ".tmp", JSON.stringify([owner], null, 2));
    fs.renameSync(file + ".tmp", file);

    console.log("OWNER ACCOUNT CREATED SUCCESSFULLY!");
    console.log("Username:", username);
})().catch(error => {
    console.error("ERROR:", error.message);
    process.exitCode = 1;
});
