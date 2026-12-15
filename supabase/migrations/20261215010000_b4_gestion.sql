-- Bloque 4 · Gestión: indicadores, cartera de proyectos, demanda, normativa del cliente, estudios de carga, referentes y condicionantes.
-- Todos son «registros» de una fuente (un Excel, un PDF pasado a lista…). Una sola forma de importar y guardar:
-- · gestion.fuente: una lectura de una entidad (con su mapeo de columnas o el texto pegado, totales de control y parámetros).
-- · gestion.registro: una fila. Columnas comunes tipadas (nombre, código, estado, fechas, valor, cantidad, unidad, proceso)
--   y lo propio de cada entidad en `datos`. Qué campo es qué lo define la plataforma (src/lib/registros-campos.ts), no el cliente.
-- Una fila puede valer por varias (cantidad): las tablas resumidas («27 proyectos de la VP de Productos») caben igual.

create schema if not exists gestion;
grant usage on schema gestion to authenticated, service_role;

alter table org.plantilla_importacion drop constraint if exists plantilla_importacion_tipo_check;
alter table org.plantilla_importacion add constraint plantilla_importacion_tipo_check
  check (tipo in ('descripcion_cargo','tabla_dotacion','tabla_procesos','tabla_registros'));

create table gestion.fuente (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  entidad text not null check (entidad in ('indicador','cartera','demanda','norma','carga','referente','condicionante')),
  nombre text not null check (length(btrim(nombre)) between 2 and 200),
  documento_id uuid references evidencia.documento(id) on delete set null,
  origen text not null check (origen in ('tabla','lista')),
  config jsonb not null default '{}'::jsonb,            -- mapeo de columnas (tabla) o texto pegado (lista)
  parametros jsonb not null default '{}'::jsonb,        -- p. ej. horas efectivas por persona al mes de un estudio de carga
  totales_control jsonb not null default '{}'::jsonb,   -- lo que el archivo declara como total, para cuadrar
  filas int not null default 0,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (proyecto_id, entidad, nombre)
);
create trigger gfuente_tocar before update on gestion.fuente for each row execute function core.tocar();

create table gestion.registro (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  fuente_id uuid not null references gestion.fuente(id) on delete cascade,
  entidad text not null,
  fila int,
  codigo text,
  nombre text not null check (length(btrim(nombre)) between 1 and 600),
  tipo text,
  estado text,
  nivel text,
  fecha date,
  fecha_fin date,
  anio int check (anio between 1900 and 2200),
  cantidad numeric not null default 1,
  valor numeric,
  valor_texto text,
  unidad_texto text,
  unidad_id uuid references org.unidad(id) on delete set null,
  unidad_fijada boolean not null default false,
  unidades jsonb not null default '[]'::jsonb,          -- [{rol, texto, unidad_id}] cuando la fila nombra varias unidades
  proceso_texto text,
  proceso_id uuid references procesos.proceso(id) on delete set null,
  datos jsonb not null default '{}'::jsonb,             -- campos propios de la entidad (perspectiva, fórmula, meta, fuente…)
  calculo jsonb,                                        -- indicador: con qué dato de la plataforma se compara
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index on gestion.registro (proyecto_id, entidad);
create index on gestion.registro (fuente_id);
create index on gestion.registro (unidad_id);
create index on gestion.registro (proceso_id);
create trigger registro_tocar before update on gestion.registro for each row execute function core.tocar();

alter table gestion.fuente enable row level security;
alter table gestion.registro enable row level security;
create policy gfu_sel on gestion.fuente for select using (core.es_miembro(proyecto_id));
create policy gfu_ins on gestion.fuente for insert with check (core.lee_evidencia(proyecto_id));
create policy gfu_upd on gestion.fuente for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy gfu_del on gestion.fuente for delete using (core.es_pm(proyecto_id));
create policy gre_sel on gestion.registro for select using (core.es_miembro(proyecto_id));
create policy gre_ins on gestion.registro for insert with check (core.lee_evidencia(proyecto_id));
create policy gre_upd on gestion.registro for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy gre_del on gestion.registro for delete using (core.lee_evidencia(proyecto_id));
grant select, insert, update, delete on gestion.fuente, gestion.registro to authenticated;
grant all on gestion.fuente, gestion.registro to service_role;
