# Cargo+Med

Website and sample platform for Cargo+Med, a medical courier in Macomb County, Michigan.

Plain HTML, CSS and JavaScript. No build step.

## What's here
- `public/index.html`, `apparel.html`, `privacy.html`, `terms.html`, `accessibility.html`, `404.html`: the public site
- `public/app/`: the sample platform. Delivery tracking, customer account, owner view, dispatch with CRM and schedule, and the driver phone
- `public/js/config.js`: contact email and phone. **The one file to edit at launch**
- `public/js/base.js`: shared helpers. `map.js`: road map and routing. `site.js`, `demo.js`, `apparel.js`: public pages
- `public/js/roads.json`: road data © OpenStreetMap contributors (ODbL)
- `tests/check.py`: clicks through the whole site, including one full delivery. `python3 tests/check.py` (needs Playwright)

## Sample mode
Everything in `/app/` is made up and saved only in the visitor's browser. It starts over after 8 hours.
While `config.js` has no email, pickup requests, pilot forms and apparel orders from the public pages go to that sample and every confirmation says so. Nothing is sent to anyone.

**Don't enter real customers or patient information.** This version has no logins, no server and no signed Business Associate Agreements behind it.

## Launch checklist
1. Fill in `public/js/config.js`. Forms then open a ready-to-send email
2. Rewrite the first two paragraphs of `privacy.html`, and have privacy and terms reviewed by a lawyer
3. Update the "Have now / In build-out / On the roadmap" labels in `index.html` to match what's true that day
4. Remove the `noindex` line from every public page
5. Point the domain at Render and update the `og:image` address

## Next: the real platform
1. Logins and roles for owner, dispatch, driver and customer
2. A database. Replace `openStore`, `save` and `drop` in `public/app/core.js`; no screen touches storage directly
3. Move the custody rules (`GATE` and `advance` in `core.js`) to the server, so a step can't be skipped from a browser
4. Real van location, text or push alerts, photo storage
5. Apparel prices and payment

Any host that will hold patient information needs a signed Business Associate Agreement first.

## Hosting
Static site on Render, auto-deployed from `main`. Publish folder: `public`.
