-- Run after feedback.sql. Safe to rerun.
-- Adds MOT and service reminder sign-ups, guide prices for the website, "ready for collection"
-- on the customer's booking page, and the vehicle health check link with an approve button.
-- Customers only reach these through the site's server functions, never directly.
begin;

-- Two-step login for staff. The same definitions are in staff-access.sql for new installations;
-- they're repeated here so an existing site gets them by running this file alone.
-- Staff who have turned on two-step login must have used it in this session (Supabase marks the session aal2).
-- Staff who haven't turned it on are not affected.
create or replace function public.mfa_satisfied()
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  claims text := current_setting('request.jwt.claims', true);
  enrolled boolean := false;
begin
  if coalesce(claims, '') <> '' and (claims::jsonb ->> 'aal') = 'aal2' then return true; end if;
  if to_regclass('auth.mfa_factors') is null then return true; end if;
  execute 'select exists (select 1 from auth.mfa_factors where user_id = $1 and status = ''verified'')' into enrolled using auth.uid();
  return not enrolled;
end;
$$;
revoke all on function public.mfa_satisfied() from public, anon;
grant execute on function public.mfa_satisfied() to authenticated;

create or replace function public.has_permission(p_permission text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.staff
    where user_id = auth.uid() and active and p_permission = any(permissions))
    and public.mfa_satisfied();
$$;
revoke all on function public.has_permission(text) from public, anon;
grant execute on function public.has_permission(text) to authenticated;

create or replace function public.is_workshop_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.staff where user_id = auth.uid() and active) and public.mfa_satisfied();
$$;

-- MOT and service reminder sign-ups ---------------------------------------------------------
create table if not exists public.reminder_signups (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 80),
  email text not null check (char_length(email) between 3 and 254),
  phone text not null default '' check (char_length(phone) <= 25),
  reg_no text not null check (reg_no ~ '^[A-Z0-9]{2,8}$'),
  mot_due date,
  remind_mot boolean not null default true,
  remind_service boolean not null default false,
  consented_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (reg_no, email)
);
alter table public.reminder_signups enable row level security;
revoke all on public.reminder_signups from anon, authenticated;

create or replace function public.add_reminder_signup(p_details jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  name_value text := btrim(coalesce(p_details->>'name', ''));
  email_value text := lower(btrim(coalesce(p_details->>'email', '')));
  phone_value text := btrim(coalesce(p_details->>'phone', ''));
  reg_value text := upper(regexp_replace(coalesce(p_details->>'reg_no', ''), '\s', '', 'g'));
  due_value date;
  mot_value boolean := coalesce((p_details->>'remind_mot')::boolean, false);
  service_value boolean := coalesce((p_details->>'remind_service')::boolean, false);
begin
  if coalesce((p_details->>'consent')::boolean, false) is not true then
    raise exception 'Please agree to us contacting you about reminders.';
  end if;
  if char_length(name_value) not between 1 and 80 then raise exception 'Please enter your name.'; end if;
  if char_length(email_value) > 254 or email_value !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'Please enter a valid email address.'; end if;
  if phone_value <> '' and (char_length(phone_value) > 25 or phone_value !~ '^\+?[0-9 ()-]{7,25}$') then raise exception 'Please enter a valid phone number, or leave it blank.'; end if;
  if reg_value !~ '^[A-Z0-9]{2,8}$' then raise exception 'Please enter a registration with 2-8 letters or numbers.'; end if;
  if not (mot_value or service_value) then raise exception 'Choose an MOT reminder, a service reminder or both.'; end if;
  begin
    due_value := nullif(p_details->>'mot_due', '')::date;
  exception when others then
    raise exception 'Please enter a valid MOT due date, or leave it blank.';
  end;
  if due_value is not null and due_value not between current_date - 366 and current_date + 3660 then
    raise exception 'Please check the MOT due date.';
  end if;
  -- A ceiling on everyone's sign-ups keeps a flood of spam out.
  if (select count(*) from public.reminder_signups where created_at > now() - interval '1 hour') >= 40 then
    raise exception 'We are receiving a lot of sign-ups right now. Please try again later.';
  end if;
  insert into public.reminder_signups (name, email, phone, reg_no, mot_due, remind_mot, remind_service)
  values (name_value, email_value, phone_value, reg_value, due_value, mot_value, service_value)
  on conflict (reg_no, email) do update set name = excluded.name, phone = excluded.phone,
    mot_due = coalesce(excluded.mot_due, public.reminder_signups.mot_due), remind_mot = excluded.remind_mot,
    remind_service = excluded.remind_service, consented_at = now();
end;
$$;
revoke all on function public.add_reminder_signup(jsonb) from public, anon, authenticated;
grant execute on function public.add_reminder_signup(jsonb) to service_role;

create or replace function public.list_reminder_signups()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.has_permission('bookings_view') then
    raise exception 'You do not have permission to see reminder sign-ups.';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(r) order by r.mot_due nulls last, r.created_at desc)
    from (select id, name, email, phone, reg_no, mot_due, remind_mot, remind_service, created_at from public.reminder_signups) r), '[]');
end;
$$;
revoke all on function public.list_reminder_signups() from public, anon;
grant execute on function public.list_reminder_signups() to authenticated;

create or replace function public.delete_reminder_signup(p_id bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.has_permission('bookings_manage') then
    raise exception 'You do not have permission to remove reminder sign-ups.';
  end if;
  delete from public.reminder_signups where id = p_id;
end;
$$;
revoke all on function public.delete_reminder_signup(bigint) from public, anon;
grant execute on function public.delete_reminder_signup(bigint) to authenticated;

-- Guide prices on the website --------------------------------------------------------------
create table if not exists public.price_guide (
  id bigint generated always as identity primary key,
  job text not null check (char_length(job) between 1 and 80),
  price numeric(8, 2) not null check (price >= 0 and price < 100000),
  note text not null default '' check (char_length(note) <= 120),
  position integer not null default 0
);
alter table public.price_guide enable row level security;
revoke all on public.price_guide from anon, authenticated;

create or replace function public.get_price_guide()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('job', job, 'price', price, 'note', note) order by position, id), '[]')
  from public.price_guide;
$$;
revoke all on function public.get_price_guide() from public;
grant execute on function public.get_price_guide() to anon, authenticated;

-- Replaces the whole list. An empty list hides the price guide on the website.
create or replace function public.save_price_guide(p_items jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  item jsonb;
  index_value integer := 0;
begin
  if not public.has_permission('admin') then
    raise exception 'You do not have permission to change prices.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 30 then
    raise exception 'The price list can have up to 30 jobs.';
  end if;
  delete from public.price_guide where true;
  for item in select value from jsonb_array_elements(p_items) loop
    if char_length(btrim(coalesce(item->>'job', ''))) not between 1 and 80 then raise exception 'Each price needs a job name of up to 80 characters.'; end if;
    begin
      if (item->>'price')::numeric < 0 or (item->>'price')::numeric >= 100000 then raise exception 'bad price'; end if;
    exception when others then
      raise exception 'Enter a price in pounds for %.', btrim(item->>'job');
    end;
    insert into public.price_guide (job, price, note, position)
    values (btrim(item->>'job'), round((item->>'price')::numeric, 2), left(btrim(coalesce(item->>'note', '')), 120), index_value);
    index_value := index_value + 1;
  end loop;
end;
$$;
revoke all on function public.save_price_guide(jsonb) from public, anon;
grant execute on function public.save_price_guide(jsonb) to authenticated;

-- Booking progress and the vehicle health check --------------------------------------------
alter table public.jobs add column if not exists health_approval jsonb;

-- Extra detail for the customer's booking page: whether the car is ready and a health check exists.
create or replace function public.booking_progress_by_token(p_token uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'ready', coalesce((j.job_card->>'qc_passed')::boolean, false),
    'health_check', exists (select 1 from jsonb_each_text(coalesce(j.job_card->'checks', '{}')) c where c.value in ('ok', 'advisory', 'repair'))
      or jsonb_array_length(coalesce(j.job_card->'photos', '[]')) > 0,
    'approved_at', j.health_approval->>'approved_at')
  from public.booking_tokens t join public.jobs j on j.id = t.job_id
  where t.token = p_token;
$$;
revoke all on function public.booking_progress_by_token(uuid) from public, anon, authenticated;
grant execute on function public.booking_progress_by_token(uuid) to service_role;

-- What the customer sees on the health check page. Prices and staff notes stay private.
create or replace function public.health_check_by_token(p_token uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'reg_no', v.reg_no, 'make', v.make, 'model', v.model,
    'first_name', coalesce(nullif(split_part(j.contact_name, ' ', 1), ''), c.first_name),
    'booking_date', j.booking_date, 'status', j.status,
    'mileage', coalesce(j.job_card->>'mileage', ''),
    'checks', coalesce(j.job_card->'checks', '{}'),
    'tyres', coalesce(j.job_card->'tyres', '{}'),
    'brakes', coalesce(j.job_card->'brakes', '{}'),
    'inspection_notes', coalesce(j.job_card->>'inspection_notes', ''),
    'additional_work', coalesce(j.job_card->>'additional_work', ''),
    'advisory_report', coalesce(j.job_card->>'advisory_report', ''),
    'photos', coalesce(j.job_card->'photos', '[]'),
    'approval', j.health_approval,
    'can_approve', j.status not in ('Completed', 'Cancelled', 'No-show'))
  from public.booking_tokens t
  join public.jobs j on j.id = t.job_id
  left join public.vehicles v on v.id = j.vehicle_id
  left join public.customers c on c.id = v.customer_id
  where t.token = p_token;
$$;
revoke all on function public.health_check_by_token(uuid) from public, anon, authenticated;
grant execute on function public.health_check_by_token(uuid) to service_role;

create or replace function public.approve_health_check(p_token uuid, p_note text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  job_key bigint;
begin
  select t.job_id into job_key from public.booking_tokens t join public.jobs j on j.id = t.job_id
    where t.token = p_token and j.status not in ('Completed', 'Cancelled', 'No-show');
  if job_key is null then
    raise exception 'This health check can no longer be approved online. Please call the workshop.';
  end if;
  update public.jobs set health_approval = jsonb_build_object('approved_at', now(), 'note', left(btrim(coalesce(p_note, '')), 500))
    where id = job_key;
  return public.booking_summary(job_key);
end;
$$;
revoke all on function public.approve_health_check(uuid, text) from public, anon, authenticated;
grant execute on function public.approve_health_check(uuid, text) to service_role;

-- Staff: the private link to send, and whether the customer has approved the work.
create or replace function public.health_check_link(p_job_id bigint)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  if not (public.has_permission('job_cards') or public.has_permission('bookings_manage')) then
    raise exception 'You do not have permission to send health checks.';
  end if;
  if not exists (select 1 from public.jobs where id = p_job_id) then raise exception 'This booking no longer exists.'; end if;
  return jsonb_build_object('token', public.booking_token_for(p_job_id),
    'approval', (select health_approval from public.jobs where id = p_job_id));
end;
$$;
revoke all on function public.health_check_link(bigint) from public, anon;
grant execute on function public.health_check_link(bigint) to authenticated;

commit;
