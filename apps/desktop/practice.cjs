// Local walk only. Follow scripts/link/insforge.ts: concurrent renewals keep
// the same refresh token and sign-out ends the entire login.
const { randomUUID } = require("node:crypto");
const people = Array.from({ length: 8 }, (_, i) => "practice" + (i + 1));

function practiceSessions(seconds = 43200, clock = Date.now) {
  const logins = new Map();
  const access = new Map();
  function active(key) {
    const login = logins.get(key);
    if (login && login.until > clock()) return login;
  }
  function issue(refreshToken, user) {
    const iat = Math.floor(clock() / 1000);
    const claims = { sub: user.id, role: "authenticated", jti: randomUUID(), iat, exp: iat + seconds };
    const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
    const accessToken = "e30." + payload + "." + randomUUID();
    access.set(accessToken, { refreshToken, until: claims.exp * 1000 });
    return { user, accessToken, refreshToken };
  }
  return {
    start(user) {
      const key = randomUUID();
      logins.set(key, { user, until: clock() + 30 * 86400000 });
      return issue(key, user);
    },
    refresh(body) {
      const key = body.refresh_token ?? body.refreshToken;
      const login = active(key);
      return login ? issue(key, login.user) : null;
    },
    get(token) {
      const record = access.get(token);
      if (record && record.until > clock()) return active(record.refreshToken)?.user.id;
    },
    // The paired local identity belongs to the login, across access renewals.
    paired(token) { return active(access.get(token)?.refreshToken)?.user.id; },
    delete(token) { logins.delete(access.get(token)?.refreshToken); },
    revoke(id) {
      for (const [key, login] of logins) if (login.user.id === id) logins.delete(key);
    },
  };
}

// Adapt only the desktop copy of the shared walk fixture. Fail on upstream
// changes rather than silently falling back to its non-renewing sessions.
function withPracticeSessions(source, short) {
  function change(from, to) {
    if (!source.includes(from)) throw Error("Check the desktop practice fixture");
    source = source.replace(from, to);
  }
  change("...manualAccounts]", "...manualAccounts, ...people]");
  change("const sessions = new Map<string, string>();",
    "const sessions = practiceSessions(" + (short ? 120 : 43200) + ");");
  const begin = source.indexOf("function issue(id: string)");
  const end = source.indexOf("async function query(", begin);
  if (begin < 0 || end <= begin) throw Error("Check the desktop practice session fixture");
  source = source.slice(0, begin) + source.slice(end);
  change("issue,\n\t\terrors,", "sessions,\n\t\terrors,");
  const otp = source.indexOf('inbox.delete(body.email);');
  const reply = source.indexOf('return json({', otp);
  const finish = source.indexOf('});', reply);
  if (otp < 0 || reply < 0 || finish < reply || !source.slice(reply, finish).includes("accessToken: issue(user.id)"))
    throw Error("Check the desktop practice sign-in");
  source = source.slice(0, reply) + "return json(sessions.start(user));" + source.slice(finish + 3);
  change('if (url.pathname === "/api/auth/email/send-otp")', `
    if (req.method === "POST" && url.pathname === "/api/auth/refresh") {
      const renewed = sessions.refresh(body);
      return renewed ? json(renewed) : json({message:"signed out"}, 401);
    }
    if (url.pathname === "/api/auth/email/send-otp")`);
  change("find((u) => u.id === sessions.get(token))", "find((u) => u.id === sessions.paired(token))");
  change("exp: iat + 3600", "exp: iat + 30 * 86400");
  change('"; HttpOnly; Path=/; SameSite=Strict"', '"; HttpOnly; Path=/; SameSite=Strict; Max-Age=2592000"');
  return 'import { practiceSessions, people } from "../practice.cjs";\n' + source;
}
module.exports = { people, practiceSessions, withPracticeSessions };
