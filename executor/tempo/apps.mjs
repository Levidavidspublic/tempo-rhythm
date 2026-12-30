// Print one Executor index.ts to stdout. No credentials or network access.
// node executor/tempo/apps.mjs calendar | gmail | github | todoist | notion | https://host/mcp
const service = process.argv[2];
const google = (scope) => ({
  discover: "https://accounts.google.com",
  scopes: ["https://www.googleapis.com/auth/" + scope],
  authorizationParams: {
    access_type: "offline",
    prompt: "consent select_account",
  },
});
const providers = {
  calendar: ["www.googleapis.com", google("calendar.events.readonly")],
  gmail: ["gmail.googleapis.com", google("gmail.metadata")],
  github: [
    "api.github.com",
    {
      authorizationUrl: "https://github.com/login/oauth/authorize",
      tokenUrl: "https://github.com/login/oauth/access_token",
      scopes: [],
      tokenEndpointAuthMethod: "client_secret_post",
    },
  ],
  notion: [
    "api.notion.com",
    {
      authorizationUrl: "https://api.notion.com/v1/oauth/authorize",
      tokenUrl: "https://api.notion.com/v1/oauth/token",
      authorizationParams: { owner: "user" },
      scopes: [],
      tokenRequestFormat: "json",
      tokenEndpointAuthMethod: "client_secret_basic",
    },
  ],
  todoist: [
    "api.todoist.com",
    {
      authorizationUrl: "https://app.todoist.com/oauth/authorize",
      tokenUrl: "https://api.todoist.com/oauth/access_token",
      scopes: ["data:read", "task:add"],
      scopeSeparator: ",",
      tokenEndpointAuthMethod: "client_secret_post",
    },
  ],
};
const reads = {
  calendar: `const path = "/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=10&timeMin="+encodeURIComponent(new Date().toISOString());
    const titles:string[] = [];
    const seen = new Set<string>();
    let token = "";
    do {
      if(seen.has(token)) throw Error("Repeated Calendar page");
      seen.add(token);
      const data = await get(path + (token ? "&pageToken="+encodeURIComponent(token) : ""));
      for(const row of data.items) {
        titles.push(row.summary || "Busy");
        if(titles.length === 10) return titles;
      }
      token = data.nextPageToken;
    } while(token);
    return titles;`,
  gmail: `const data = await get("/gmail/v1/users/me/messages?maxResults=5");
    return Promise.all((data.messages ?? []).map(async (row:{id:string}) => {
      const message = await get("/gmail/v1/users/me/messages/"+encodeURIComponent(row.id)+"?format=metadata&metadataHeaders=Subject");
      return message.payload.headers.find((h:{name:string})=>h.name.toLowerCase()==="subject")?.value ?? "(no subject)";
    }));`,
  github: `const data = await get("/user/repos?visibility=public&sort=updated&per_page=10");
    return data.map((repo:{full_name:string})=>repo.full_name);`,
  todoist: `const data = await get("/api/v1/tasks?limit=10");
    return data.results.map((task:{content:string})=>task.content);`,
  notion: `const data = await get("/v1/search", {filter:{property:"object",value:"page"},page_size:10});
    return data.results.map((page:{properties:Record<string,{title?:{plain_text:string}[]}>})=>
      Object.values(page.properties).find(p=>p.title)?.title?.map(t=>t.plain_text).join("") || "Untitled");`,
};
const mcp = !Object.hasOwn(providers, service);
const address = mcp ? new URL(service) : null;
if (
  address &&
  (address.protocol !== "https:" ||
    address.username ||
    address.password ||
    address.search ||
    address.hash ||
    address.port)
)
  throw Error("Expected a credential-free HTTPS MCP address");
const [host, oauth] = mcp
  ? [address.hostname, { discover: address.href }]
  : providers[service];
const add =
  service === "todoist"
    ? `,
  addTask: mutation({description:"Add one task",input:object({accountId:string(),input:object({text:string({minLength:1})})})},
    async (ctx:MutationContext<typeof requirements>,{accountId,input})=>{
      const account=ctx.user.accounts.service.find(a=>a.id===accountId);
      if(!account)throw Error("Account unavailable");
      const response=await ctx.fetch("https://api.todoist.com/api/v1/tasks",{method:"POST",
        headers:{Authorization:"Bearer "+account.fields.access_token,"Content-Type":"application/json"},
        body:JSON.stringify({content:input.text})});
      if(!response.ok)throw Error("Task unavailable");
      return {added:true};
    })`
    : "";
const tools = mcp
  ? `
export default defineApp(requirements,async ({user,signal,cache})=>({
  tools:await accountRouter(user?.accounts.service ?? [], account=>mcpRouter({
    url:${JSON.stringify(address.href)},signal,cache,account,
    headers:{Authorization:"Bearer "+account.fields.access_token},
  }),{signal}),
}));`
  : `
export default defineApp(requirements,{tools:router({
  read:query({description:"Read titles",input:object({accountId:string(),input:object({})})},
    async (ctx:QueryContext<typeof requirements>,{accountId})=>{
      const account=ctx.user.accounts.service.find(a=>a.id===accountId);
      if(!account)throw Error("Account unavailable");
      const get=async (path:string,body?:object)=>{
        const response=await ctx.fetch("https://${host}"+path,{
          headers:{Authorization:"Bearer "+account.fields.access_token,${service === "notion" ? '"Notion-Version":"2025-09-03","Content-Type":"application/json",' : service === "github" ? '"User-Agent":"Tempo",' : ""}},
          ...(body ? {method:"POST",body:JSON.stringify(body)} : {}),
        });
        if(!response.ok)throw Error("Read unavailable");
        return response.json();
      };
      const titles=async ():Promise<string[]>=>{
        ${reads[service]}
      };
      return {titles:await titles()};
    })${add}
})});`;
console.log(`import {defineApp,defineProvider,oauth2,${mcp ? "accountRouter" : "query,router,object,string,type QueryContext" + (add ? ",mutation,type MutationContext" : "")}} from "apps";
${mcp ? 'import {mcpRouter} from "apps/mcp";' : ""}
const provider=defineProvider({
  name:${JSON.stringify("Tempo " + service)},hosts:[${JSON.stringify(host)}],
  auth:{oauth:oauth2(${JSON.stringify(oauth)})},
});
const requirements={user:{accounts:{service:provider.many()}}};
${tools}`);
