-- CAMPAMENTO LOS PINOS · esquema compartido
-- Ejecutar completo en Supabase > SQL Editor, después de crear el proyecto.

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text unique,
  display_name text,
  role text not null default 'collaborator' check (role in ('admin','collaborator')),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles(user_id,email,display_name,role)
  values (new.id,new.email,coalesce(new.raw_user_meta_data->>'name',split_part(new.email,'@',1)),'collaborator')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
after insert on auth.users
for each row execute procedure public.handle_new_user();

create table if not exists public.camp_state (
  id integer primary key check (id = 1),
  state_json jsonb not null,
  version bigint not null default 1,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

insert into public.camp_state(id,state_json,version)
values (1, jsonb_build_object('campName','Campamento Los Pinos','cabins','[]'::jsonb,'people','[]'::jsonb), 1)
on conflict (id) do nothing;

create table if not exists public.activity_log (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id),
  action text not null,
  state_version bigint not null,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.camp_state enable row level security;
alter table public.activity_log enable row level security;

-- Función auxiliar SECURITY DEFINER para consultar el rol sin recursión de RLS.
create or replace function public.current_user_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where user_id = auth.uid() and role = 'admin');
$$;
revoke all on function public.current_user_is_admin() from public, anon;
grant execute on function public.current_user_is_admin() to authenticated;

drop policy if exists "profile read own or admin" on public.profiles;
create policy "profile read own or admin" on public.profiles
for select to authenticated
using (user_id = auth.uid() or public.current_user_is_admin());

drop policy if exists "authenticated read camp state" on public.camp_state;
create policy "authenticated read camp state" on public.camp_state
for select to authenticated using (true);

drop policy if exists "admin read activity log" on public.activity_log;
create policy "admin read activity log" on public.activity_log
for select to authenticated using (public.current_user_is_admin());

-- No se permite escribir directamente las tablas desde el navegador.
revoke insert, update, delete on public.camp_state from anon, authenticated;
revoke insert, update, delete on public.profiles from anon, authenticated;
revoke insert, update, delete on public.activity_log from anon, authenticated;
grant select on public.profiles, public.camp_state, public.activity_log to authenticated;

create or replace function public.save_camp_state(p_state jsonb, p_expected_version bigint)
returns table(new_version bigint)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_old jsonb;
  v_version bigint;
  v_new_version bigint;
begin
  select role into v_role from public.profiles where user_id = auth.uid();
  if v_role is null then raise exception 'Usuario sin perfil autorizado'; end if;
  if jsonb_typeof(p_state->'cabins') is distinct from 'array' or jsonb_typeof(p_state->'people') is distinct from 'array' then
    raise exception 'Formato de distribución inválido';
  end if;

  select state_json, version into v_old, v_version
  from public.camp_state where id = 1 for update;
  if v_version is null then raise exception 'No existe el registro inicial de la distribución'; end if;
  if v_version <> p_expected_version then raise exception 'VERSION_CONFLICT: la distribución cambió en otro dispositivo'; end if;

  -- Validaciones básicas del modelo para cualquier usuario.
  if exists (
    select 1
    from jsonb_array_elements(p_state->'people') person
    where not exists (
      select 1 from jsonb_array_elements(p_state->'cabins') cabin
      where cabin->>'id' = person->>'cabinId'
    ) or coalesce(person->>'type','') not in ('Campero','Staff')
  ) then
    raise exception 'Hay personas con cabaña o tipo de registro inválido';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_state->'people') person
    where nullif(person->>'sharedWith','') is not null
      and (
        person->>'type' <> 'Campero'
        or not exists (
          select 1 from jsonb_array_elements(p_state->'people') partner
          where partner->>'id' = person->>'sharedWith'
            and partner->>'cabinId' = person->>'cabinId'
            and partner->>'type' = 'Campero'
            and coalesce(partner->>'sharedWith','') = ''
        )
      )
  ) then
    raise exception 'La relación de cama compartida no es válida';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_state->'cabins') cabin
    where (
      select count(*) from jsonb_array_elements(p_state->'people') person
      where person->>'cabinId' = cabin->>'id'
    ) - (
      select count(*) from jsonb_array_elements(p_state->'people') person
      where person->>'cabinId' = cabin->>'id' and coalesce(person->>'sharedWith','') <> ''
    ) > coalesce((cabin->>'capacity')::integer,0)
  ) then
    raise exception 'La distribución supera la capacidad de una o más cabañas';
  end if;

  if v_role <> 'admin' then
    -- Los colaboradores solo pueden agregar asignaciones nuevas.
    if (p_state->'cabins') is distinct from (v_old->'cabins')
       or coalesce(p_state->>'campName','') is distinct from coalesce(v_old->>'campName','') then
      raise exception 'Permiso insuficiente: solo un administrador puede modificar cabañas o configuración';
    end if;
    if not ((p_state->'people') @> (v_old->'people')) then
      raise exception 'Permiso insuficiente: el colaborador no puede editar ni eliminar asignaciones existentes';
    end if;
  end if;

  update public.camp_state
  set state_json = p_state - 'locked', version = version + 1,
      updated_by = auth.uid(), updated_at = now()
  where id = 1 returning version into v_new_version;

  insert into public.activity_log(user_id,action,state_version)
  values (auth.uid(), case when v_role='admin' then 'Actualización administrativa de distribución' else 'Nuevas asignaciones de colaboradores' end, v_new_version);

  return query select v_new_version;
end;
$$;

revoke all on function public.save_camp_state(jsonb,bigint) from public, anon;
grant execute on function public.save_camp_state(jsonb,bigint) to authenticated;

-- Habilitar cambios en tiempo real para la tabla de distribución.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'camp_state'
  ) then
    alter publication supabase_realtime add table public.camp_state;
  end if;
end $$;
