-- OPTIONAL, run manually in the Supabase SQL editor (not a migration).
-- Calls the MentorOS notification endpoint every 10 minutes using the free
-- pg_cron + pg_net extensions. Replace the two placeholders first.
-- Enable the extensions in Dashboard → Database → Extensions if needed.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Keep the secret in Vault instead of in the job text.
select vault.create_secret('REPLACE_WITH_YOUR_CRON_SECRET', 'mentoros_cron_secret');

select cron.schedule(
  'mentoros-notifications',
  '*/10 * * * *',
  $$
  select net.http_get(
    url := 'https://REPLACE_WITH_YOUR_APP.vercel.app/api/cron/notifications',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'mentoros_cron_secret')
    ),
    timeout_milliseconds := 10000
  );
  $$
);

-- To stop: select cron.unschedule('mentoros-notifications');
-- To inspect: select * from cron.job_run_details order by start_time desc limit 20;
