# Finding Memo

Student Assistant reliever system: the admin imports the S.A schedule once, every S.A logs in, picks the days they need a reliever, reviews who is free, and copies a ready-to-send Messenger message.

Stack: Vue 3 + Vite + Tailwind CSS (static site) and **Supabase** (database, login, and an Edge Function that keeps the AI key secret).

## 1. Set up Supabase (free)
1. Create a project at https://supabase.com.
2. **SQL editor**: paste and run `supabase/migrations/001_init.sql`, then `002_labs.sql` (laboratory schedule), then `003_hardening.sql` (security, clear sign-up errors, password reset), then `004_open_signup.sql`, then `005_user_lab_scan.sql`, then `006_roles_tries_accounts.sql` (roles, tries and admin-only account creation), then `007_usernames.sql` (usernames instead of student numbers), then **`008_permanent.sql`** (the permanent reliever schedule). Run all eight in order; each is safe to run twice. **Run 006 before you publish the new version of the site.** Keep "Allow new users to sign up" switched **on** in Supabase: the database itself refuses every sign-up that does not carry an invite from the admin.
   **Before you publish the site**, set the admin setup code so a stranger cannot become the admin:
   ```sql
   insert into public.app_config (id, admin_code) values (1, 'choose-a-long-secret')
   on conflict (id) do update set admin_code = excluded.admin_code;
   ```
3. **Authentication > Providers > Email**: turn **off** "Confirm email" (accounts use a private generated e-mail, people log in with their username or name).
4. **Project Settings > API**: copy the *Project URL* and the *anon public key* into `.env`:
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ...
   ```
   The anon key is public by design; the data is protected by row level security.
   If you deployed the AI function under a different name (the dashboard editor may call it something like `bright-task`), add `VITE_AI_FUNCTION=that-name` here.
5. **AI (optional but recommended)** - needs the [Supabase CLI](https://supabase.com/docs/guides/cli):
   ```
   supabase login
   supabase link --project-ref <your-project-ref>
   supabase secrets set --env-file supabase/.env      # GEMINI_API_KEY=... (free key from aistudio.google.com/apikey)
   supabase functions deploy ai --no-verify-jwt
   ```
   The key lives only on the server and is never in the website.
   **Verify JWT must be off** for this function (`--no-verify-jwt`, or Edge Functions > ai > Details > turn off "Verify JWT with legacy secret"). The function still requires a logged-in admin; the gateway check only blocks the browser's CORS preflight and causes "blocked by CORS policy" errors.

## 2. Run
```
npm install
npm run dev        # http://localhost:5173
npm run build      # outputs dist/
npm test           # unit tests for the schedule, reliever and message logic
```
Tip: if the project lives in a OneDrive/Dropbox folder, exclude `node_modules` from syncing. A half-synced `node_modules` causes confusing build errors such as "Could not resolve './lib/websocket-factory'"; delete `node_modules` and run `npm install` again to fix it.

## 3. First use
- **The first account created becomes the admin.** While the database has no account, the login page shows a one-time "Set up Finding Memo" form (it asks for the admin setup code if you set one in step 1). After that nobody can sign up on their own: **the admin creates every account** in Settings > Accounts.
- **Roles**
  | Role | Can do |
  |---|---|
  | Admin | Everything: create accounts (student assistant or supervisor), add tries, reset passwords, import the schedules, unlimited requests |
  | Supervisor | Unlimited requests and can import the schedules. Cannot create accounts or add tries |
  | Student assistant | Request only. Starts with **3 tries**; one try is spent each time they press **Find relievers** (Try another, Can't make it and Change are free) |
- **Tries:** counted in the database, so a student cannot reset them in the browser. When they run out, the Request page says so and the admin adds more in Settings > Accounts. Each extra try costs **₱5**: the admin collects it and then adds the tries (every top-up is recorded in the `try_topups` table with the pesos). Existing student accounts start with 3 tries when you run 006.
- **Settings:** everyone has Appearance and Account (change your name, change your password). Only the admin also has **Accounts**: create an account (username, full name, temporary password, role), see everybody with their tries, add tries, and help someone who forgot their password. Names are saved with the spelling of the schedule when they match it.
- **Admin, once:** import the S.A schedule (ITO DEPARTMENT sheet: yellow = duty, blue = class, white = not working; each block's room number and its pair of names are read) and press **Save to database**. Then choose the **room assignment Excel file** (the one with a `ROOM | TIME | MON | TUES ...` table per room): Finding Memo reads when each room has a class, shows how many rooms and class times it found, and warns about rooms of the S.A schedule that the file does not contain. Press **Save room schedule**. No AI is needed for this.
- **Who sees what:** students see only **Request**. The admin also sees **Import**. On a computer the menu is a sidebar that can shrink to icons; on a phone it is a slim top bar (admins also get a Request / Import tab bar). Signing out and resetting settings ask first, in a popup.
- **Permanent relievers (admin or supervisor, import once, again when it changes):** some S.A are assigned to a room that has no reliever of its own. While they are committed there they are not free, so they are **never suggested as a temporary reliever** at those times, and their room partner cannot leave their own room either. On the Import page choose the department workbook: **only its "Permanent Reliever" tab is read** (tables of `DAY | TIME | S.A ASSIGNED` per room; "N/A" rows are ignored). The sheet uses first names and nicknames, so a **"Who is who?"** list matches each one to a real S.A: whole-word matches are automatic, guesses (BEN, JC) and unknown or ambiguous names are shown for you to check or choose, and your choices are remembered for the next import. If somebody who is a permanent reliever is the one who is absent, the Request page offers each assignment as its own choice ("Permanent · Room 1106 · 1:00-2:00 PM") with its own room.
- **Finding a reliever** (two steps):
  1. **Request:** choose who needs a reliever (students are pre-selected as themselves; the admin can search anyone), the date, the hours (tap one of their duty blocks or type the times) and the room (filled in from the schedule). The class times of that room are shown. Optionally cover only the times the room has a class.
  2. **Relievers:** a bar and one card per stretch show who covers what, then the message to copy.
- **How a reliever is chosen:**
  - Blue (class) can never relieve anyone.
  - The two S.A of a room cover for each other while one is in class. A student can leave their own room **only while their partner is also on duty and not in class** (the two overlap). A student without a partner, or whose partner is absent, is not available.
  - The requester's own partner is never suggested (they are already in that room), and both students of one room are never sent out at the same time.
  - The fewest people possible: whoever stays free the longest from the first uncovered minute goes first, then the next person fills the rest. A stretch nobody can cover says **No available S.A**.
  - **Change** lists everyone who could take that whole stretch, **Can't make it** removes a person (leave/absent) and finds someone else, **Try another suggestion** tries different people first.
- The message looks like this:
  ```
  @LJ's Temporary Relievers for Today

  (2309)
  9:00am - 12:00nn — @Angelica
  12:00nn - 2:00pm — No available S.A
  ```
  You can change the title and closing line in Settings > Message.
- Column order: by default the **first name of each pair is the left column** (the second name is the right one), as in the department sheet. Tick the box on the import screen to read it the other way.

## Privacy and security notes
- Students never get a list of other students' names: you see your own name, a name you type in full, and the relievers suggested. Only the admin can search all names.
- Database access is limited by row level security: any logged-in S.A can *read* the schedule (needed to work out who is free); only the admin can change it. The schedule data is therefore visible to logged-in users who inspect network traffic.
- The AI function is for the **admin only**, limits image size, and limits requests per minute (counted in the database, so it holds across server instances). Schedule checks send students as S1, S2... (no names).
- **Keep `supabase/.env` out of synced/shared folders** and never commit it. It only needs `GEMINI_API_KEY`; remove `SUPABASE_SECRET_KEY` from it (nothing uses it) and rotate any key that was ever shared. Optional: set the `GEMINI_MODEL` secret (default `gemini-2.5-flash`) if Google renames or retires the model.
- **Forgot password?** The admin opens Settings > "Help a student who forgot their password" and sets a temporary password. Students can change their own password in Settings.
- Default look: the Halloween animated background with sound effects on (browsers only play sound after the first click). Both can be changed in Settings > Appearance.
- Sign-in does not reveal whether a username or name exists. Creating an account (admin only) says when a username or name is already taken.
- **Usernames, not student numbers:** a student number is confidential, so people sign in with a username the admin (or they) choose: 3-20 letters, numbers, dots, underscores or dashes, unique ignoring upper/lower case. A supervisor needs only a username (it is also their display name). Accounts created before this update keep their old sign-in until the person (Settings > Account > Change your username) or the admin (Settings > Accounts > Change username) replaces it.
- Account creation is enforced in the database: the admin's request creates a one-time invite (valid 10 minutes), and the sign-up trigger only accepts a new account that carries it. The role comes from the invite, never from what the browser sends.
- A Content-Security-Policy is added to the production build. Dependencies: `npm audit` reports 0 vulnerabilities (SheetJS is installed from cdn.sheetjs.com, the patched source).

## Deploy free
- **Cloudflare Pages / Netlify**: build command `npm run build`, output `dist`, add the two `VITE_SUPABASE_*` variables.
- **GitHub Pages**: push to GitHub, add the two values as repository secrets (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`), enable Pages with "GitHub Actions" (`.github/workflows/deploy.yml`).

- **Cover all duty (one click):** under the hour choices on the Request page, **Cover all duty** finds relievers for every block of that day at once (or tap just some of the blocks, any number, and press **Find relievers for N blocks**), the person's own duty and each permanent assignment, without setting any times. The blocks are solved together, so the same person is never given two rooms at the same time and both members of a pair never leave together. It uses one try, shows each block with its own coverage bar, lets you change any reliever (only people who do not clash with another block are offered), and writes **one message grouped by room**.

- **Availability (admin and supervisors):** a page in the menu that shows, for a day and a time you choose, who is **On duty**, **In class** or **Not on duty**, with each student's duty hours and class hours (for example "Duty Time 7:00 AM to 2:00 PM, Class Hour 2:00 PM to 5:00 PM"), their permanent rooms, and a small bar of the day. You can search by name or room, sort (A to Z, Z to A, on duty first, room), filter by status, and move through pages of 10. The **Only laboratories** tab lists each laboratory's class times that day and the S.A assigned to it. Student assistants do not see this page.

- **New or Add (admin and supervisors):** each import (S.A schedule, room schedule, permanent relievers) has a **New / Add** choice once something is saved. **New** replaces the saved data with the file. **Add** keeps what is saved: S.A (or rooms) that are in the file are updated, new ones are added, and everything else stays. Use Add when a file holds only a part of the data, for example one new section or a few rooms. The page says how many were added, updated and kept before you save. No database update is needed for this.
- **A block whose "M" (Monday) header is missing** in the S.A sheet is still read (room 2310 was skipped before because of it).
