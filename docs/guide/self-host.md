# Run Tempo yourself

## What this is for

Keep Tempo and its files on your own Linux computer.

## Do this first

1. Install Docker with Compose v2, Bash and OpenSSL. Open the repository folder.
2. Run `./self-host/start`. Enter one owner email when asked, or set `TEMPO_OWNER_EMAIL` beforehand. Keep the untracked `self-host/.env` private and backed up separately.
3. Trust only the public certificate `self-host/certs/ca.pem` in your browser. Open https://localhost:8443/sign-in.
4. Choose **Request sign-in code**. Run `./self-host/mail-code` privately on the server. Enter it, choose **Verify code** and wait for approval.
5. Choose **Start my day**, open Tasks and use **Add task**. Stop with `docker compose -f self-host/compose.yml stop`. Run `./self-host/start` again.

## You should now see

Your task should remain. Only the verified owner gets automatic approval. Sign-up then closes.

## If it looks different

- No mail? Check the saved address. Request another code after five minutes.
- Startup stopped? Check Docker and free both local ports, 8443 and 8444. Retry.

## Good to know

`./self-host/backup` pauses writes and saves the database and uploads. Stop Tempo. With the original settings, run `./self-host/restore BACKUP_FOLDER tempo-copy` using the printed folder and an unused project name. Run `export COMPOSE_PROJECT_NAME=tempo-copy` in each shell before starting the copy. Check your words and files.

Local Docker proof with simulated AI confirmed sign-in and a saved task after restart and recovery. Backup took 29 seconds, restore 8 seconds before startup. A separate database fixture matched 40 tasks, 15 pages and one file.

### Hostinger VPS · untested

Use an existing [Docker VPS](https://www.hostinger.com/support/8306612-how-to-use-the-docker-vps-template-at-hostinger/). Run the Linux steps over SSH. From your computer keep `ssh -L 8443:127.0.0.1:8443 -L 8444:127.0.0.1:8444 USER@SERVER` open. Trust the server’s public CA locally. Keep both ports private.

### Railway · untested

Importing Compose stages services and volumes. It never runs `start`. Follow the [service and variable checklist](../../self-host/HOSTED.md) before enabling traffic.

Use `RAILWAY_DOCKERFILE_PATH` for `self-host/Dockerfile.web` and `self-host/Dockerfile.jobs`. Set `TEMPO_SURFACE`, `TEMPO_OWNER_EMAIL` and the linked variables. Match `NEXT_PUBLIC_INSFORGE_URL` at build and runtime. Package bind mounts. Connect Postgres, PostgREST, InsForge, Deno and mail through [private DNS](https://docs.railway.com/networking/private-networking). Use `postgres.railway.internal:5432` and `insforge.railway.internal:7130`. Attach [runtime volumes](https://docs.railway.com/volumes) for Postgres data, InsForge uploads and logs, Deno cache and Caddy data and config. Supply settings, initialize Postgres, apply migrations and configure local mail. Replace shared localhost with reachable HTTPS routes before building web. The supplied Caddy setup is local only.
