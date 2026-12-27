-- STRAGG production schema for Supabase
-- Run this file in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  telegram text,
  role text not null default 'member' check (role in ('member','recruiter','team_lead','squad_lead','admin')),
  team_id uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

alter table public.profiles add constraint profiles_team_id_fkey
  foreign key (team_id) references public.teams(id) on delete set null;

create table if not exists public.join_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  requested_role text not null default 'recruiter' check (requested_role in ('recruiter')),
  message text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  contact text not null,
  offer_name text not null,
  consent_confirmed boolean not null default false check (consent_confirmed = true),
  consent_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending','accepted','in_progress','completed','rejected')),
  created_by uuid not null references public.profiles(id),
  team_id uuid references public.teams(id) on delete set null,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.payouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  amount numeric(12,2) not null check (amount >= 0),
  description text,
  status text not null default 'pending' check (status in ('pending','approved','paid','rejected')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists leads_created_by_idx on public.leads(created_by);
create index if not exists leads_team_id_idx on public.leads(team_id);
create index if not exists join_requests_user_id_idx on public.join_requests(user_id);
create index if not exists payouts_user_id_idx on public.payouts(user_id);

-- Create a profile automatically after signup. Users cannot choose their own role.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id,email,full_name,telegram)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name',''),
    coalesce(new.raw_user_meta_data->>'telegram','')
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

create or replace function public.current_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.is_manager()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('admin','team_lead','squad_lead')
  )
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id=auth.uid() and p.role='admin')
$$;

alter table public.profiles enable row level security;
alter table public.teams enable row level security;
alter table public.join_requests enable row level security;
alter table public.leads enable row level security;
alter table public.payouts enable row level security;

-- Profiles: own profile, plus management visibility. Only admins may change roles.
create policy "profiles read self or management" on public.profiles for select to authenticated
using (id=auth.uid() or public.is_manager());
create policy "admin update profiles" on public.profiles for update to authenticated
using (public.is_admin()) with check (public.is_admin());

-- Teams: members can see available teams; managers/admins can create and manage.
create policy "authenticated read teams" on public.teams for select to authenticated using (true);
create policy "admin create teams" on public.teams for insert to authenticated with check (public.is_admin());
create policy "admin update teams" on public.teams for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin delete teams" on public.teams for delete to authenticated using (public.is_admin());

-- Join requests: users create/read their own; managers can read and review.
create policy "users create own join request" on public.join_requests for insert to authenticated
with check (user_id=auth.uid() and status='pending' and requested_role='recruiter');
create policy "users and managers read join requests" on public.join_requests for select to authenticated
using (user_id=auth.uid() or public.is_manager());
create policy "managers review join requests" on public.join_requests for update to authenticated
using (public.is_manager()) with check (public.is_manager());


-- When a manager approves a request, attach the member to the selected team
-- and grant the base recruiter role. Higher roles remain admin-assigned.
create or replace function public.apply_approved_join_request()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'approved' and old.status is distinct from 'approved' then
    update public.profiles
      set team_id = new.team_id,
          role = 'recruiter'
      where id = new.user_id;
  end if;
  return new;
end;
$$;

drop trigger if exists on_join_request_approved on public.join_requests;
create trigger on_join_request_approved
after update of status on public.join_requests
for each row execute procedure public.apply_approved_join_request();

-- Leads: users only see their own. Managers see team leads; admins see all.
create policy "read own or managed leads" on public.leads for select to authenticated
using (
  created_by=auth.uid()
  or public.is_admin()
  or (public.is_manager() and team_id is not null and team_id=(select team_id from public.profiles where id=auth.uid()))
);
create policy "create own consented leads" on public.leads for insert to authenticated
with check (created_by=auth.uid() and consent_confirmed=true and status='pending');
create policy "managers update leads" on public.leads for update to authenticated
using (
  public.is_admin()
  or (public.is_manager() and team_id is not null and team_id=(select team_id from public.profiles where id=auth.uid()))
) with check (
  public.is_admin()
  or (public.is_manager() and team_id is not null and team_id=(select team_id from public.profiles where id=auth.uid()))
);

-- Payouts: users see their own; admins manage all payout records.
create policy "users read own payouts" on public.payouts for select to authenticated
using (user_id=auth.uid() or public.is_admin());
create policy "admins create payouts" on public.payouts for insert to authenticated
with check (public.is_admin());
create policy "admins update payouts" on public.payouts for update to authenticated
using (public.is_admin()) with check (public.is_admin());
create policy "admins delete payouts" on public.payouts for delete to authenticated
using (public.is_admin());

-- Important: bootstrap the first admin manually after signing up.
-- In Supabase SQL Editor, replace EMAIL with the exact account email:
-- update public.profiles set role='admin' where email='EMAIL';
