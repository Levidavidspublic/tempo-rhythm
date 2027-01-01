"""Generate an isolated loopback review checkout. Never changes the candidate."""
import pathlib,subprocess,sys,tarfile,io,shutil
root=pathlib.Path.cwd()
out=root.parent/'runtime/review'
assert not out.exists()
out.mkdir(parents=True)
archive=subprocess.check_output(['git','archive','HEAD'])
with tarfile.open(fileobj=io.BytesIO(archive)) as bundle:
    bundle.extractall(out,filter='data')
backup=out.parent/'review-originals'
def apply(file,changes):
    path=out/'apps/web'/file
    saved=backup/file
    saved.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(path,saved)
    text=path.read_text()
    for before,after in changes:
        assert text.count(before)==1, (file,before)
        text=text.replace(before,after)
    path.write_text(text)
# All additional screens are GETs after the real SDK's verified gate read.
# Require the local project AND the loopback host. Do not expose payment APIs.
apply('proxy.ts',[('  if (surface === "invite-beta") return betaProxy(request);','''  if (surface === "invite-beta" && request.headers.get("host") === "127.0.0.1:4618" &&
      process.env.NEXT_PUBLIC_INSFORGE_URL === "https://127.0.0.1:4618" &&
      request.method === "GET" && !request.headers.has("next-action") &&
      !request.headers.has("x-nextjs-data") &&
      ["/about", "/admin/approvals", "/billing", "/billing/trial-end", "/changelog",
       "/coming-soon", "/contact", "/dashboard", "/pricing", "/settings/passkeys",
       "/sign-up", "/success"].includes(request.nextUrl.pathname)) {
    const identity = await readInsforgeEntryIdentity(request)
    if (betaAccess(identity) !== "approved") return new NextResponse(null, {status:403})
    if (request.nextUrl.pathname === "/admin/approvals" && identity?.gate?.role !== "admin")
      return new NextResponse(null, {status:403})
    const response = NextResponse.next()
    response.headers.set("cache-control", "private, no-store")
    response.headers.set("x-local-review","approved")
    return response
  }
  if (surface === "invite-beta") return betaProxy(request);''')])
apply('lib/insforge/server-session.ts',[('user_id,email,legacy_convex_id,approval_status','user_id,email,legacy_convex_id,role,approval_status')])
apply('components/flow/routes.ts',[('new Set<Screen>([','new Set<Screen>([\n  "approvals","billing","trial",')])
# Sign-up and passkeys have only a legacy auth hook. Keep their rendering and
# redirect logic, binding it to the real InsForge refresh API in this checkout.
apply('app/layout.tsx',[('import { AppProviders, BetaEntry }','import { InsforgeSessionProvider } from "@/lib/insforge/session";\nimport { AppProviders, BetaEntry }'),('        {children}\n      </BetaEntry>','        <InsforgeSessionProvider>{children}</InsforgeSessionProvider>\n      </BetaEntry>')])
for file in ['app/sign-up/page.tsx','app/settings/passkeys/page.tsx']:
    apply(file,[('import { useConvexAuth } from "convex/react";','import { useInsforgeSession } from "@/lib/insforge/session";'),('const { isAuthenticated, isLoading } = useConvexAuth();','const { status } = useInsforgeSession();\n  const isAuthenticated = status === "signedIn", isLoading = status === "loading";')])
