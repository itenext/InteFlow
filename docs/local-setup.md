# Run InteFlow on your own PC (no Docker)

This guide installs InteFlow on one computer, step by step. It is written for **Windows 10 or 11**; macOS and Linux notes are at the end. Docker is not needed.

You install three programs once (Node.js, PostgreSQL, Git), then one command, `npm run setup`, does the rest: it creates the settings file, the database, the tables and the Admin account.

Time needed: about 20 minutes, most of it downloads.

## 1. Install Node.js

1. Open <https://nodejs.org> and download **Node.js 24 LTS** (the "LTS" button), Windows Installer (`.msi`).
2. Run it and keep every default. You do **not** need the "Tools for native modules" option.

## 2. Install PostgreSQL

1. Open <https://www.postgresql.org/download/windows/> and click **Download the installer** (from EDB). Pick **PostgreSQL 17** for Windows x86-64.
2. Run it and keep the defaults, with these notes:
   - **Components**: keep _PostgreSQL Server_ and _Command Line Tools_. pgAdmin is optional. Untick _Stack Builder_.
   - **Password**: choose a password for the superuser `postgres` and **write it down**. Setup asks for it once.
   - **Port**: keep `5432`.
3. Finish. PostgreSQL now starts by itself every time Windows starts.

## 3. Install Git

Download from <https://git-scm.com/download/win> and keep every default.

## 4. Open a terminal and check

Open **PowerShell** (Start menu, type `PowerShell`). Close and reopen it if it was open during the installs. Then run:

```powershell
node -v
npm -v
git --version
```

You should see `v24.x.x` (or `v22.12` or newer), `11.x.x` and a Git version.

- `npm -v` shows `10.x.x`: run `npm install -g npm@11`, reopen PowerShell.
- **"running scripts is disabled on this system"**: run this once, answer `Y`, and try again:

  ```powershell
  Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
  ```

## 5. Get the code

Pick a folder for it, for example your Documents folder:

```powershell
cd $HOME\Documents
git clone https://github.com/itenext/InteFlow.git
cd InteFlow
```

Git asks you to sign in to GitHub the first time, because the repository is private. Use the account that has access to `itenext/InteFlow`.

## 6. Install dependencies

```powershell
npm install
```

This takes a few minutes the first time. Warnings about funding or deprecated packages are fine.

## 7. Run the setup

```powershell
npm run setup
```

It checks everything and asks only what it needs. A first run looks like this:

```
▸ Settings file (.env)
  ✓ Created .env with a new random sign-in secret

▸ Database (PostgreSQL)
  ! Could not open the InteFlow database: password authentication failed for user "inteflow"
    InteFlow can create its own database user and database for you.
  Create them now? (Y/n): Y
  Superuser name [postgres]:            <- press Enter
  Password for "postgres": ********     <- the password from step 2 (not shown as you type)
  ✓ Created database user "inteflow"
  ✓ Created database "inteflow"
  ✓ Saved the new database password in .env

▸ Creating and updating the database tables
  ✓ Database tables are up to date

▸ Admin account
  Admin email: you@intenext.com
  Admin full name: Your Name
Admin account created.
  Email:              you@intenext.com
  Temporary password: Ab3d-Ef4g-Hj5k
```

**Write the temporary password down.** It is shown only once. InteFlow has exactly one Admin.

The setup is safe to run again at any time: it keeps your settings and data and only does what is missing.

## 8. Start InteFlow

For everyday use:

```powershell
npm run local
```

It updates the database tables, builds the app (a minute or two) and starts it. It is ready when you see both:

```
[api] ... InteFlow API running at http://localhost:4000/api/v1
[web] ✓ Ready in ...
```

Open <http://localhost:3000> in your browser and sign in with the Admin email and the temporary password. InteFlow then asks you to choose your own password.

Keep the PowerShell window open while you use InteFlow. Stop it with **Ctrl + C**.

Next time, open PowerShell and run:

```powershell
cd $HOME\Documents\InteFlow
npm run local
```

If you change code, use `npm run dev` instead: it reloads on every change, but pages open more slowly.

## 9. Add the team

As the Admin, open **Team** and invite the nine Team Members. Each invite shows a temporary password once; share it with that person.

While InteFlow runs on one PC, only that PC can open it at `http://localhost:3000`. Access for the whole team comes with hosting (later in Stage 8).

## 10. Back up your data

```powershell
npm run db:backup
```

This saves the whole database, and the uploaded files, into the `backups` folder:

```
  ✓ Database saved: backups/inteflow_2026-12-15_084600.dump (74 KB)
  ✓ Uploaded files saved: backups/inteflow_2026-12-15_084600_files
```

Copy the `backups` folder to another drive or a cloud folder (OneDrive, Google Drive) regularly. A backup that exists only on the same PC is lost with that PC.

To go back to a backup (this **replaces** all current data):

1. Stop InteFlow (Ctrl + C).
2. Run, with the name of your backup file:

   ```powershell
   npm run db:restore -- backups/inteflow_2026-12-15_084600.dump
   ```

3. Type the database name (`inteflow`) when asked. Anything else cancels.

The backup tools come with PostgreSQL and are found automatically. If you see "pg_dump was not found", add this line to the `.env` file (with your PostgreSQL version number):

```
PG_BIN=C:\Program Files\PostgreSQL\17\bin
```

## Getting updates

When a new version is on GitHub:

```powershell
git pull
npm install
npm run local
```

`npm run local` applies any new database changes before it starts.

## Troubleshooting

**"PostgreSQL is not answering on localhost:5432"**
PostgreSQL is not running. Open the **Services** app (Start menu, type `Services`), find `postgresql-x64-17`, right-click, **Start**. If you installed it on another port, change `5432` in `DATABASE_URL` in `.env`.

**"Could not sign in as postgres: password authentication failed"**
The superuser password is wrong. Run `npm run setup` again and type the password chosen in step 2. If it is lost, see "Creating the database by hand" below, or reinstall PostgreSQL.

**`EADDRINUSE: address already in use :::4000` or `:3000`**
InteFlow (or another program) is already running. Close the other PowerShell window that runs it, or restart the PC.

**The dashboard shows "API: Unreachable" or "Database: Down"**
Look at the `[api]` lines in PowerShell for the error. "Database: Down" means PostgreSQL stopped: start it as above.

**Forgot the Admin password**
Stop InteFlow and run `npm run admin:reset-password`. It prints a new temporary password.

**A Team Member forgot their password**
As Admin, open **Team** and click **Reset password** on their row.

**`Too many requests` when signing in**
After 10 failed attempts for the same email, sign-in pauses for 15 minutes.

**Creating the database by hand**
Open **SQL Shell (psql)** from the Start menu (it came with PostgreSQL), press Enter for each question, type the `postgres` password, then run (choose your own password):

```sql
CREATE ROLE inteflow LOGIN CREATEDB PASSWORD 'choose-a-password';
CREATE DATABASE inteflow OWNER inteflow;
```

Then put the same password in `DATABASE_URL` in `.env`:

```
DATABASE_URL=postgresql://inteflow:choose-a-password@localhost:5432/inteflow?schema=public
```

and run `npm run setup` again.

## macOS and Linux

Everything above is the same, in **Terminal** instead of PowerShell, except installing PostgreSQL:

- **macOS** (with [Homebrew](https://brew.sh)): `brew install postgresql@17 && brew services start postgresql@17`. The superuser is your Mac user name with no password: press Enter at both setup questions.
- **Ubuntu / Debian**: `sudo apt install postgresql`. The `postgres` superuser has no password for network sign-in, so create the database by hand with `sudo -u postgres psql` and the SQL above.

## What runs where

| Part              | Address                          | Notes                                             |
| ----------------- | -------------------------------- | ------------------------------------------------- |
| Web app           | <http://localhost:3000>          | What you open in the browser                      |
| API               | <http://localhost:4000/api/v1>   | Called through the web app                        |
| API documentation | <http://localhost:4000/api/docs> | Swagger; only when `NODE_ENV` is not `production` |
| Database          | `localhost:5432`                 | PostgreSQL, database `inteflow`                   |
| Uploaded files    | `.storage` folder in InteFlow    | Private; included in `npm run db:backup`          |
| Settings          | `.env` in InteFlow               | Holds passwords: never share or commit it         |
