# Treeni

Finnish single-owner training diary for a personal 25-week ultra programme. The browser displays today's plan, weekly goals, recorded activities, race pacing and the route in 3D. The Node API handles private data, Garmin, Intervals.icu and optional OpenAI coaching.

## Garmin workout interpretation

The activity editor lets the athlete confirm a workout’s purpose separately from physiological intensity and programme completion. Full PK credits the recorded duration and keeps incidental climbs out of hill-work credit unless the athlete specifies hill minutes. In a mixed, VK or MK session, manual PK minutes include warm-up and easy recoveries once. The estimate flag marks an approximate split. A confirmed set records its repetition count and distance without inventing a duration. A core-only session counts once regardless of rounds and leaves strength credit at zero. Resetting the corrections restores automatic estimates. With automatic coaching enabled, select **Siirrä AI-arvio myöhemmäksi** to defer paid reassessment for one save. The next regular coaching cycle includes the new data. The private morning view links to `/?review=1` for reviewing multiple recordings. This view skips automatic refresh on entry and defers the coach for both activity notes and effect corrections. Explicit analysis actions and the ordinary diary keep their usual behaviour. Weekly target bars never mark a prescribed set complete by themselves.

For automatic PK estimates the diary counts each valid active HR sample below 160 bpm, weighted by elapsed time. Exactly 160 bpm is outside PK. Endurance activities use time at or above the boundary as the intensity estimate. The threshold is independent of the watch's zone settings. Missing readings, pauses and gaps over 15 seconds do not count. The stored `hrTime` contains only the threshold, measured seconds and PK seconds. Warm-ups and drills are phase descriptions and do not change these totals.

For older activities without a trace, a recorded peak below the boundary supports an estimate for the whole workout. Otherwise the diary falls back to Z1–2 and Z4–5 estimates for endurance sports. Average HR alone cannot establish time below the boundary. Manually entered PK and intensity minutes take precedence.

Open a saved activity and expand **Garmin** under **Vaikutus viikkoon**. The private morning view also includes the last seven days of Garmin observations. An observed pattern can contribute to weekly goals without marking the corresponding Simpanen set complete. The activity editor accepts manual corrections, including zero.

A successful list sync can request summaries and original recordings for at most three eligible activities in the last 28 days, newest first. The additional requests have a shared eight-second budget. Availability, rate limits and previously processed files affect which activities get enriched. Individual failures leave the complete list usable. Garmin's corrected strength totals take priority over watch data. A recording marked as trimmed skips the original file. The cloud can supplement recent runs with streams from Intervals.icu matched by Garmin ID and date.

Original FIT files are processed in memory. Persisted observations are allowlisted aggregates. Coordinates and raw sensor arrays stay out of the diary, Windows transfer and coaching payload. When coaching is enabled, new evidence can trigger reassessment. Confirmed and rejected links take priority over automatic proposals.

The analysis checks recorded work and recovery laps first. Without a marked set, it looks for repeated changes relative to the athlete's own surrounding pace or power. Five-second windows help filter isolated spikes. Missing data, pauses and long gaps split the signal. Heuristics can miss mixed sets or misinterpret changes on technical trails. Hill time measures sustained uphill movement separately. Heart-rate and power zones overlap and are never summed. Tests use synthetic data and mocked providers. Run `npm test` on Node 24.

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
| `INTERVALS_API_KEY` | Optional. Read completed Garmin activities on a temporary Garmin failure. Also used for explicit calendar exports and watch transfers. |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | Optional. API usage is billed separately. Enable automatic coaching in the app after importing. |
| `TREENI_JOB_KEY` | 32 random bytes encoded as hex. Production secret for the morning job. Only its SHA-256 digest goes in SQL. |
| `VAPID_PRIVATE_KEY` | P-256 private scalar encoded in base64url. Required for opt-in phone notifications. |

Redeploy after changing variables. Do not put keys in source code, environment files committed to Git, chat messages or URL parameters. Leave optional integrations unset until needed. Only give the server secret to a trusted production deployment.

## Private migration

Node 24 can read the original Windows app's SQLite database without starting the app. In this repository, run the following command and supply the original application directory.

```powershell
node scripts/export.mjs "C:\path\to\Treeni"
```

The export is written to the original app's `data` directory. The private file includes training programmes, activities, calendar edits, race notes if present, coaching history and the historical comparison. It excludes saved keys and the LAN login token. Do not upload it to GitHub. Protect it as personal data. Use `--check` to validate without writing a file. Coaching is off after the import to avoid duplicate charges.

## Synchronization and summary

The private morning page stays read-only on load. **Päivitä harjoitukset** syncs completed activities without running the coach or making calendar requests. The regular diary and scheduled coach retain their own settings.

The scheduled morning job, diary refresh and phone button all try Garmin directly. On a network error, rate limit or server failure, the cloud can read the owner's completed Garmin workouts through Intervals.icu. In Intervals.icu, enable **Settings → Connections → Garmin Connect → Download activities**. No computer needs to be running. Use **Harjoitusten pilviyhteys** to check coverage without importing. An empty or restricted response leaves the last measurements in place and shows a warning.

The backup queries the latest 28 calendar days. It only adds missing Garmin IDs, ignores Strava and stores no routes or workout text from Intervals.icu. Moving time (elapsed time when moving time is absent), distance and elevation may differ from Garmin. Direct sync replaces these estimates on recovery and preserves the owner's edits. The direct and alternate timestamps stay separate. While the alternate route is working, automatic refresh retries the direct route after one hour. Manual refresh can check sooner, subject to provider rate limits.

If direct authentication fails, the Windows companion can create an encrypted `.garminsync` file from a fresh Garmin fetch with `node brief.mjs --fresh --garmin-package`. On the private morning page choose **Tuo Garmin-harjoitukset Windowsista**. The signed-in owner can backfill the last seven calendar days within 30 minutes. Both installations need the same Garmin key. This action only adds missing measurements and keeps the direct sync clock separate. No keys, workout names, tracks, calendar data or local notes are included. Keep transfer files private.

Opening the app refreshes Garmin when the last sync is at least 15 minutes old. It checks again every 15 minutes while visible. Use **Päivitä** for a manual refresh. Writes take a temporary database lease to keep calendar and AI work from running twice on overlapping requests.

Garmin sessions with more than an hour left are reused across requests. The diary stores the session encrypted with a key derived from the configured Garmin API key. The browser never receives the session. A change of API key invalidates the cache. Automatic checks wait 15 minutes after a failed attempt. Rate limits also apply to manual refreshes. If Garmin returns a server error, Treeni keeps the last complete sync and hides stale coach suggestions until a successful refresh. A server error alone is no reason to replace the API key.

Open **Aamukooste** or `/?aamu=1` for the owner-only daily brief. Reading this page makes no model calls. The calendar connection check in **Asetukset** is read-only. Activating coaching from the same page starts paid API calls. Disable the local coach when switching to cloud coaching to avoid duplicate charges.

After deploying, run [supabase/morning.sql](supabase/morning.sql) as the database administrator. Check the production URL and substitute only the SHA-256 hex digest of the UTF-8 job key. Supabase Cron uses Helsinki time with a daylight-saving guard. At 07:45 it updates Garmin and, when enabled, the coach. At 08:00 it sends a content-free push to subscribed devices. A second attempt seven minutes later handles missed jobs. The server must present both a short-lived single-use ticket and its production secret to claim the diary. This path does not need a Supabase admin key. To verify refresh without sending a notification run `select treeni_internal.dispatch(true)` and check for a completed test job in `treeni_internal.jobs`.

On iPhone add the site to the Home Screen, launch it there, sign in and choose **Asetukset → Aamukooste → Ota ilmoitukset käyttöön**. Each device receives one confirmation push. Remove the subscription in Settings before giving up a device. Notification payloads contain no training data. The older bearer-protected integrations for brief and cron remain inactive unless separately configured.

## Development

Run `npm test` on Node 24. Tests simulate Supabase and use generated training data. Run `npm run build` to generate the browser bundle. Only `public` is the static output. Programme files, local databases, personal exports and API keys must stay outside the deployment. The race map lists its data sources and [third-party licenses](public/reitti/licenses.txt).

### Korkeusprofiili ja arvioidut nousuosuudet

Avaa **Treenit ja kehitys → Toteutuneet → Garmin-harjoitus → Avaa korkeusprofiili**.
Näkymä käyttää Intervals.icu-yhteyttä myös silloin, kun harjoituksen perustiedot
ovat tulleet suoraan Garminista tai Windows-siirrosta. Harjoituksen pitää löytyä
Intervals.icu:sta vastaavalla Garmin-tunnisteella ja päivämäärällä.

Käyrä näyttää korkeuden suhteessa lähtöpisteeseen kuluneen ajan mukaan. Oranssit
alueet ja nousulista käyttävät samaa tunnistusalgoritmia kuin harjoitusvaikutusten
mäkityöarvio (vähintään kaksi ehdot täyttävää nousua). Lista näyttää arvioidun
mäkityöajan, liikeajan, korkeuseron, keskikaltevuuden, matkan, liikeajan perusteella
lasketun keskivauhdin ja riittävän kattavan sykedatan tapauksessa keskisykkeen.
Käyrää voi tutkia hiirellä, koskettamalla, liukusäätimellä tai valitsemalla nousun.
Nousuarvio ei vahvista mäkivetoja eikä muuta omaa mäkityökirjausta.

Pisteaineisto haetaan vain kirjautuneen päiväkirjan omistajan pyynnöstä;
näytteitä ei tallenneta Supabaseen, selaimen pysyvään tallennustilaan tai
valmentajalle. Rajapinta ei hae GPS-koordinaatteja; selaimeen palautetaan
harvennettu suhteellinen korkeusprofiili sekä nousuosuuksien tunnuslukuja.
Jos näytteitä ei ole saatavilla, näkymä kertoo siitä ilman tekaistua profiilia.
Testit käyttävät synteettistä aineistoa.

## Harjoituksen osat ja PK-lenkin kesto

Avaa suorituksen tiedot ja valitse **Tarkenna määriä**, jos haluat korjata lämmittelyn tai tekniikkaosuuden keston tai vahvistaa koordinaatiot, loikat ja keskivartalon. Nolla tai valinta **Ei tehty** ohittaa arvion. Tyhjennä kenttä tai valitse **Automaattinen** palataksesi arvioon.

Alkuhölkkä sisältyy PK-aikaan kerran. Yhtäjaksoisesta Garmin-tallenteesta etsitään kevyttä aloitusta, toistuvaa liikerytmiä, pääosaa ja mahdollista paikallaan tehtyä loppuosaa. Sykealueet, vauhti, teho, askeltiheys ja saatavilla olevat juoksudynamiikan tiedot tukevat tulkintaa. Liiketyyppiä tai tarkkaa vetosarjaa ei voi aina tunnistaa. Jos vaiheraja puuttuu, minuuttimäärä voi jäädä avoimeksi.

Maanantain tai torstain klubivalinta ja siihen yhdistettävä juoksu tukevat arviota koordinaatioista ja loikista. Usean juoksun päivänä merkitse oikea suoritus klubitreeniksi. Pelkkä varaus ei kasvata toteumaa. Ohjelmassa mainittu keskivartalo näkyy mahdollisena, kunnes tallenne tai oma merkintä tukee sitä. Erillinen sunnuntain voima säilyy omana harjoituksenaan.

Viikon alkuperäinen ohjelma ja sovellettu suositus näkyvät rinnakkain. Tuoreiden ja riittävien tietojen perusteella voidaan säätää yhtä tulevaa kevyttä lenkkiä kerrallaan. Muutos on korkeintaan 15 % ja enintään 30 minuuttia. Valmentaja voi valita alkuperäisen keston, ehdotetun keston tai niiden puolivälin. Teho säilyy ennallaan. Suositus ei muuta ohjelmatiedostoja, kalenteria tai kelloon siirrettyjä harjoituksia.
