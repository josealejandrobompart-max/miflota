-- MiFlota · base de datos en Supabase
-- Pegar completo en Supabase → SQL Editor → Run. Se puede correr más de una vez.

-- Usuarios con acceso y su rol
create table if not exists public.miembros (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email   text,
  nombre  text,
  rol     text not null default 'lector' check (rol in ('admin','editor','lector')),
  creado  timestamptz not null default now()
);

-- Todos los datos de la app: app/config, planes/AAAA-MM, pagos/<lunes>, sicof/<fecha>
create table if not exists public.docs (
  path       text primary key,
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.miembros enable row level security;
alter table public.docs     enable row level security;

create or replace function public.mi_rol() returns text
language sql stable security definer set search_path = public
as $$ select rol from public.miembros where user_id = auth.uid() $$;

-- docs: leen todos los miembros; escriben administrador y editores
drop policy if exists docs_leer on public.docs;
drop policy if exists docs_crear on public.docs;
drop policy if exists docs_cambiar on public.docs;
drop policy if exists docs_borrar on public.docs;
create policy docs_leer    on public.docs for select using (public.mi_rol() is not null);
create policy docs_crear   on public.docs for insert with check (public.mi_rol() in ('admin','editor'));
create policy docs_cambiar on public.docs for update using (public.mi_rol() in ('admin','editor')) with check (public.mi_rol() in ('admin','editor'));
create policy docs_borrar  on public.docs for delete using (public.mi_rol() = 'admin');

-- miembros: cada uno ve su fila; el administrador ve todas (los cambios van por las funciones de abajo)
drop policy if exists miembros_leer on public.miembros;
create policy miembros_leer on public.miembros for select using (user_id = auth.uid() or public.mi_rol() = 'admin');

-- La primera persona que crea su cuenta queda como administrador
create or replace function public.primer_admin() returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.miembros) then
    insert into public.miembros(user_id, email, nombre, rol)
    values (new.id, new.email, coalesce(new.raw_user_meta_data->>'nombre', ''), 'admin');
  end if;
  return new;
end $$;
drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario after insert on auth.users for each row execute function public.primer_admin();

-- Administración de usuarios desde la app
create or replace function public.agregar_miembro(p_email text, p_rol text) returns void
language plpgsql security definer set search_path = public
as $$
declare u auth.users;
begin
  if public.mi_rol() <> 'admin' then raise exception 'Solo el administrador puede dar acceso'; end if;
  if p_rol not in ('admin','editor','lector') then raise exception 'Rol no válido'; end if;
  select * into u from auth.users where lower(email) = lower(trim(p_email));
  if u.id is null then raise exception 'El usuario no existe'; end if;
  insert into public.miembros(user_id, email, nombre, rol)
  values (u.id, u.email, coalesce(u.raw_user_meta_data->>'nombre', ''), p_rol)
  on conflict (user_id) do update set rol = excluded.rol;
end $$;

create or replace function public.cambiar_rol(p_user uuid, p_rol text) returns void
language plpgsql security definer set search_path = public
as $$
begin
  if public.mi_rol() <> 'admin' then raise exception 'Solo el administrador'; end if;
  if p_user = auth.uid() and p_rol <> 'admin' then raise exception 'No puedes quitarte el rol de administrador'; end if;
  update public.miembros set rol = p_rol where user_id = p_user;
end $$;

create or replace function public.quitar_miembro(p_user uuid) returns void
language plpgsql security definer set search_path = public
as $$
begin
  if public.mi_rol() <> 'admin' then raise exception 'Solo el administrador'; end if;
  if p_user = auth.uid() then raise exception 'No puedes quitarte a ti mismo'; end if;
  delete from public.miembros where user_id = p_user;
end $$;

-- Cambios en vivo entre teléfonos y computadoras
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;

-- Fotos de comprobantes y documentos (nombres aleatorios)
insert into storage.buckets (id, name, public) values ('fotos', 'fotos', true) on conflict (id) do nothing;
drop policy if exists fotos_subir on storage.objects;
create policy fotos_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and public.mi_rol() in ('admin','editor'));

-- Permisos de la API (el acceso real lo controlan las políticas de arriba)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.docs to authenticated;
grant select on public.miembros to authenticated;
grant execute on function public.mi_rol(), public.agregar_miembro(text,text), public.cambiar_rol(uuid,text), public.quitar_miembro(uuid) to authenticated;
