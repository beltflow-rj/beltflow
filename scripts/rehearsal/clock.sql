create schema clock;
create table clock.shift (seconds bigint not null);
insert into clock.shift values (0);
set allow_system_table_mods = on;
alter function pg_catalog.now() rename to now_real;
alter function pg_catalog.clock_timestamp() rename to clock_timestamp_real;
create function clock.shift_by() returns interval language sql stable security definer parallel safe set search_path = ''
  as $$ select make_interval(secs => seconds) from clock.shift $$;
grant usage on schema clock to public;
create function pg_catalog.now() returns timestamptz language sql stable parallel safe
  as $$ select pg_catalog.now_real() + clock.shift_by() $$;
create function pg_catalog.clock_timestamp() returns timestamptz language sql volatile parallel safe
  as $$ select pg_catalog.clock_timestamp_real() + clock.shift_by() $$;
