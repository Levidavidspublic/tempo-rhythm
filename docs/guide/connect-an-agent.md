# Connect an agent

## What this is for
Connect Claude, Codex, or another program that talks to Tempo. You can stop it.

## Do this first
1. Sign in with an approved account.
2. Open the Connect an agent page. The address ends with `/connect-agent`.
3. Under Program, choose Claude, Codex, or Another one.
4. Tick only the access you want: Read my tasks, Send suggestions, Add tasks.
5. Set End date.
6. Press Create access.
7. Press Copy private token once.
8. Follow the numbered steps under Set up.
9. Press Copy the setup.
10. If copy fails, press Download the setup file.
11. Open Setup source · checked 29 December 2026.
12. Ask the agent to call Tempo inbox.
13. Press Test connection.

Claude
1. Save your token privately as TEMPO_AGENT_TOKEN.
2. Copy or download the setup. Add it to your project’s .mcp.json without replacing other servers.
3. Restart Claude Code.
4. If Claude asks you to approve the new server, approve it.
[Claude setup](https://code.claude.com/docs/en/mcp)

Codex
1. Save your token privately as TEMPO_AGENT_TOKEN.
2. Append the setup to ~/.codex/config.toml.
3. Restart Codex.
[Codex setup](https://developers.openai.com/codex/mcp)

Another one
1. Add a Streamable HTTP server in your app’s MCP settings.
2. Paste the address from the setup.
3. Set the Authorization header to Bearer, a space and your private token.
[Official page](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)

Program also lists Cloudroom and OpenMausBot.
[Cloudroom](https://www.cloudroom.dev/docs/cloud-environment)
[OpenMausBot](https://docs.openmausbot.com/docs/connected-apps/mcp)

## You should now see
Access created. Copy the token now. It disappears when you leave.
Copied. Use only in private settings. Clear your clipboard afterward.
Setup copied.
Tempo reached. Agent signed in, and the time.

## If it goes wrong
- Sign in with an approved account.
- Access ended. Create new access.
- Tempo reached. No agent sign-in yet. Check the URL and private token, then restart the agent.
- The agent may be asleep. Your task is saved. Open the agent and ask it to check inbox.
- Allow clipboard access and try again.
- Clipboard unavailable. Download the setup file instead.
- If the page does not open, stop.

## Take access back
1. Press Stop access.
2. You should see Access stopped.

## What the agent may never do
Approve changes. Change access. Read tasks unless you ticked Read my tasks. Send suggestions unless you ticked Send suggestions. Add tasks unless you ticked Add tasks. Keep working after Stop access or the end date. Delete a task. Change a task already saved.

## Good to know
Each agent can see and answer work you assign.
Send suggestions saves a suggestion. It does not add a task.
Add tasks writes a task at once.
Press Send task. Press Reply.
