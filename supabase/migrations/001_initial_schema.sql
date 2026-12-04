-- Portable PostgreSQL / Supabase Migration Reference for AgriAdvisor
-- Provided alongside active Firestore persistence & RLS for Vercel + Supabase portability.

create type user_role as enum ('farmer', 'admin');
create type crop_stage as enum ('germination', 'vegetative', 'flowering', 'fruiting', 'harvest_ready');
create type moisture_status as enum ('low', 'optimal', 'high');

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  role user_role not null default 'farmer',
  preferred_language text not null default 'en' check (preferred_language in ('en', 'hi', 'mr', 'es')),
  region text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.farms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  region text not null,
  crop_type text not null,
  crop_stage crop_stage not null default 'vegetative',
  area_hectares numeric(8,2) not null,
  created_at timestamptz not null default now()
);

create table if not exists public.sensors (
  id text primary key,
  farm_id uuid not null references public.farms(id) on delete cascade,
  label text not null,
  region text not null,
  status text not null default 'active' check (status in ('active', 'maintenance', 'offline')),
  battery_pct numeric(5,2) not null default 100,
  last_reading_at timestamptz default now()
);

create table if not exists public.sensor_readings (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id) on delete cascade,
  sensor_id text not null references public.sensors(id) on delete cascade,
  soil_moisture numeric(5,2) not null,
  temperature numeric(5,2) not null,
  humidity numeric(5,2) not null,
  nitrogen numeric(6,2) not null,
  phosphorus numeric(6,2) not null,
  potassium numeric(6,2) not null,
  moisture_status moisture_status not null,
  risk_flags text[] not null default '{}',
  recorded_at timestamptz not null default now()
);

create table if not exists public.disease_reports (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id) on delete cascade,
  image_path text not null,
  disease_name text not null,
  confidence numeric(5,2) not null,
  severity text not null check (severity in ('low', 'medium', 'high')),
  affected_area text not null,
  plain_explanation text not null,
  language text not null,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.recommendations (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id) on delete cascade,
  reading_id uuid references public.sensor_readings(id) on delete cascade,
  disease_report_id uuid references public.disease_reports(id) on delete set null,
  language text not null,
  severity text not null check (severity in ('low', 'medium', 'high')),
  headline text not null,
  action_steps text[] not null,
  timing_window text not null,
  why_it_matters text not null,
  acknowledged boolean not null default false,
  created_at timestamptz not null default now()
);

-- Enable Row-Level Security
alter table public.profiles enable row level security;
alter table public.farms enable row level security;
alter table public.sensors enable row level security;
alter table public.sensor_readings enable row level security;
alter table public.disease_reports enable row level security;
alter table public.recommendations enable row level security;

-- Farmers only access their own farm's data; admins access all regions
create policy "farmers_own_farms" on public.farms
  for select using (
    owner_id = auth.uid() or exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
  );

create policy "farmers_own_readings" on public.sensor_readings
  for select using (
    exists (select 1 from public.farms f where f.id = farm_id and f.owner_id = auth.uid())
    or exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
  );

create policy "farmers_own_disease_reports" on public.disease_reports
  for select using (
    exists (select 1 from public.farms f where f.id = farm_id and f.owner_id = auth.uid())
    or exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
  );

create policy "farmers_own_recommendations" on public.recommendations
  for select using (
    exists (select 1 from public.farms f where f.id = farm_id and f.owner_id = auth.uid())
    or exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
  );
