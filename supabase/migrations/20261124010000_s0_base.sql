-- Plataforma Consultores UCAB · F0 (sprint 0)
-- Núcleo multi-cliente, entrevistas y minutas, documentos, auditoría, IA base y permisos (RLS).
-- Toda tabla nace con RLS activa: nada se abre por omisión.

create extension if not exists pgcrypto;
create extension if not exists citext;

create schema if not exists core;
create schema if not exists evidencia;
create schema if not exists ia;
create schema if not exists auditoria;

-- ───────────────────────── core ─────────────────────────

create table core.firma (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  creado_en timestamptz not null default now()
);

create table core.perfil (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text not null,
  correo citext not null unique,
  tipo text not null check (tipo in ('equipo','cliente')),
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

create table core.miembro_firma (
  firma_id uuid not null references core.firma(id),
  perfil_id uuid not null references core.perfil(id),
  rol text not null check (rol in ('socio_admin','pm','consultor','coordinacion')),
  primary key (firma_id, perfil_id)
);

create table core.cliente (
  id uuid primary key default gen_random_uuid(),
  firma_id uuid not null references core.firma(id),
  nombre text not null,
  sector text,
  creado_en timestamptz not null default now()
);

create table core.proyecto (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references core.cliente(id),
  codigo text not null unique check (codigo ~ '^[A-Z0-9]{2,8}$'),
  nombre text not null,
  tipo text[] not null default '{}',             -- T1..T5
  objetivo text,
  alcance text[] not null default '{}',
  fuera_alcance text[] not null default '{}',
  reglas_discurso text[] not null default '{}',
  vocabulario_vetado text[] not null default '{}',
  config jsonb not null default '{}'::jsonb,      -- banderas: ia_habilitada, atribucion_citas, etc.
  inicio date,
  fin date,
  estado text not null default 'activo' check (estado in ('activo','pausado','cerrado','archivado')),
  creado_en timestamptz not null default now()
);

create table core.miembro_proyecto (
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  perfil_id uuid not null references core.perfil(id),
  rol text not null check (rol in ('pm','consultor','coordinacion')),
  primary key (proyecto_id, perfil_id)
);

create table core.contador (
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  serie text not null,
  ultimo int not null default 0,
  primary key (proyecto_id, serie)
);

-- Siguiente número de una serie, sin huecos ni duplicados bajo concurrencia.
create or replace function core.siguiente_numero(p_proyecto uuid, p_serie text)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into core.contador(proyecto_id, serie, ultimo) values (p_proyecto, p_serie, 1)
  on conflict (proyecto_id, serie) do update set ultimo = core.contador.ultimo + 1
  returning ultimo into n;
  return n;
end $$;

-- ─────────────── helpers de permisos (RLS) ───────────────

create or replace function core.rol_en_firma() returns text
language sql stable security definer set search_path = '' as $$
  select mf.rol from core.miembro_firma mf
  join core.perfil p on p.id = mf.perfil_id and p.activo
  where mf.perfil_id = auth.uid() limit 1
$$;

create or replace function core.es_socio() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(core.rol_en_firma() = 'socio_admin', false)
$$;

create or replace function core.es_equipo() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from core.perfil p where p.id = auth.uid() and p.tipo = 'equipo' and p.activo)
$$;

create or replace function core.rol_en_proyecto(p_proyecto uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when core.es_socio() then 'socio_admin'
    else (select mp.rol from core.miembro_proyecto mp
          join core.perfil p on p.id = mp.perfil_id and p.activo and p.tipo = 'equipo'
          where mp.proyecto_id = p_proyecto and mp.perfil_id = auth.uid())
  end
$$;

create or replace function core.es_miembro(p_proyecto uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select core.rol_en_proyecto(p_proyecto) is not null
$$;

-- Lee evidencia sensible (transcripciones, minutas): todos menos coordinación.
create or replace function core.lee_evidencia(p_proyecto uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(core.rol_en_proyecto(p_proyecto) in ('socio_admin','pm','consultor'), false)
$$;

create or replace function core.es_pm(p_proyecto uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(core.rol_en_proyecto(p_proyecto) in ('socio_admin','pm'), false)
$$;

-- ───────────────────────── auditoría ─────────────────────────

create table auditoria.evento (
  id bigint generated always as identity primary key,
  en timestamptz not null default now(),
  actor uuid default auth.uid(),
  proyecto_id uuid,
  accion text not null,
  objeto text,
  objeto_id text,
  detalle jsonb not null default '{}'::jsonb
);

create or replace function auditoria.registrar(p_proyecto uuid, p_accion text, p_objeto text, p_objeto_id text, p_detalle jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into auditoria.evento(proyecto_id, accion, objeto, objeto_id, detalle)
  values (p_proyecto, p_accion, p_objeto, p_objeto_id, coalesce(p_detalle, '{}'::jsonb))
$$;

create or replace function auditoria.inmutable() returns trigger language plpgsql as $$
begin raise exception 'auditoria.evento es de solo inserción'; end $$;
create trigger evento_inmutable before update or delete on auditoria.evento
  for each row execute function auditoria.inmutable();

-- ───────────────────────── evidencia: entrevistas ─────────────────────────

create table evidencia.entrevista (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  serie text not null check (serie in ('E','S','I')),   -- E entrevista · S sesión con cliente · I interna
  numero int not null,
  codigo text not null unique,
  area text,                                            -- área o VP (nunca el nombre de la persona)
  nivel text,                                           -- vp_ejecutiva, vp, gerencia...
  consultores uuid[] not null default '{}',
  fecha timestamptz,
  duracion_min int,
  estado text not null default 'por_agendar' check (estado in
    ('por_agendar','agendada','realizada','cargada','rechazada','por_mapear','en_proceso_ia','error_ia','minuta_borrador','revisada','cerrada','cancelada')),
  consentimiento boolean not null default false,
  notas text,
  motivo_cancelacion text,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (proyecto_id, serie, numero)
);

-- Código automático: CCC-E01, CCC-S01, CCC-I01.
create or replace function evidencia.asignar_codigo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pc text;
begin
  select codigo into pc from core.proyecto where id = new.proyecto_id;
  new.numero := core.siguiente_numero(new.proyecto_id, 'entrevista_' || new.serie);
  new.codigo := pc || '-' || new.serie || lpad(new.numero::text, 2, '0');
  return new;
end $$;
create trigger entrevista_codigo before insert on evidencia.entrevista
  for each row execute function evidencia.asignar_codigo();

create table evidencia.ingesta (
  id uuid primary key default gen_random_uuid(),
  entrevista_id uuid not null references evidencia.entrevista(id) on delete cascade,
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  parte int not null default 1,
  archivo_path text not null,                 -- bucket evidencia (crudo, se conserva: D13)
  sha256 text not null,
  formato text not null default 'fireflies_json',
  estado text not null default 'validando' check (estado in ('validando','rechazada','valida','mapeada')),
  validacion jsonb not null default '{}'::jsonb,   -- métricas y motivos de rechazo
  hablantes jsonb not null default '[]'::jsonb,    -- [{id, etiqueta, rol, palabras, segundos, muestra}] sin nombres
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  unique (entrevista_id, sha256)
);

create table evidencia.segmento (
  id bigint generated always as identity primary key,
  ingesta_id uuid not null references evidencia.ingesta(id) on delete cascade,
  entrevista_id uuid not null references evidencia.entrevista(id) on delete cascade,
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  idx int not null,
  inicio_s int not null,
  fin_s int not null,
  hablante text not null,                     -- S1, S2... (nunca nombre)
  texto text not null,                        -- ya anonimizado
  unique (ingesta_id, idx)
);
create index segmento_entrevista on evidencia.segmento(entrevista_id, idx);

create table evidencia.diccionario_nombre (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  termino text not null,
  reemplazo text not null,
  creado_en timestamptz not null default now(),
  unique (proyecto_id, termino)
);

create table evidencia.minuta (
  id uuid primary key default gen_random_uuid(),
  entrevista_id uuid not null references evidencia.entrevista(id) on delete cascade,
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  version int not null,
  origen text not null check (origen in ('ia','manual')),
  estado text not null default 'borrador' check (estado in ('pendiente','procesando','borrador','error','revisada','reemplazada')),
  contenido jsonb not null default '{}'::jsonb,
  verificacion jsonb not null default '{}'::jsonb,
  modelo text,
  prompt_version text,
  error text,
  revisada_por uuid,
  revisada_en timestamptz,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (entrevista_id, version)
);

-- ───────────────────────── evidencia: documentos ─────────────────────────

create table evidencia.requerimiento (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  bloque text not null check (bloque in ('A','B','C','D','E','F')),
  orden int not null default 0,
  descripcion text not null,
  estado text not null default 'solicitado' check (estado in ('solicitado','recibido','parcial','no_existe','fisico')),
  fecha_solicitud date default current_date,
  notas text,
  actualizado_en timestamptz not null default now()
);

create table evidencia.documento (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  categoria text not null check (categoria in ('cliente','proyecto')),  -- del cliente (A–F) o interno del proyecto (propuestas, calendarios)
  tipo text,                                   -- propuesta, calendario, metodologia, instrumento, otro
  requerimiento_id uuid references evidencia.requerimiento(id) on delete set null,
  titulo text not null,
  archivo_path text not null,
  nombre_archivo text not null,
  mime text,
  tamano bigint,
  sha256 text not null,
  version int not null default 1,
  notas text,
  subido_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  unique (proyecto_id, sha256)
);

-- ───────────────────────── ia ─────────────────────────

create table ia.plantilla_prompt (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid references core.proyecto(id) on delete cascade,   -- null = plantilla de la firma
  clave text not null,                                              -- 'minuta'
  version text not null,
  texto text not null,
  activa boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (proyecto_id, clave, version)
);

create table ia.ejecucion (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  tarea text not null,
  objeto_id uuid,
  modelo text,
  estado text not null default 'en_curso' check (estado in ('en_curso','ok','error','rechazo')),
  tokens_entrada int,
  tokens_salida int,
  error text,
  iniciado_en timestamptz not null default now(),
  terminado_en timestamptz
);

-- ───────────────────────── RLS ─────────────────────────

alter table core.firma enable row level security;
alter table core.perfil enable row level security;
alter table core.miembro_firma enable row level security;
alter table core.cliente enable row level security;
alter table core.proyecto enable row level security;
alter table core.miembro_proyecto enable row level security;
alter table core.contador enable row level security;
alter table auditoria.evento enable row level security;
alter table evidencia.entrevista enable row level security;
alter table evidencia.ingesta enable row level security;
alter table evidencia.segmento enable row level security;
alter table evidencia.diccionario_nombre enable row level security;
alter table evidencia.minuta enable row level security;
alter table evidencia.requerimiento enable row level security;
alter table evidencia.documento enable row level security;
alter table ia.plantilla_prompt enable row level security;
alter table ia.ejecucion enable row level security;

-- core
create policy firma_sel on core.firma for select using (core.es_equipo());
create policy perfil_sel on core.perfil for select using (id = auth.uid() or core.es_equipo());
create policy miembro_firma_sel on core.miembro_firma for select using (core.es_equipo());
create policy cliente_sel on core.cliente for select using (core.es_socio() or exists (
  select 1 from core.proyecto p where p.cliente_id = cliente.id and core.es_miembro(p.id)));
create policy cliente_ins on core.cliente for insert with check (core.es_socio());
create policy cliente_upd on core.cliente for update using (core.es_socio());
create policy proyecto_sel on core.proyecto for select using (core.es_miembro(id));
create policy proyecto_ins on core.proyecto for insert with check (core.es_socio());
create policy proyecto_upd on core.proyecto for update using (core.es_pm(id));
create policy mp_sel on core.miembro_proyecto for select using (core.es_miembro(proyecto_id));
create policy mp_ins on core.miembro_proyecto for insert with check (core.es_pm(proyecto_id));
create policy mp_del on core.miembro_proyecto for delete using (core.es_pm(proyecto_id));
-- contador: solo vía core.siguiente_numero (security definer)

-- auditoría: lectura para PM/socio del proyecto; escritura solo vía auditoria.registrar
create policy evento_sel on auditoria.evento for select using (
  core.es_socio() or (proyecto_id is not null and core.es_pm(proyecto_id)));

-- entrevistas: el plan lo ven todos los miembros (incluida coordinación)
create policy ent_sel on evidencia.entrevista for select using (core.es_miembro(proyecto_id));
create policy ent_ins on evidencia.entrevista for insert with check (core.es_pm(proyecto_id) or core.rol_en_proyecto(proyecto_id) = 'coordinacion');
create policy ent_upd on evidencia.entrevista for update using (core.es_miembro(proyecto_id));

-- evidencia sensible: no la ve coordinación
create policy ing_all on evidencia.ingesta for all using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy seg_sel on evidencia.segmento for select using (core.lee_evidencia(proyecto_id));
create policy dic_all on evidencia.diccionario_nombre for all using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy min_sel on evidencia.minuta for select using (core.lee_evidencia(proyecto_id));
create policy min_ins on evidencia.minuta for insert with check (core.lee_evidencia(proyecto_id));
create policy min_upd on evidencia.minuta for update using (core.lee_evidencia(proyecto_id));

-- documentos: todo el equipo del proyecto
create policy req_all on evidencia.requerimiento for all using (core.es_miembro(proyecto_id)) with check (core.es_miembro(proyecto_id));
create policy doc_sel on evidencia.documento for select using (core.es_miembro(proyecto_id));
create policy doc_ins on evidencia.documento for insert with check (core.es_miembro(proyecto_id));
create policy doc_upd on evidencia.documento for update using (core.es_miembro(proyecto_id));

-- ia
create policy pp_sel on ia.plantilla_prompt for select using (core.es_equipo());
create policy ej_sel on ia.ejecucion for select using (core.es_pm(proyecto_id));

-- Sin borrado físico desde la app: no hay políticas DELETE salvo miembro_proyecto.

-- ───────────────────────── grants (PostgREST) ─────────────────────────
grant usage on schema core, evidencia, ia, auditoria to authenticated, service_role;
grant select, insert, update on all tables in schema core, evidencia, ia to authenticated;
grant select on auditoria.evento to authenticated;
grant delete on core.miembro_proyecto to authenticated;
grant all on all tables in schema core, evidencia, ia, auditoria to service_role;
grant usage, select on all sequences in schema core, evidencia, ia, auditoria to authenticated, service_role;
grant execute on all functions in schema core, auditoria to authenticated, service_role;
revoke all on schema core, evidencia, ia, auditoria from anon;

-- updated_at
create or replace function core.tocar() returns trigger language plpgsql as $$
begin new.actualizado_en := now(); return new; end $$;
create trigger ent_tocar before update on evidencia.entrevista for each row execute function core.tocar();
create trigger min_tocar before update on evidencia.minuta for each row execute function core.tocar();
create trigger req_tocar before update on evidencia.requerimiento for each row execute function core.tocar();

-- ───────────────────────── storage ─────────────────────────
insert into storage.buckets (id, name, public, file_size_limit)
values ('evidencia','evidencia', false, 104857600), ('documentos','documentos', false, 104857600)
on conflict (id) do nothing;

-- Rutas: {proyecto_id}/... — el primer segmento decide el permiso.
create policy evidencia_rw on storage.objects for all to authenticated
  using (bucket_id = 'evidencia' and core.lee_evidencia(((storage.foldername(name))[1])::uuid))
  with check (bucket_id = 'evidencia' and core.lee_evidencia(((storage.foldername(name))[1])::uuid));
create policy documentos_rw on storage.objects for all to authenticated
  using (bucket_id = 'documentos' and core.es_miembro(((storage.foldername(name))[1])::uuid))
  with check (bucket_id = 'documentos' and core.es_miembro(((storage.foldername(name))[1])::uuid));
