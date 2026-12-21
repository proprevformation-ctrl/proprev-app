-- Appelle l'application toutes les 5 minutes pour envoyer les mails programmés.
-- Remplacer ADRESSE_DE_L_APPLICATION et SECRET_CRON avant d'exécuter (SQL Editor de Supabase).
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'cockpit-mails-programmes',
  '*/5 * * * *',
  $$
  select net.http_get(
    url := 'https://ADRESSE_DE_L_APPLICATION/api/cron/mails',
    headers := jsonb_build_object('Authorization', 'Bearer SECRET_CRON')
  );
  $$
);
