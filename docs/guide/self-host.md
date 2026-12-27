# Run Tempo on your own server

Same product as tempoflow.dev. One command starts the web app, the database, and the jobs clock.

Need Docker with Compose, and OpenSSL.

## Plain Linux

From the repo root:

```
./self-host/start
```

Open `https://localhost:8443`. The browser will warn about the local certificate. Continue.

Sign up with an email you invent. The six-digit code is in the mail log:

```
docker compose -f self-host/compose.yml logs -f mail
```

The first person is the owner. After that, sign-up is closed.

Add your own AI key in the app. Nothing calls home.

Restart: `./self-host/start` again. Data stays in the Docker volume.

Backup: `./self-host/backup`

Restore: `./self-host/restore`

## Docker on Hostinger

Use a Hostinger machine that can run Docker. Copy this repo onto it. Run `./self-host/start`. Point a hostname at the machine if you want a public name. This guide does not create the machine.

## Railway

Amit tries Railway. Do not create a project from this page unless he asks.

Railway can import `self-host/compose.yml` by dropping that file on the project canvas. Each Compose service becomes a Railway service. Config as Code (`self-host/railway.json`) is deprecated and stops being read on 2027-01-01. New Railway work should use `.railway/railway.ts`. This folder still ships `railway.json` because the contract names it.

Set the public web URL and the public InsForge URL to the Railway HTTPS addresses. Build the web image after the anon key exists.

## What this does not do

It does not publish an image. It does not use tempoflow.dev. It does not send email.
