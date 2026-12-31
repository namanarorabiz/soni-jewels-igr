# Soni Jewels Bill Generator

A single-business invoice and estimate application for Soni Jewels. It runs in a browser, with a Cloudflare Worker API and D1 database. One shopkeeper account protects business settings, customer history, backups and documents.

## Included

- Shop details prefilled from the sample bill: Soni Jewels, Delhi address, two phone numbers, email, GSTIN, HSN 7113, and Delhi jurisdiction. Bank fields are blank for the owner to complete.
- GST Invoice, Bill of Supply, and Estimate document types. Estimates can show estimated tax when rates are configured and are labeled **Estimate - Not a Tax Invoice**.
- Automatic quantity, item, making-charge, tax, round-off, total, and amount-in-words calculations. Tax rates start blank; enter the rates confirmed for the business in Business Settings.
- Past invoice dates. Numbering follows the selected bill date’s financial-year sequence. Estimates use a separate EST sequence. Creation time remains recorded in the database.
- Editable form and preview before issue. Issued bills are locked; correct a mistake by cancelling with a reason and issuing a new bill.
- Previous Bills search by bill number, customer name, or phone, with date, type, and status filters. Open, print, download, or duplicate a prior document.
- One username and password, with a recovery code for password reset. The recovery code is stored as a hash and cannot be retrieved from the app.

A Bill of Supply is for eligible no-tax cases. The shopkeeper should confirm the right document type and tax rates with their GST professional before issuing customer documents.

## Local setup

Use Node.js 24 LTS, npm, and a current browser.

1. Create a local .dev.vars file with a private first setup code at least 20 characters long:

   ~~~
   SETUP_CODE="replace-with-a-private-random-value-at-least-20-characters"
   ~~~

2. Run:

   ~~~sh
   npm ci
   npm run dev
   ~~~

3. Open the local URL Wrangler prints. Enter the setup code and create the single shopkeeper username, password, and recovery code. Keep the recovery code somewhere private; it will not be displayed again.

npm run dev builds the app and applies D1 migrations to local storage. Local records are separate from remote D1.

## Cloudflare deployment

Use a Cloudflare account with Workers and D1 permissions. This project’s wrangler.toml intentionally contains a placeholder database ID so it cannot deploy into the sample project’s database.

1. Create a new D1 database:

   ~~~sh
   npx wrangler login
   npx wrangler d1 create soni-jewels
   ~~~

2. Copy the new database_id into the existing D1 block in wrangler.toml. Keep binding DB and database name soni-jewels.
3. Set a private first setup code as a Worker secret:

   ~~~sh
   npx wrangler secret put SETUP_CODE
   ~~~

   Use at least 20 characters. Do not put this value in source control or the ZIP.
4. Apply migrations and deploy:

   ~~~sh
   npx wrangler d1 migrations apply DB --remote
   npm run deploy
   ~~~

5. Open the deployed app and create the shopkeeper login. Then check Business Settings, the GST rates, invoice prefix and starting number before issuing any real bill.

Do not reuse the sample database. Back up the database and keep backups private.

## Backups and recovery

Business Settings provides a CSV history export and a JSON archive. Keep both encrypted. A D1 SQL export can be made with:

~~~sh
npx wrangler d1 export DB --remote --output=../soni-jewels-backup.sql
~~~

If the password is forgotten, use the saved recovery code on the sign-in page. The code can be replaced from Business Settings after signing in with the current password.

## Existing application behavior

- GST mode chooses CGST + SGST for a local Delhi supply or IGST for another state, unless the shopkeeper selects a manual structure.
- Issued bill snapshots are immutable. Cancellation records the reason and time; reprinting returns the original document.
- Invoice dates and financial-year numbering use the selected document date. Past dates do not reuse an already-assigned number.
- Browser draft recovery uses local storage for the current browser only. Avoid shared browser profiles.
- Customer responses use no-store. Same-origin checks and request limits remain enabled. The shopkeeper login is required for all business data and bill operations.
- WhatsApp sharing is not included yet; the share flow can be added after the shopkeeper chooses how it should work.

## API routes

| Method and path | Purpose |
| --- | --- |
| GET /api/auth/status | Login setup and session status |
| POST /api/auth/setup | Create the first shopkeeper account using SETUP_CODE |
| POST /api/auth/login | Sign in |
| POST /api/auth/recover | Reset password with recovery code |
| POST /api/auth/recovery-code | Replace recovery code while signed in |
| POST /api/auth/logout | End the session |
| GET /api/dashboard | Dashboard summaries and recent documents |
| GET /api/settings | Business settings and next number |
| PUT /api/settings | Save business settings |
| GET /api/invoices | Search and filter bill history |
| POST /api/invoices | Issue a bill or save an estimate |
| GET /api/invoices/:id | Read an original document |
| GET /api/invoices/:id/pdf | Download the original PDF |
| POST /api/invoices/:id/cancel | Cancel with a required reason |
| GET /api/invoices/export | Download filtered CSV |
| GET /api/backup | Download a full JSON archive
