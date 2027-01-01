# Project Sync: setup

1. **Supabase:** create a project, run `schema.sql`, then `002_features.sql` and `003_repo_features.sql` , `004_planning.sql` and `005_updates.sql`, in the SQL editor. Under Authentication > URL Configuration, add `http://localhost:3000/auth/callback` as a redirect URL.
2. **Webhook tunnel:** GitHub cannot reach localhost. Create a channel at https://smee.io and run
   `npx smee-client --url <channel-url> --target http://localhost:3000/api/github/webhook`
   (testing only; do not send real private code through it).
3. **GitHub App** (GitHub > Settings > Developer settings > GitHub Apps > New):
   - Callback URL: `http://localhost:3000/api/github/callback`
   - Webhook URL: your smee channel. Set a long random webhook secret.
   - Repository permissions: Contents (read), Pull requests (read), Issues (read and write)
   - Subscribe to events: Push, Pull request, Issue comment
   - Generate a client secret, and a private key saved as `github-app.pem` in the project folder.
4. Copy `.env.example` to `.env.local` and fill it in. Never commit this file.
5. `npm install`, then `npm run dev`.

Supabase's built-in email sender allows only a few messages and is meant for testing. Add your own SMTP provider before inviting real users.

Invites are not emailed: tell your teammate to sign in with the invited address.
