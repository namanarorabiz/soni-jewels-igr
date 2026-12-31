# Soni Jewels Bill Generator

A simple invoice and estimate generator for Soni Jewels. It is designed for one shopkeeper and uses Cloudflare Workers and D1 to store bills and business settings.

## Features

- Shop details prefilled from the sample Soni Jewels bill. Review them in Business Settings before issuing a real bill.
- Three document types: GST Invoice, Bill of Supply, and Estimate.
- Automatic item totals, making charges, tax, rounding, total, and amount in words.
- Backdated bills using the selected bill date.
- Search and filters for previous bills.
- Edit the bill before issuing it. Issued bills are locked. To correct one, cancel it with a reason and create a new bill.
- One shopkeeper login with a recovery code for changing a forgotten password.
- Downloadable PDF bills and history exports.

WhatsApp sharing is not included yet.

## Run locally

Install Node.js and npm, then run:

```sh
npm ci
npm run dev
