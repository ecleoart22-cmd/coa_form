# Supabase setup (para gumana ang login + records sa GitHub Pages)

GitHub Pages ay static lang (HTML/CSS/JS). Kaya gumagana dito ang Supabase (Auth + Database) pero **hindi** PHP/MySQL.

## 1) Gumawa ng Supabase project
1. https://supabase.com -> New project
2. Hintayin matapos i-provision.

## 2) I-run ang SQL (ito ang pinaka-importante)
1. Supabase Dashboard -> **SQL Editor**
2. New query
3. Copy-paste ang laman ng `supabase_setup.sql` (buong file)
4. Run

## 3) Auth settings (para makapag-login)
Dashboard -> **Authentication** -> Providers -> Email
- Enable Email
- Para madaling testing: i-off muna ang **Confirm email** (pwede mo i-on later)

## 4) Kunin ang API keys (SAFE sa frontend)
Dashboard -> **Project Settings** -> **API**
- Project URL
- **anon / publishable key** (ito lang)

Huwag gamitin/ilagay ang `service_role` key.

## 5) Ilagay ang config sa code
Edit `js/supabase-config.js`:
```js
window.SUPABASE_URL = 'https://YOUR-PROJECT-ref.supabase.co';
window.SUPABASE_ANON_KEY = 'YOUR_ANON_KEY';
```

## 6) Push / Deploy
- Commit + push to `main` (GitHub Pages).
- Open: `https://ecleoart22-cmd.github.io/coa_form/login.html`

## 7) Test
- Create account (Gmail)
- Sign in
- Save a record -> dapat lumabas sa Supabase table `form_records`

## Notes
- Records are per-user (RLS). Ibang account = ibang records.
- Local/offline mode (no Supabase config) still works for browser-only drafts, pero hindi cloud login.
