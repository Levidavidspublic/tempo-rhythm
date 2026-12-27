// Run inside InsForge before opening the local web app.
const base = "http://127.0.0.1:7130/api";
async function request(path, options) {
  const response = await fetch(base + path, { signal: AbortSignal.timeout(10000), ...options });
  if (!response.ok) throw new Error("Setup request failed");
  return response;
}
const json = { "content-type": "application/json" };
const config = await (await request("/auth/public-config")).json();
if (config.requireEmailVerification !== true || config.verifyEmailMethod !== "code") {
  const { accessToken } = await (await request("/auth/admin/sessions", {
    method: "POST",
    headers: json,
    body: JSON.stringify({
      username: process.env.ROOT_ADMIN_USERNAME,
      password: process.env.ROOT_ADMIN_PASSWORD,
    }),
  })).json();
  await request("/auth/config", {
    method: "PUT",
    headers: { ...json, authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ requireEmailVerification: true, verifyEmailMethod: "code" }),
  });
  const result = await (await request("/auth/public-config")).json();
  if (result.requireEmailVerification !== true || result.verifyEmailMethod !== "code") process.exit(1);
}
