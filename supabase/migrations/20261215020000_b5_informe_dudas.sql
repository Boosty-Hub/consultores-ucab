-- Bloque 5: constructor del informe (entregables con secciones, bloques y versiones congeladas)
-- y dudas o decisiones pendientes del equipo.

-- ───────────────────────── entregables ─────────────────────────
create table entregables.entregable (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  numero int not null default 0,
  codigo text not null default '',
  titulo text not null check (length(btrim(titulo)) between 3 and 200),
  hito_id uuid references core.hito(id) on delete set null,
  estado text not null default 'borrador' check (estado in ('borrador','revision_interna','validado','publicado')),
  responsable_id uuid references core.perfil(id) on delete set null,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create unique index entregable_codigo on entregables.entregable (proyecto_id, codigo);

create or replace function entregables.asignar_codigo_entregable() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cod text;
begin
  if tg_op = 'INSERT' then
    select p.codigo into cod from core.proyecto p where p.id = new.proyecto_id;
    new.numero := core.siguiente_numero(new.proyecto_id, 'entregable');
    new.codigo := cod || '-ENT-' || lpad(new.numero::text, 2, '0');
  else
    new.numero := old.numero; new.codigo := old.codigo; new.actualizado_en := now();
  end if;
  return new;
end $$;
create trigger entregable_codigo before insert or update on entregables.entregable for each row execute function entregables.asignar_codigo_entregable();

create table entregables.seccion (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  entregable_id uuid not null references entregables.entregable(id) on delete cascade,
  codigo text not null check (codigo ~ '^[0-9]+(\.[0-9]+)*$'),
  titulo text not null check (length(btrim(titulo)) between 2 and 200),
  proposito text check (length(proposito) <= 2000),
  pregunta_guia_id uuid references entregables.pregunta_guia(id) on delete set null,
  dimensiones text[] not null default '{}',             -- de qué dimensiones se nutre (sugiere hallazgos)
  orden int not null default 0,
  estado text not null default 'borrador' check (estado in ('borrador','revision','validado')),
  responsable_id uuid references core.perfil(id) on delete set null,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (entregable_id, codigo)
);
create index on entregables.seccion (entregable_id, orden);
create trigger seccion_tocar before update on entregables.seccion for each row execute function core.tocar();

create table entregables.bloque (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  seccion_id uuid not null references entregables.seccion(id) on delete cascade,
  orden int not null default 0,
  tipo text not null check (tipo in ('texto','hallazgo','dato','nota_interna')),
  contenido jsonb not null default '{}'::jsonb,          -- texto/nota: {md}; hallazgo: {hallazgo_id}; dato: {vista, parametros}
  hallazgo_ids uuid[] not null default '{}',             -- evidencia que respalda un párrafo
  generado_por_ia boolean not null default false,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index on entregables.bloque (seccion_id, orden);
create index on entregables.bloque using gin (hallazgo_ids);
create trigger bloque_tocar before update on entregables.bloque for each row execute function core.tocar();

-- Versión congelada: contenido resuelto (datos vivos incluidos, sin notas internas), con huella. Inmutable.
create table entregables.version (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  entregable_id uuid not null references entregables.entregable(id) on delete cascade,
  numero int not null default 0,
  etiqueta text not null default '',
  motivo text not null check (length(btrim(motivo)) between 3 and 300),
  contenido jsonb not null,
  hash text not null default '',
  congelado_por uuid default auth.uid(),
  congelado_en timestamptz not null default now(),
  unique (entregable_id, numero)
);

create or replace function entregables.preparar_version() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext(new.entregable_id::text));
  select coalesce(max(v.numero), 0) + 1 into new.numero from entregables.version v where v.entregable_id = new.entregable_id;
  if coalesce(new.etiqueta, '') = '' then new.etiqueta := 'v' || new.numero; end if;
  new.hash := encode(extensions.digest(convert_to(new.contenido::text, 'UTF8'), 'sha256'), 'hex');
  new.congelado_por := auth.uid();
  new.congelado_en := now();
  return new;
end $$;
create trigger version_preparar before insert on entregables.version for each row execute function entregables.preparar_version();

create or replace function entregables.version_inmutable() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from entregables.entregable e where e.id = old.entregable_id) then
    return old;  -- borrado en cascada del entregable completo
  end if;
  raise exception 'Una versión congelada no se modifica ni se borra.';
end $$;
create trigger version_inmutable before update or delete on entregables.version for each row execute function entregables.version_inmutable();

alter table entregables.entregable enable row level security;
alter table entregables.seccion enable row level security;
alter table entregables.bloque enable row level security;
alter table entregables.version enable row level security;
create policy ent_sel on entregables.entregable for select using (core.lee_evidencia(proyecto_id));
create policy ent_ins on entregables.entregable for insert with check (core.es_pm(proyecto_id));
create policy ent_upd on entregables.entregable for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy ent_del on entregables.entregable for delete using (core.es_pm(proyecto_id));
create policy sec_sel on entregables.seccion for select using (core.lee_evidencia(proyecto_id));
create policy sec_ins on entregables.seccion for insert with check (core.lee_evidencia(proyecto_id));
create policy sec_upd on entregables.seccion for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy sec_del on entregables.seccion for delete using (core.es_pm(proyecto_id));
create policy blo_sel on entregables.bloque for select using (core.lee_evidencia(proyecto_id));
create policy blo_ins on entregables.bloque for insert with check (core.lee_evidencia(proyecto_id));
create policy blo_upd on entregables.bloque for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy blo_del on entregables.bloque for delete using (core.lee_evidencia(proyecto_id));
create policy ver_sel on entregables.version for select using (core.lee_evidencia(proyecto_id));
create policy ver_ins on entregables.version for insert with check (core.es_pm(proyecto_id));
grant select, insert, update, delete on entregables.entregable, entregables.seccion, entregables.bloque to authenticated;
grant select, insert on entregables.version to authenticated;
grant all on entregables.entregable, entregables.seccion, entregables.bloque, entregables.version to service_role;

-- ───────────────────────── dudas y decisiones pendientes ─────────────────────────
create table org.decision_pendiente (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  numero int not null default 0,
  codigo text not null default '',
  pregunta text not null check (length(btrim(pregunta)) between 10 and 1000),
  contexto text check (length(contexto) <= 4000),
  modulo text check (length(modulo) <= 60),
  enlace text check (enlace ~ '^/[^ ]*$' and length(enlace) <= 300), -- ruta dentro del proyecto donde se ve el dato
  opciones jsonb not null default '[]'::jsonb,               -- [{texto}]
  decide text not null default 'equipo' check (decide in ('equipo','comite_cliente')),
  asignada_a uuid references core.perfil(id) on delete set null,
  estado text not null default 'abierta' check (estado in ('abierta','resuelta','descartada')),
  resolucion text check (length(resolucion) <= 4000),
  resuelta_por uuid,
  resuelta_en timestamptz,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (estado <> 'resuelta' or length(btrim(coalesce(resolucion, ''))) >= 2)
);
create unique index decision_codigo on org.decision_pendiente (proyecto_id, codigo);
create index on org.decision_pendiente (proyecto_id, estado);
create index on org.decision_pendiente (asignada_a, estado);

create or replace function org.asignar_codigo_decision() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cod text;
begin
  if tg_op = 'INSERT' then
    select p.codigo into cod from core.proyecto p where p.id = new.proyecto_id;
    new.numero := core.siguiente_numero(new.proyecto_id, 'decision_pendiente');
    new.codigo := cod || '-DP-' || lpad(new.numero::text, 2, '0');
  else
    new.numero := old.numero; new.codigo := old.codigo; new.actualizado_en := now();
    if new.estado <> old.estado then
      if new.estado = 'abierta' then new.resuelta_por := null; new.resuelta_en := null;
      else new.resuelta_por := auth.uid(); new.resuelta_en := now(); end if;
    end if;
  end if;
  return new;
end $$;
create trigger decision_codigo before insert or update on org.decision_pendiente for each row execute function org.asignar_codigo_decision();

alter table org.decision_pendiente enable row level security;
create policy dp_sel on org.decision_pendiente for select using (core.es_miembro(proyecto_id));
create policy dp_ins on org.decision_pendiente for insert with check (core.lee_evidencia(proyecto_id));
create policy dp_upd on org.decision_pendiente for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy dp_del on org.decision_pendiente for delete using (core.es_pm(proyecto_id));
grant select, insert, update, delete on org.decision_pendiente to authenticated;
grant all on org.decision_pendiente to service_role;
