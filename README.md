# Treeni

Finnish single-owner training diary for a personal 25-week ultra programme. The browser displays today's plan, weekly goals, recorded activities, race pacing and the route in 3D. The Node API handles private data, Garmin, Intervals.icu and optional OpenAI coaching.

## Deploy

1. In Supabase, open **Authentication → Users → Add user**. Create a confirmed user for yourself and copy the user UID. Use a unique password. Disable public signups if this project is dedicated to Treeni.
2. Open **SQL Editor**, paste [supabase/setup.sql](supabase/setup.sql), replace `REPLACE_WITH_OWNER_UID` with your UID and run once. Keep the quotes around the UID. Supabase Auth validates the session and row-level security limits access to the owner. The script creates an empty row and cannot replace a previous diary.
3. In [Vercel](https://vercel.com/new), import this GitHub project. Keep the repository root as the project root and use the **Other** preset with Node 24. The included configuration builds the static site into `public` and serves the API with Vercel Functions.
4. Add the two required **Production** environment variables from the Supabase project's Connect dialog or API keys settings. Keep production credentials out of previews. Deploy and sign in with the Supabase Auth user you created.
5. On the first visit, choose the private `.treeni` file on your computer. The import runs only when the diary is empty. Check the programme dates, workouts and weekly totals. The local and cloud diaries are independent after this import. Keep the local copy until you have verified the cloud diary.

## Environment variables

| Name | Use |
| --- | --- |
| `SUPABASE_URL` | Required. Project API URL in the form `https://<project-ref>.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | Required. Publishable key for Auth and the row-protected Data API. The older `SUPABASE_ANON_KEY` is also accepted. |
| `GARMIN_API_KEY` | Optional. Garmin Connect personal API key for sync. |
| `INTERVALS_API_KEY` | Optional. Calendar exports and watch transfers through Intervals.icu. |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | Optional. API usage is billed separately. Enable automatic coaching in the app after importing. |
| `SUPABASE_SECRET_KEY` | Optional. Server-only secret key for unattended jobs, bypasses RLS. Only needed for the scheduled refresh or protected summary. |
| `CRON_SECRET` | Optional. Random secret of at least 32 characters for automated morning refresh. |
| `BRIEF_SECRET` | Optional. Separate random secret of at least 32 characters for a read-only summary integration. |

Redeploy after changing variables. Do not put keys in source code, environment files committed to Git, chat messages or URL parameters. Leave optional integrations unset until needed. Only give the server secret to a trusted production deployment.

## Private migration

Node 24 can read the original Windows app's SQLite database without starting the app. In this repository, run the following command and supply the original application directory.

```powershell
node scripts/export.mjs "C:\path\to\Treeni"
```

The export is written to the original app's `data` directory. The private file includes training programmes, activities, calendar edits, race notes if present, coaching history and the historical comparison. It excludes saved keys and the LAN login token. Do not upload it to GitHub. Protect it as personal data. Use `--check` to validate without writing a file. Coaching is off after the import to avoid duplicate charges.

## Synchronization and summary

Opening the app refreshes Garmin when the last sync is at least 15 minutes old. It checks again every 15 minutes while visible. Use **Päivitä** for a manual refresh. Writes take a temporary database lease to keep calendar and AI work from running twice on overlapping requests.

The optional morning job runs on the production deployment during the 04 UTC hour and stays idle without both service and cron secrets. This prepares data for the Finnish morning. Vercel Hobby scheduling has an hour of precision. The endpoint `GET /api/treeni?op=brief` returns the saved summary only with `Authorization: Bearer <BRIEF_SECRET>` and the configured server key. A trusted delivery integration is still needed for a phone notification. Keep using any existing local reminder until that is connected.

## Development

Run `npm test` on Node 24. Tests simulate Supabase and use generated training data. Run `npm run build` to generate the browser bundle. Only `public` is the static output. Programme files, local databases, personal exports and API keys must stay outside the deployment. The race map lists its data sources and [third-party licenses](public/reitti/licenses.txt).
