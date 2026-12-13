# Deploying Paisa (Supabase + Vercel)

This guide is for the Supabase-backed version of Paisa on the `supabase-migration`
branch. The older Node.js + SQLite server is retained in the repository for
legacy/local use; it is not the production backend for this deployment.

## 1. Before deploying

- Confirm the Supabase project is active.
- Confirm the browser app uses the project's **publishable** key in
  `js/supabase.js`. Never put a `service_role` or secret key in browser code.
- Confirm the database tables have Row Level Security enabled and policies limit
  each signed-in user to their own rows.
- Keep a backup of any data you cannot afford to lose.

## 2. Deploy to Vercel

1. Sign in to Vercel and choose **Add New → Project**.
2. Import the GitHub repository `Hashanah88/paise`.
3. Select the `supabase-migration` branch.
4. Configure it as a static site:
   - Framework preset: **Other**
   - Build command: leave empty
   - Output directory: `.`
   - Install command: leave empty
5. Deploy.

The app is plain HTML, CSS and JavaScript. The Supabase connection settings
needed by the browser are already in `js/supabase.js`; do not add a service-role
key or other secret as a Vercel environment variable.

## 3. Configure Supabase Auth URLs

After Vercel gives you the deployment URL:

1. Open the Supabase project dashboard.
2. Go to **Authentication → URL Configuration**.
3. Set **Site URL** to the production Vercel URL.
4. Add the production URL to **Redirect URLs**.
5. If you use Vercel preview deployments, add only the preview URL patterns you
   actually need.

Use HTTPS URLs for production.

## 4. Verify the live site

Before sharing the URL:

- Open the deployed site in a private/incognito window.
- Create or sign in to a test account.
- Confirm the dashboard loads and that adding, editing and deleting a test
  transaction works.
- Sign out and sign in again; confirm the data remains.
- Check that one account cannot see another account's records.
- Check the browser console for errors.

Do not use an existing account's real records for destructive testing.

## 5. Security notes

- The Supabase publishable key is designed to be visible in the browser. Database
  Row Level Security is what protects user data.
- Never expose the Supabase `service_role` key in frontend code, GitHub, or
  browser storage.
- Use strong passwords. Leaked Password Protection is not available on the
  Supabase Free plan; this is a plan limitation, not a deployment blocker.
- Review Supabase Auth settings and security/performance advisors periodically.

## 6. Updates

Push changes to the selected GitHub branch. Vercel will create a new deployment
when the branch is updated. Verify the deployment before sharing it with users.
