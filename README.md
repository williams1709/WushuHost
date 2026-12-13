# WushuHost

WushuHost is a local Node.js and Express web dashboard for managing a Minecraft server. It serves a browser interface from `public/`, provides account and session based authentication, and uses Minecraft RCON for server status, commands, file operations, and plugin management.

## Requirements

- Node.js and npm
- A Minecraft server configured for RCON if you want to use the Minecraft controls
- Git for source control

The web app can run without a reachable Minecraft server, but Minecraft actions will be unavailable.

## Installation

From the project directory, install the dependencies recorded in the lockfile:

```sh
npm install
```

Create a local `.env` file in the project root. Keep it private and do not commit it. Set the values required by your setup:

```dotenv
PORT=3000
SESSION_SECRET=replace-with-a-long-random-secret
COOKIE_SECURE=false
RCON_HOST=127.0.0.1
RCON_PORT=25575
RCON_PASSWORD=replace-with-your-rcon-password
```

Use a strong, unique `SESSION_SECRET`. Set `COOKIE_SECURE=true` when serving the site over HTTPS. RCON settings must match your Minecraft server configuration. Never put actual passwords or tokens in source files or documentation.

The owner account creation utility (`create-owner.js`) reads `WUSHU_OWNER_USERNAME` and `WUSHU_OWNER_PASSWORD` from its process environment. It requires the local `data/users.json` file to contain an empty array and refuses to overwrite existing accounts. Supply those variables privately when initializing an installation; do not put them in Git.

## Start the website

```sh
npm start
```

Open <http://localhost:3000>. The Windows `start-website.bat` and `start-website.ps1` scripts also run the website with npm.

## Local development

Edit the Express application in `server.js` and `auth.js`, and the browser application in `public/`. The project also has a root `style.css` and Windows helper scripts. `data/`, `.env`, backups, logs, Minecraft server files, and `node_modules/` are local runtime material and are excluded from source control.

The current Minecraft start script points to a machine-specific server folder. Update that local path for your computer before using the script on another machine. Do not publish machine-specific paths or private server data.

## GitHub update workflow

The Git repository uses the `main` branch. Once a GitHub remote has been configured and its identity verified:

1. Review changes with `git status` and inspect each diff with `git diff`.
2. Stage only intended source and documentation files, for example `git add server.js auth.js public package.json package-lock.json README.md .gitignore`.
3. Review the staged list with `git diff --cached --name-only` and the staged content with `git diff --cached` before committing.
4. Commit the reviewed changes with `git commit -m "Describe the change"`.
5. Get remote updates with `git pull --ff-only origin main`.
6. Send local commits with `git push -u origin main` after confirming the remote is the intended repository.

Never use force push for routine updates. Keep secrets, user records, session files, Minecraft worlds, and backups out of commits.
