-- Bloque 3 · Procesos (mapa e inventario, matriz dueño/ejecutor) y Gobierno (comités y niveles de aprobación)
-- · procesos.fuente: cada lectura de procesos (un inventario en Excel, un mapa en PDF pasado a lista…). Una sola «manda».
-- · procesos.proceso: el árbol de cada fuente (0 macroproceso, 1 proceso, 2 subproceso). Las fuentes se comparan, nunca se mezclan.
-- · procesos.asignacion: quién ejecuta cada proceso de la fuente que manda. Propuesta (por cruce o IA) y decisión del equipo.
-- · org.comite / org.comite_miembro: comités con su composición según cada fuente (presentación, manual, acta…).
-- · org.nivel_aprobacion: qué cargo, unidad o comité aprueba qué operación y hasta qué monto.

create schema if not exists procesos;
grant usage on schema procesos to authenticated, service_role;

alter table org.plantilla_importacion drop constraint if exists plantilla_importacion_tipo_check;
alter table org.plantilla_importacion add constraint plantilla_importacion_tipo_check check (tipo in ('descripcion_cargo','tabla_dotacion','tabla_procesos'));

create table procesos.fuente (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 2 and 200),
  documento_id uuid references evidencia.documento(id) on delete set null,
  origen text not null check (origen in ('tabla','lista')),
  manda boolean not null default false,          -- la fuente sobre la que se arma la matriz y contra la que se comparan las demás
  config jsonb not null default '{}'::jsonb,     -- mapeo de columnas (tabla) o texto pegado (lista)
  filas int not null default 0,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (proyecto_id, nombre)
);
create unique index fuente_una_manda on procesos.fuente (proyecto_id) where manda;
create trigger fuente_tocar before update on procesos.fuente for each row execute function core.tocar();

create table procesos.proceso (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  fuente_id uuid not null references procesos.fuente(id) on delete cascade,
  padre_id uuid references procesos.proceso(id) on delete cascade,
  nivel smallint not null check (nivel between 0 and 2),
  codigo text not null check (codigo ~ '^[0-9]{1,3}(\.[0-9]{1,3}){0,2}$'),
  nombre text not null check (length(btrim(nombre)) between 2 and 400),
  llave text not null,                           -- llave de comparación (la misma que usan las unidades)
  tipo text,                                     -- como lo dice la fuente (Apoyo, Medular, Estratégico…)
  dueno_texto text,
  dueno_unidad_id uuid references org.unidad(id) on delete set null,
  dueno_fijado boolean not null default false,   -- corregido a mano: el cruce no lo pisa
  ejecutor_texto text,
  descripcion text,
  fila int,
  orden int not null default 0,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check ((nivel = 0) = (padre_id is null)),
  unique nulls not distinct (fuente_id, padre_id, llave)
);
create index on procesos.proceso (proyecto_id, fuente_id, nivel);
create index on procesos.proceso (padre_id);
create index on procesos.proceso (dueno_unidad_id);
create trigger proceso_tocar before update on procesos.proceso for each row execute function core.tocar();

create table procesos.asignacion (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  proceso_id uuid not null references procesos.proceso(id) on delete cascade,
  unidad_id uuid not null references org.unidad(id) on delete cascade,
  rol text not null default 'ejecuta' check (rol in ('ejecuta','participa')),
  origen text not null check (origen in ('fuente','cruce','ia','manual')),
  estado text not null default 'propuesta' check (estado in ('propuesta','confirmada','descartada')),
  puntaje numeric check (puntaje between 0 and 1),
  evidencia jsonb not null default '[]'::jsonb,  -- [{cargo_id, titulo, texto}]: las funciones que la sostienen
  motivo text check (length(motivo) <= 1000),
  decidido_por uuid,
  decidido_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (proceso_id, unidad_id, rol)
);
create index on procesos.asignacion (proyecto_id, estado);
create index on procesos.asignacion (unidad_id);
create trigger asignacion_tocar before update on procesos.asignacion for each row execute function core.tocar();

alter table procesos.fuente enable row level security;
alter table procesos.proceso enable row level security;
alter table procesos.asignacion enable row level security;
create policy fue_sel on procesos.fuente for select using (core.es_miembro(proyecto_id));
create policy fue_ins on procesos.fuente for insert with check (core.lee_evidencia(proyecto_id));
create policy fue_upd on procesos.fuente for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy fue_del on procesos.fuente for delete using (core.es_pm(proyecto_id));
create policy pro_sel on procesos.proceso for select using (core.es_miembro(proyecto_id));
create policy pro_ins on procesos.proceso for insert with check (core.lee_evidencia(proyecto_id));
create policy pro_upd on procesos.proceso for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy pro_del on procesos.proceso for delete using (core.lee_evidencia(proyecto_id));
create policy asi_sel on procesos.asignacion for select using (core.es_miembro(proyecto_id));
create policy asi_ins on procesos.asignacion for insert with check (core.lee_evidencia(proyecto_id));
create policy asi_upd on procesos.asignacion for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy asi_del on procesos.asignacion for delete using (core.lee_evidencia(proyecto_id));
grant select, insert, update, delete on procesos.fuente, procesos.proceso, procesos.asignacion to authenticated;
grant all on procesos.fuente, procesos.proceso, procesos.asignacion to service_role;

-- Aplica de una vez el cruce de dueños con el catálogo de unidades. Respeta lo fijado a mano. Con RLS (invoker).
create or replace function procesos.aplicar_duenos(p_proyecto uuid, p_cambios jsonb) returns int
language sql set search_path = '' as $$
  with c as (select (x->>'id')::uuid as id, nullif(x->>'unidad_id', '')::uuid as unidad_id from jsonb_array_elements(p_cambios) x),
  u as (
    update procesos.proceso p set dueno_unidad_id = c.unidad_id
      from c where p.id = c.id and p.proyecto_id = p_proyecto and not p.dueno_fijado and p.dueno_unidad_id is distinct from c.unidad_id
    returning 1
  )
  select count(*)::int from u;
$$;
revoke execute on function procesos.aplicar_duenos(uuid, jsonb) from public, anon;
grant execute on function procesos.aplicar_duenos(uuid, jsonb) to authenticated, service_role;

-- ── Gobierno ──────────────────────────────────────────────────────────────────────────────
create table org.comite (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 2 and 200),
  nombre_norm text generated always as (org.normalizar(nombre)) stored,
  clasificacion text check (length(clasificacion) <= 120),
  estado text not null default 'activo' check (estado in ('activo','nuevo','suprimido','propuesto')),
  anio smallint check (anio between 1900 and 2100),
  frecuencia text check (length(frecuencia) <= 120),
  documentacion text check (length(documentacion) <= 200),   -- «Documentado, no firmado», «Por actualizar»…
  objetivo text check (length(objetivo) <= 2000),
  nota text check (length(nota) <= 2000),
  documento_id uuid references evidencia.documento(id) on delete set null,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (proyecto_id, nombre_norm)
);
create trigger comite_tocar before update on org.comite for each row execute function core.tocar();

create table org.comite_miembro (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  comite_id uuid not null references org.comite(id) on delete cascade,
  fuente text not null default 'principal' check (length(btrim(fuente)) between 1 and 200),  -- de dónde sale esta composición
  rol text not null check (rol in ('preside','secretaria','miembro','suplente','invitado')),
  texto text not null check (length(btrim(texto)) between 1 and 300),
  unidad_id uuid references org.unidad(id) on delete set null,
  cargo_id uuid references org.cargo(id) on delete set null,
  orden int not null default 0,
  creado_en timestamptz not null default now()
);
create index on org.comite_miembro (comite_id, fuente);
create index on org.comite_miembro (proyecto_id, unidad_id);

create table org.nivel_aprobacion (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  fuente text not null check (length(btrim(fuente)) between 1 and 200),
  documento_id uuid references evidencia.documento(id) on delete set null,
  operacion text not null check (length(btrim(operacion)) between 2 and 300),
  aprobador_texto text not null check (length(btrim(aprobador_texto)) between 2 and 300),
  unidad_id uuid references org.unidad(id) on delete set null,
  comite_id uuid references org.comite(id) on delete set null,
  cargo_id uuid references org.cargo(id) on delete set null,
  nivel_cargo text,                              -- clave del catálogo nivel_cargo cuando aprueba un nivel de cargo
  tipo_unidad text,                              -- clave del catálogo tipo_unidad cuando aprueban los titulares de un tipo («Vicepresidentes»)
  monto_desde numeric check (monto_desde >= 0),
  monto_hasta numeric check (monto_hasta >= 0),
  moneda text check (length(moneda) <= 10),
  condicion text check (length(condicion) <= 300),   -- «informativo», «con visto bueno de…»
  orden int not null default 0,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  check (monto_hasta is null or monto_desde is null or monto_hasta >= monto_desde)
);
create index on org.nivel_aprobacion (proyecto_id, operacion);

alter table org.comite enable row level security;
alter table org.comite_miembro enable row level security;
alter table org.nivel_aprobacion enable row level security;
create policy com_sel on org.comite for select using (core.es_miembro(proyecto_id));
create policy com_ins on org.comite for insert with check (core.lee_evidencia(proyecto_id));
create policy com_upd on org.comite for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy com_del on org.comite for delete using (core.es_pm(proyecto_id));
create policy cmi_sel on org.comite_miembro for select using (core.es_miembro(proyecto_id));
create policy cmi_ins on org.comite_miembro for insert with check (core.lee_evidencia(proyecto_id));
create policy cmi_upd on org.comite_miembro for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy cmi_del on org.comite_miembro for delete using (core.lee_evidencia(proyecto_id));
create policy nap_sel on org.nivel_aprobacion for select using (core.es_miembro(proyecto_id));
create policy nap_ins on org.nivel_aprobacion for insert with check (core.lee_evidencia(proyecto_id));
create policy nap_upd on org.nivel_aprobacion for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy nap_del on org.nivel_aprobacion for delete using (core.lee_evidencia(proyecto_id));
grant select, insert, update, delete on org.comite, org.comite_miembro, org.nivel_aprobacion to authenticated;
grant all on org.comite, org.comite_miembro, org.nivel_aprobacion to service_role;
