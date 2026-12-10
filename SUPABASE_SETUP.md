# Supabase setup (GitHub Pages)

Ang app ay gumagamit ng Supabase Auth at Supabase Database para sa 3 forms at per-user records.

## 1) Auth settings
- Authentication > Providers > Email: **Enable**
- Para mabilis mag-test, i-off muna ang **Confirm email**
- Sa Authentication > URL Configuration, idagdag ang GitHub Pages URL bilang Site URL/Redirect URL:
  `https://ecleoart22-cmd.github.io/coa_form/`

## 2) Database
- Buksan ang Supabase SQL Editor.
- I-run ang [`supabase_setup.sql`](./supabase_setup.sql).
- Gumagawa ito ng `public.form_records` table, indexes, updated timestamp trigger, at RLS policies.

## 3) API keys
Naka-configure na sa [`js/supabase-config.js`](./js/supabase-config.js):
- Project URL
- Publishable/anon key

Gamitin lamang ang publishable/anon key sa frontend. Hindi dapat ilagay ang service-role key sa GitHub Pages.

## 4) Test
- Buksan ang `login.html`, gumawa ng account, at mag-sign in.
- Buksan ang Records at i-save ang anumang form.
- Ang records ay nakikita lamang ng naka-login na user.
- Kung wala ang Supabase o table, ang app ay gumamit ng local browser storage at magpapakita ng error.
