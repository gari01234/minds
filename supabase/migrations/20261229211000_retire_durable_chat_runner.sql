-- The «durable» text-only chat is retired (29.12.2026, Gari: «sí, hazlo»). No client has asked for it since 11.11.2026, and
-- its reconciler looked at minds_chat_jobs every minute. Only the schedule goes; the table, its rows and its rules stay.
do $$
begin
  if exists (select 1 from cron.job where jobname='minds-chat-runner') then
    perform cron.unschedule('minds-chat-runner');
  end if;
end $$;
