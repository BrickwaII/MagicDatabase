# Putting Commander Tracker online

What you end up with:

- **The website** runs on **Vercel**, free, at an address like `commander-tracker.vercel.app`. A custom domain can be added later.
- **The data** lives in a **new Google Sheet** that you own. Every game, deck and player is a row you can open and read.
- **Sign-in** is "Sign in with Google". Only emails you add on the Admin page get in.

It takes about 45 minutes, most of it clicking through Google's settings. You need your Google account and your GitHub account.

Keep one **notes file** open, for example in Notepad, and paste each value into it as you get it. Keep that file private: it holds keys. Never put it in the project folder, and never commit it.

---

## Part A: Google Cloud (about 20 min)

1. **Create a project**
   - Go to https://console.cloud.google.com and sign in with your Google account.
   - Use the project picker at the top-left, then **New project**. Name it `Commander Tracker` and click **Create**.
   - Make sure the new project is selected in the picker.
2. **Turn on the Sheets API.** Go to **APIs & Services → Library**, search for **Google Sheets API**, and click **Enable**.
3. **Create the service account.** This is a robot user that the website uses to read and write the sheet.
   - Go to **IAM & Admin → Service Accounts → Create service account**.
   - Name it `tracker-sheet`, then click **Create and continue**, then **Done**. It needs no roles.
   - Click the new account, then **Keys → Add key → Create new key → JSON**. A `.json` file downloads.
   - Keep that file safe and outside the project folder.
   - Copy the account's email, the one ending in `iam.gserviceaccount.com`, into your notes.
4. **Set up the sign-in consent screen.** Go to **Google Auth Platform**, open **Audience** and click **Get started**. The form has four pages:
   - **App information:** App name `Commander Tracker`, with your Gmail as the support email.
   - **Audience:** **External**.
   - **Contact information:** your Gmail.
   - **Finish:** tick the policy box, then click **Continue**, then **Create**.

   Leave it in **Testing** for now. Under **Audience → Test users**, add your own Gmail.

   Google won't publish until it has the site's address and privacy page, so that happens in step 13.
5. **Create the sign-in client.** Go to **APIs & Services → Credentials → Create credentials → OAuth client ID**.
   - Application type: **Web application**. Name: `Commander Tracker`.
   - Under **Authorized redirect URIs**, add `http://localhost:3000/api/auth/callback/google`. You'll add the Vercel address in Part C.
   - Click **Create**, then copy the **Client ID** and **Client secret** into your notes.

## Part B: The new Google Sheet (2 min)

6. Go to https://sheets.google.com and create a **blank** spreadsheet. Name it `Commander Tracker Data`.
7. Click **Share**, paste the service account's email from step 3, and choose **Editor**. Untick "Notify", then click **Share**.
8. Copy the sheet's ID into your notes. It's the long part of the address between `/d/` and `/edit`.

## Part C: Vercel (about 10 min)

9. Go to https://vercel.com and choose **Sign up → Continue with GitHub**. The free Hobby plan is enough.
10. **Import the repository**
    - Click **Add New… → Project**.
    - Import **brickwaII/magicdatabase**. If it's not listed, click "Adjust GitHub App Permissions" and allow that repository.
11. **Add the settings.** Before clicking Deploy, open **Environment Variables** and add these:

    | Name | Value |
    | --- | --- |
    | `STORAGE_BACKEND` | `sheets` |
    | `SPREADSHEET_ID` | the sheet ID from step 8 |
    | `GOOGLE_SERVICE_ACCOUNT_KEY` | the whole contents of the `.json` key file. Open it in Notepad, select all, copy, paste |
    | `GOOGLE_CLIENT_ID` | from step 5 |
    | `GOOGLE_CLIENT_SECRET` | from step 5 |
    | `NEXTAUTH_SECRET` | any long random string. Ask Claude for one, or run `openssl rand -base64 32` |
    | `NEXTAUTH_URL` | leave this out for now; it's added in step 13 |

    **Do not add `DEV_LOGIN`.** It lets anyone sign in as anyone.
12. Click **Deploy** and wait a couple of minutes. You get an address like `https://magicdatabase-xxxx.vercel.app`.
    - To pick a nicer name: open the project, go to **Settings → Domains**, and edit the `.vercel.app` name, for example to `commander-tracker.vercel.app`.
13. **Finish the setup with that final address**
    - In Vercel, go to **Settings → Environment Variables** and add `NEXTAUTH_URL` = `https://<your-address>.vercel.app`.
    - Then go to **Deployments**, open the newest one's **⋯** menu, and choose **Redeploy**.
    - In Google Cloud, go to **Credentials** and open your OAuth client. Add the redirect URI `https://<your-address>.vercel.app/api/auth/callback/google`, then click **Save**.
    - In **Google Auth Platform → Branding**, fill in:
      - **Application home page:** `https://<your-address>.vercel.app`
      - **Privacy policy link:** `https://<your-address>.vercel.app/privacy`
      - **Authorized domains:** `<your-address>.vercel.app`

      Save.
    - Go to **Audience → Publish app**, so the status reads **In production**.
      - The app only asks for name and email, so Google doesn't need to review it.
      - At first sign-in, people may see "Google hasn't verified this app". They can click **Continue**.

## Part D: Put your data in (Claude can do this part)

14. Add the sheet details to `.env.local` on your laptop, without changing anything else in it:
    ```
    SPREADSHEET_ID=<the sheet ID>
    GOOGLE_SERVICE_ACCOUNT_KEY=<the whole JSON on one line>
    ```
    Keep `STORAGE_BACKEND=local` and `DEV_LOGIN=true`, so the test site on your laptop keeps using the local copy.
15. Copy everything from the local copy into the sheet:
    - What gets copied: all games including Saturday's, decks, linked commanders, pictures, guest assignments and deck history.
    - First run `npx tsx scripts/copy-local-to-sheet.ts` to see the counts.
    - Then run `npx tsx scripts/copy-local-to-sheet.ts --write` to copy.
16. Make yourself the admin, using your real Google email:
    ```powershell
    $env:STORAGE_BACKEND='sheets'; npm run setup-sheet -- --admin <your gmail> "Henry"
    ```
17. Open the site's address, click **Sign in with Google**, and check it's all there.

## Part E: Invite everyone

18. On the site's **Admin** page, add each player's Google email to their existing player, for example Curtis's Gmail on Curtis.
19. Send the address to the group. Each player signs in with Google and sees their own record.

---

## Updating the site later

**Code changes (new features, fixes):**
- Once Vercel is connected to GitHub, every push goes live by itself.
- When you say "Push it", Vercel builds the new version and switches the site over a minute or two later.
- If an update breaks something, open **Deployments** in Vercel, pick the previous one, and choose **Promote to Production** (or **Instant Rollback**). The site goes back within seconds.

**Data (games, decks, players):**
- Data lives in the Google Sheet, not in the code, so it never waits for a deploy.
- A game logged on the site shows up for everyone right away. The site re-reads the sheet at most every 15 seconds.

**Saturday's-style catch-up from the old sheet:**
- Once the site is live, games should be logged on the site.
- If some still land in the old sheet, Claude can add just the new ones with `npm run migrate -- --write --new-games-only`.

## Costs and limits

- **Vercel Hobby:** free for personal, non-commercial use, which covers a playgroup.
- **Google Sheets API:** free. Its limit is about 300 reads a minute, far more than a playgroup uses.
- **A custom domain (optional):** about $10–15 a year from any registrar. Vercel's free `.vercel.app` address works without one.
