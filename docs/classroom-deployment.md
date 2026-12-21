# Deploy BlockQuest Classroom

The existing Sites edition and local HTML preview remain single-device. For a live classroom, deploy this checkout as a separate Vercel project. Set the project root to this checkout and use its `vercel.json`. The build serves static files from `vercel-static/` and runs the endpoints from `api/`.

## Configure Supabase

1. Create a school-approved Supabase project in an appropriate region. Apply [the classroom migration](../supabase/migrations/202612210001_blockquest_classroom.sql) in the SQL Editor or using the Supabase CLI. It creates `quests` and `quest_sessions` with row-level security. The publishable key can look up an active quest only by an exact code. It cannot list quests or access student progress.
2. Enable Supabase Cron and schedule daily deletion of expired quests. The foreign key also deletes their sessions. Codes and dashboards expire after 14 days. The purge job handles physical deletion from the live database.

   ```sql
   select cron.schedule(
     'blockquest-purge-expired',
     '15 2 * * *',
     $$delete from public.quests where expires_at <= now()$$
   );
   ```

3. Set the variables from [the example environment file](../.env.example) in Vercel. Keep them out of source control and browser scripts. For `SUPABASE_ANON_KEY`, use a publishable key (`sb_publishable_…`) or legacy anon JWT. For `SUPABASE_SERVICE_ROLE_KEY`, use a server secret key (`sb_secret_…`) or the legacy service-role key. The server secret handles publish and session requests. Use a dedicated database project so this key is scoped to BlockQuest.
4. Set `BLOCKQUEST_TEACHER_ACCESS_CODE` to a random secret of at least 24 characters. Share it with staff only. Staff on the same deployment can see its active classrooms. Set the OpenAI-compatible HTTPS endpoint, a model that supports strict structured output, and its API key. The parser requests `store: false`. Read-aloud uses the same server-side key for the OpenAI Speech API. Send a test reading request with a joined classroom session or through an unlocked mission preview.

## Verify with two devices

1. In Teacher Mode, enter the staff code. Confirm the curriculum contains no personal information. Upload a small .txt or .md file, preview and review the game, then publish. Copy the URL or share the six-character code privately with the class.
2. On another device, open the URL or enter the code on the landing screen. The student receives a generated callsign. Try an incorrect placement, solve the puzzle and continue to the journal. Teacher Mode polls the selected quest every four seconds while the dashboard is visible.
3. Refresh the student tab and use the same code to resume. Check that the dashboard still contains one row for that callsign. Open a separate browser profile to simulate another student. Verify that students cannot open the dashboard without the staff access code.
4. Confirm expired codes cannot be used and scheduled deletion runs. Check that request bodies and authorization headers are excluded from any configured log drains, analytics or observability tools. For a school-wide rollout, verify platform abuse controls, including limiting repeat classroom joins at the hosting layer.

## Data handling

The live app accepts only a join code from students. It generates their callsigns and syncs stage, per-obstacle retry totals and completion. Session rows also contain an irreversible hash of a random session credential. The browser keeps the credential and mechanical puzzle state in tab-scoped session storage to support reloads. No student accounts, free-text submissions, tracking cookies or analytics are used by BlockQuest.

Files are decoded in browser memory. The Vercel function processes extracted text in memory and sends it to the configured AI provider. When someone requests natural read-aloud, Vercel sends the selected task text to OpenAI for speech synthesis. The database receives only the reviewed playable configuration. Source documents, parser evidence quotes and selection notes are excluded. Review titles, clues and generated puzzle text for identifying details before publishing. Any person with a valid code can read the mission, so keep sensitive material out of all quests.

Anonymous entry and generated aliases minimize student data. Alias-linked progress can still be personal data if someone can link the alias to a student. Infrastructure may process IP addresses and the AI provider may retain curriculum text under its own settings. The school should confirm its GDPR basis, processor terms, retention, EU/EEA hosting and transfer arrangements before use. Review backups and provider logs separately from the live database purge.

- [Vercel environment variables](https://vercel.com/docs/environment-variables)
- [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)
- [Supabase Cron](https://supabase.com/docs/guides/cron/quickstart)
- [OpenAI API data controls](https://developers.openai.com/api/docs/guides/your-data)
- [European Commission GDPR guidance](https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/application-gdpr_en)
