# Tempo production release and recovery

The production release starts from the protected integration-to-master PR. GitHub's Production environment owns the backend and recovery checks. Hostinger serves the approved Git revision. The release succeeds only when the public health endpoint identifies the merged commit.

## Before promotion

1. Verify the stable integration site serves the complete candidate SHA before and after Playwright. Use a freshly loaded sign-in page for the invited-user OTP check. Record successful sign-in and access to the planner without changing an existing tester's data.
2. In production InsForge Studio confirm the two invited identities have active, approved account gates. The workflow compares the tracked migration statements with the production ledger and checks the aggregate approved count. Record identity-specific verification privately. Verify pending, missing and revoked accounts cannot open the application, and confirm the prior application revision remains compatible with this schema.
3. Record the schema backup or recovery checkpoint and previously serving website build. For Hostinger, confirm that build is shown as available for rollback in the production site's Deployments panel. Record the build ID and entire source SHA. Hostinger retention depends on the plan's disk and inode availability. [Hostinger deployment recovery](https://www.hostinger.com/support/how-to-redeploy-a-node-js-application/)
3. For the first Hostinger cutover, keep the outgoing production route available. Record the prior successful GitHub production deployment ID, its resolved SHA, DNS configuration and restore path. The recovery gate checks the deployment record and the live canonical endpoint.
4. Set the repository provider selector `TEMPO_RELEASE_PROVIDER` to `hostinger-insforge`. Set `FACTORY_HOSTINGER_PREVIEW_URL` to the dedicated integration site. Supply `INSFORGE_PRODUCTION_ORIGIN` and `INSFORGE_PRODUCTION_API_KEY` in the Production environment. Configure `TEMPO_RECOVERY_PROVIDER`, `TEMPO_RECOVERY_BUILD_ID` and `TEMPO_RECOVERY_SHA` there. For an established Hostinger release use `hostinger`, `HOSTINGER_PRODUCTION_USERNAME` and an authorized `HOSTINGER_PRODUCTION_READ_TOKEN`. For the first transition use `legacy-vercel-cutover` and its GitHub deployment ID.
5. Run the release from integration under the existing owner gate. Its dry run can create or update the release PR and request a review. A real run confirms current approvals, the release PR head and base, the merge result, and the merged tree. Hostinger's configured Git integration or the owner promotes the reviewed source. Use one deployment writer.

## Recover a failed release

1. Stop promotion. Check the current public revision and the production build's source revision. Compare both with the recorded recovery revision.
2. For an established site, select the recorded eligible build under Hostinger Deployments and choose Roll back. Verify the full SHA at the public health endpoint, then repeat the signed-in smoke. Purge the CDN using the provider's documented process if cached assets remain.
3. For a first cutover, restore the saved DNS routing to the outgoing provider. Check the response on the public canonical domain against the previously recorded deployment and SHA. Keep the new origin isolated until another gated release passes.
4. If the stored Hostinger build is unavailable, open a scoped revert PR against master, preserve required CI and review, and have the owner promote the reviewed merge through the normal gate. Verify the new merge SHA and intended previous tree. Redeploying a moving branch builds its present tip.
5. A web rollback keeps the production database at its current schema. If that schema is incompatible, hold traffic and obtain owner authorization for an audited compensating migration or provider restore. Record the release or recovery in Concord.
