-- S1 · Usuarios
-- Equipo UCAB: entra con correo y contraseña (admin). Cliente: entra con enlace al correo (portal).
-- Las cuentas las crea el socio desde el módulo de usuarios (servidor con service role, tras verificar es_socio()).
-- Los roles del cliente viven aquí, nunca en user_metadata (el usuario podría ascenderse solo).

create schema if not exists portal;

-- Persona del cliente con acceso al portal.
create table core.usuario_cliente (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references core.perfil(id) on delete cascade,
  cliente_id uuid not null references core.cliente(id),
  cargo_texto text,                                   -- "VP de Arquitectura Empresarial"
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (perfil_id, cliente_id)
);

-- Roles por proyecto, acumulables (la enlace puede ser también comité).
create table core.rol_cliente_proyecto (
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  usuario_cliente_id uuid not null references core.usuario_cliente(id) on delete cascade,
  roles text[] not null check (cardinality(roles) > 0 and roles <@ array['enlace','comite','lector','colaborador']::text[]),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  primary key (proyecto_id, usuario_cliente_id)
);
create index on core.rol_cliente_proyecto (usuario_cliente_id) where activo;

-- Reglas: el usuario pertenece al cliente del proyecto; una sola enlace activa por proyecto.
create or replace function core.validar_rol_cliente() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from core.usuario_cliente u join core.proyecto p on p.cliente_id = u.cliente_id
                 where u.id = new.usuario_cliente_id and p.id = new.proyecto_id) then
    raise exception 'El usuario no pertenece al cliente de este proyecto';
  end if;
  if new.activo and 'enlace' = any(new.roles) and exists (
       select 1 from core.rol_cliente_proyecto r
       where r.proyecto_id = new.proyecto_id and r.activo and 'enlace' = any(r.roles)
         and r.usuario_cliente_id <> new.usuario_cliente_id) then
    raise exception 'El proyecto ya tiene una enlace activa';
  end if;
  return new;
end $$;
create trigger rol_cliente_valida before insert or update on core.rol_cliente_proyecto
  for each row execute function core.validar_rol_cliente();

-- Roles del usuario actual en un proyecto (vacío si no tiene).
create or replace function core.roles_cliente_en(p_proyecto uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select r.roles from core.rol_cliente_proyecto r
      join core.usuario_cliente u on u.id = r.usuario_cliente_id
      join core.perfil pf on pf.id = u.perfil_id
     where r.proyecto_id = p_proyecto and u.perfil_id = auth.uid()
       and r.activo and u.activo and pf.activo and pf.tipo = 'cliente'), '{}'::text[])
$$;

create or replace function core.es_cliente_de(p_proyecto uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select cardinality(core.roles_cliente_en(p_proyecto)) > 0
$$;

-- Lo único que el portal lee de core: nombre, cliente, estado y fechas de sus proyectos.
-- Nunca alcance interno, reglas de discurso ni vocabulario vetado.
create or replace function portal.mis_proyectos()
returns table(proyecto_id uuid, codigo text, nombre text, cliente text, estado text, inicio date, fin date, roles text[])
language sql stable security definer set search_path = '' as $$
  select p.id, p.codigo, p.nombre, c.nombre, p.estado, p.inicio, p.fin, r.roles
    from core.rol_cliente_proyecto r
    join core.usuario_cliente u on u.id = r.usuario_cliente_id and u.activo
    join core.perfil pf on pf.id = u.perfil_id and pf.activo and pf.tipo = 'cliente'
    join core.proyecto p on p.id = r.proyecto_id and p.estado in ('activo','pausado','cerrado')
    join core.cliente c on c.id = p.cliente_id
   where u.perfil_id = auth.uid() and r.activo
   order by p.nombre
$$;

-- RLS: lectura para el equipo y para el propio cliente; escritura solo desde el servidor (service role).
alter table core.usuario_cliente enable row level security;
alter table core.rol_cliente_proyecto enable row level security;
create policy uc_sel on core.usuario_cliente for select using (core.es_equipo() or perfil_id = auth.uid());
create policy rcp_sel on core.rol_cliente_proyecto for select using (
  core.es_miembro(proyecto_id)
  or exists (select 1 from core.usuario_cliente u where u.id = usuario_cliente_id and u.perfil_id = auth.uid()));

grant select on core.usuario_cliente, core.rol_cliente_proyecto to authenticated;
grant all on core.usuario_cliente, core.rol_cliente_proyecto to service_role;
grant usage on schema portal to authenticated, service_role;
grant execute on all functions in schema portal to authenticated, service_role;
grant execute on function core.roles_cliente_en(uuid), core.es_cliente_de(uuid) to authenticated, service_role;
revoke all on schema portal from anon;
revoke execute on all functions in schema portal from anon, public;
grant execute on all functions in schema portal to authenticated, service_role;
