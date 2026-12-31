# Get your own Anthropic API key

A Claude subscription is for chatting on Claude. Hosted Tempo does not use that subscription. Tempo needs a Developer API key. You pay Anthropic for what you use.

[Paid Claude plans and the Console are separate](https://support.claude.com/en/articles/9876003-why-is-claude-api-usage-billed-separately-from-my-paid-claude-plan). [The Pro plan does not include API usage](https://support.claude.com/en/articles/8325606-what-is-the-pro-plan).

## What it costs

The Claude API has no free tier. Buy credits first. The smallest buy is $5. Credits expire after one year. Credit buys are not refunded. Failed calls are not charged.

Haiku 5.5 starts at $0.10 in and $0.50 out per million tokens. Sonnet 5.6 is $2 and $10. Opus 5.6 is $4 and $20. A token is a small piece of text.

[How you pay](https://support.claude.com/en/articles/8977456-how-do-i-pay-for-my-claude-api-usage). [Prices](https://platform.claude.com/docs/en/about-claude/pricing). [Model names](https://platform.claude.com/docs/en/about-claude/models/overview).

## Buy credits

1. Open the Billing page in the Claude Console.
2. Click **Buy credits**.
3. Enter the amount. Confirm.

You should see your credit balance on that page.

## Set a spending limit

1. Open Spend limits in the Claude Console.
2. Next to **Monthly spend limit**, click **Set limit** or **Adjust limit**.
3. Enter a new value. It cannot be higher than your tier cap.

The official page does not name a later button.

[Spend limits](https://platform.claude.com/docs/en/api/rate-limits).

## Get the key

1. Open the [Claude Console](https://platform.claude.com/). Sign in, or create an account.
2. Open the [API keys](https://platform.claude.com/keys/api-keys) page.
3. Click **Create key**.
4. If the box first offers other ways to connect, click **Somewhere else**.
5. Name the key. Choose how long it lasts.
6. Copy the key now. The Console shows the full key only once. Keep it private.

[Get your Claude API key](https://platform.claude.com/docs/en/get-api-key).

## Put the key in Tempo

1. Open **Coach**.
2. Press **Who answers?**
3. You should see **AI keys**.
4. Under **Add a key**, set **Provider** to **Anthropic**.
5. Type a **Name**.
6. Paste the key into **Key**.
7. In **Models**, type `claude-haiku-5-5`.
8. Press **Add key**.
9. You should see the name, Anthropic, and **ends with** the last 4 characters.
10. Press **Test**.
11. You should see **It works.**

Tempo locks the key on our server. Only the last 4 characters are ever shown.

## If it goes wrong

- If you lose the key, create a new one.
- If **Test** says **That didn't work. Check the key and the model name.**, check both.
- If you run out of credits, buy more.
- If **Create key** is missing, check your role.

## Take it back

1. On **AI keys**, press **Remove**.
2. On the API keys page, **Disable** stops the key. **Re-enable** can turn it back on.
3. **Delete** is permanent.

[Manage API keys](https://platform.claude.com/docs/en/manage-claude/api-keys).
