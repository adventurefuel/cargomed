# Cargo+Med

Website and sample platform for Cargo+Med, a medical courier in Macomb County, Michigan.

Plain HTML, CSS and JavaScript. No build step.

## What's here
- `public/index.html`, `apparel.html`, `privacy.html`, `terms.html`, `accessibility.html`, `404.html`: the public site
- `public/app/`: the sample platform. Delivery tracking, customer account, owner view, dispatch with CRM and schedule, and the driver phone
- `public/js/config.js`: contact email and phone. The footer of each page has them too
- `public/js/base.js`: shared helpers. `map.js`: road map and routing. `site.js`, `demo.js`, `apparel.js`: public pages
- `public/js/roads.json`: road data © OpenStreetMap contributors (ODbL)
- `tests/check.py`: clicks through the whole site, including one full delivery. `python3 tests/check.py` (needs Playwright)

## Sample mode
Everything in `/app/` is made up and saved only in the visitor's browser. It starts over after 8 hours.

Pickup requests, pilot forms and apparel orders from the public pages open a ready-to-send email in the visitor's own app. If the email in `config.js` is emptied, they go to the sample instead and say so.

**Don't enter real customers or patient information.** This version has no logins, no server and no signed Business Associate Agreements behind it.

## Launch checklist
1. Contact details: done
2. Have privacy and terms reviewed by a lawyer
3. Update the "Have now / In build-out / On the roadmap" labels in `index.html` to match what's true that day
4. Remove the `noindex` line from every public page
5. Point the domain at Render and update the `og:image` address

## The database (test environment)
Supabase, with made-up data only. The app uses it once `db` in `public/js/config.js` has a URL and publishable key. Until then `/app/` shows the sample.
- `database/001_schema.sql`: tables, custody rules, and who can see what. Run once on a new project
- `database/900_test_only.sql`: sample loader, practice drives and the first owner login. **Never run this on the launch database**
- `public/js/api.js`: the only browser file that knows it's Supabase
- `tests/check_live.py`: break-in attempts and the full workflow, against a local Postgres with the real schema

How it stays honest: browsers can't write to `runs` at all. `advance_run` checks every step on the server, and `run_events` keeps a log that can't be edited or deleted.

## Moving to Google Cloud at launch
1. Accept Google's Business Associate Agreement first
2. Run `001_schema.sql` on Cloud SQL. Replace `private.me()` and the storage section at the end; they're the only Supabase parts
3. Put a small server on Cloud Run in front of it, and rewrite `api.js` to call it. Identity Platform handles logins, Cloud Storage holds proof photos
4. Start with an empty database. Don't carry test records over

Still to build: real van location, text or push alerts, apparel prices and payment.

Any host that will hold patient information needs a signed Business Associate Agreement first.

## Hosting
Static site on Render, auto-deployed from `main`. Publish folder: `public`.
