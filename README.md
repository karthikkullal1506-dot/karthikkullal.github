# Kaam Match

Kaam Match is a local daily-wage job board for workers and employers. Workers can publish or update profiles, and employers can post jobs and find nearby workers.

## Features

- Search available jobs by skill and town
- Register or update a worker profile using a phone number
- Filter workers by skill, town, and availability date
- Sort listings by newest, wage, or approximate town match
- Post local jobs with wage and job-date information
- Toggle dark and light themes, share listings on WhatsApp, and report suspicious listings
- FAQ, contact form, and back-to-top button
- SQLite storage with demo data created on the first run

Ratings and GPS-based distance sorting are not available. Town matching compares the entered town names; it does not calculate geographic distance. The site does not have user accounts, so its logout button explains that there is no session to end.

## Requirements

- Node.js 18 or newer
- npm

## Installation

```bash
npm install
```

Optional environment values can be stored in a `.env` file in the project folder.

## Run locally

```bash
npm start
```

Open <http://localhost:3000> in a browser.

The server listens on port `3000` by default. To use a different port:

```bash
PORT=4000 npm start
```

On Windows PowerShell, set the port with:

```powershell
$env:PORT=4000
npm start
```

## Deleting workers and jobs

Each worker and job card has a delete action. Confirm ownership using the phone number on that record and an SMS verification code, or enter the administrator key to delete any record.

Set `ADMIN_KEY` in the server environment to enable administrator deletion. Keep it secret and use HTTPS when the app is reachable over a network. For example, in PowerShell:

```powershell
$env:ADMIN_KEY="use-a-long-random-secret"
$env:TWILIO_ACCOUNT_SID="your-account-sid"
$env:TWILIO_AUTH_TOKEN="your-auth-token"
$env:TWILIO_VERIFY_SERVICE_SID="your-verify-service-sid"
npm start
```

Owner phone verification requires a configured Twilio Verify service. `PHONE_COUNTRY_CODE` defaults to `+91` and can be set if your users are in a different country. Admin deletion works with `ADMIN_KEY` even when Twilio is not configured.

Reports and contact form submissions are stored in SQLite. Protect the admin key; it also grants access to:

- `GET /api/admin/reports` — recent listing reports
- `GET /api/admin/contact-messages` — recent contact form messages

Send the key in the `X-Admin-Key` header. Contact messages may contain personal contact information.

## Contact email alerts

The contact form sends a Gmail SMTP alert to the address in `MAIL_USER`. Set `MAIL_PASS` to that account's Google app password (not its regular password) in the same terminal before starting the server:

```powershell
$env:MAIL_USER="admin@example.com"
$env:MAIL_PASS="your-google-app-password"
npm start
```

Optional settings:

- `MAIL_TO`: inbox that receives contact alerts (defaults to `MAIL_USER`)
- `MAIL_FROM`: sender shown in Gmail (defaults to `MAIL_USER`)

Before restarting, remove any spaces from a Google app password. Gmail app passwords require 2-Step Verification.

The message is saved to SQLite before email is attempted. If email is not configured or delivery fails, the server logs the error and the form reports that the message was saved but the alert failed.

## Database

By default, the application creates and uses `data.db` in the project directory.

To use a different SQLite database file, set `DB_PATH`:

```powershell
$env:DB_PATH="C:\path\to\kaam-match.db"
npm start
```

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/jobs?skill=&town=` | List jobs |
| `POST` | `/api/jobs` | Publish a job |
| `GET` | `/api/workers?skill=&town=&availableOn=` | List workers |
| `POST` | `/api/workers` | Create or update a worker profile |
| `POST` | `/api/reports` | Report a job or worker listing |
| `POST` | `/api/contact` | Send a message to the site administrator |
