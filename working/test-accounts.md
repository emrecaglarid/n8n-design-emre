# Test accounts for the demo

These accounts stand in for "the real apps". Only a person can create them, because of
sign-up checks, email verification and terms. After each one exists, Claude adds the n8n
credential on :5680 and fills it with demo data.

| App | Account | What n8n needs | Notes |
|---|---|---|---|
| Gmail + Google Sheets | a new Google account for the shop, for example harborpine.demo@gmail.com | a Google Cloud project with the Gmail and Sheets APIs on, an OAuth consent screen in Testing with the account added as a test user, and an OAuth client with the redirect `http://localhost:5680/rest/oauth2-credential/callback` | self-hosted n8n has no managed Google OAuth |
| "Dana", the customer | a second mailbox you can open | nothing | used to check that no email arrives |
| Slack | a free workspace with #support | a Slack app with the bot scopes `chat:write`, `channels:read` and `channels:history`, installed to the workspace, with its bot token | invite the bot to #support |
| HubSpot | a free developer test account | a private app token with `crm.objects.contacts.read` and `crm.objects.contacts.write` | create Dana Lee as a contact |
| Shopify (open) | a Partner account and a development store | a custom app token with `read_orders` | order numbers start at #1001, so the demo message must use a real number |
