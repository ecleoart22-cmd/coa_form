# Host COA GAM (with working Login + MySQL)

GitHub Pages **cannot** run PHP/MySQL, so login will not work there.
To make login work online, host this project on a **PHP + MySQL** host.

## Option A (recommended): Free PHP+MySQL hosting (InfinityFree)
1. Create an account and a hosting site at https://infinityfree.com
2. In the hosting control panel, create a **MySQL database**.
   - Note: **DB Host**, **DB Name**, **DB User**, **DB Password** (from the panel).
3. Export your local MySQL data (on your PC, XAMPP MySQL running):
   - Run in PowerShell:
     `& "C:\xampp\mysql\bin\mysqldump.exe" -uroot --databases coa_gam_system --routines --triggers --single-transaction --result-file="C:\Users\user\OneDrive\Desktop\basic\sql\coa_gam_system_hosting_dump.sql"`
   - Then in hosting **phpMyAdmin** import that `.sql` file.
   - (If starting fresh, you can skip import — the app auto-creates tables on first run.)
4. Upload the project files to the site's `htdocs/` (File Manager or FTP):
   - upload everything in this folder (including `api/`, `css/`, `js/`, `login.html`, `index.html`, `logo.jpg`)
   - do **NOT** upload `api/config.local.php` with your local secrets.
5. On the host, create `api/config.local.php` (copy from `api/config.local.example.php`) and set:
   - `DB_HOST` = host's MySQL hostname
   - `DB_NAME` = your hosting DB name
   - `DB_USER` = your hosting DB user
   - `DB_PASS` = your hosting DB password
6. Open your site URL:
   - `https://YOUR-DOMAIN/login.html`
   - Create/sign in with a `@gmail.com` account (saved in MySQL).

## Option B: Temporary public URL to YOUR PC (quick demo)
This uses your current XAMPP + MySQL (already working).
1. Keep XAMPP **Apache** and **MySQL** running.
2. Install a tunnel (Cloudflare Tunnel / ngrok) and expose:
   - `http://localhost/coa-gam/`
3. Share the tunnel URL + `/login.html`.
Note: works only while your PC is on.

## Notes
- Passwords are stored as hashes (not plain text).
- Do not commit `api/config.local.php` (it contains DB password). `.gitignore` already ignores it.
