-- Bloque 2 (cont.) · Dotación: importador genérico de tablas (Excel o CSV) con mapeo de columnas
-- · org.plantilla_importacion admite el tipo 'tabla_dotacion' (mapeos guardados con nombre, reutilizables).
-- · org.importacion_tabla: cada lectura de un documento (qué hojas, con qué mapeo, total de control del archivo).
-- · org.dato_dotacion: los datos en formato largo (unidad, cargo, período, medida, valor), sin nombres de personas ni montos.

alter table org.plantilla_importacion drop constraint if exists plantilla_importacion_tipo_check;
alter table org.plantilla_importacion add constraint plantilla_importacion_tipo_check check (tipo in ('descripcion_cargo', 'tabla_dotacion'));

create table org.importacion_tabla (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  documento_id uuid not null references evidencia.documento(id) on delete cascade,
  hojas text[] not null check (cardinality(hojas) between 1 and 200),
  plantilla_id uuid references org.plantilla_importacion(id) on delete set null,
  config jsonb not null,                       -- el mapeo usado (para volver a leer igual)
  filas int not null default 0,
  ignoradas int not null default 0,
  errores int not null default 0,
  totales_control jsonb not null default '{}', -- { medida: valor } según las filas «total» del archivo
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (proyecto_id, documento_id, hojas)
);
create trigger importacion_tabla_tocar before update on org.importacion_tabla for each row execute function core.tocar();

create table org.dato_dotacion (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  importacion_id uuid not null references org.importacion_tabla(id) on delete cascade,
  hoja text not null,
  fila int not null,
  periodo text,
  unidad_ruta text[] not null default '{}',    -- como la escribe la tabla, de lo general a lo específico
  unidad_id uuid references org.unidad(id) on delete set null,
  unidad_exacta boolean not null default false, -- true si se reconoció la parte más específica de la ruta
  cargo_texto text,
  cargo_id uuid references org.cargo(id) on delete set null,
  medida text not null check (medida ~ '^[a-z_]{2,40}$'),
  valor numeric not null
);
create index dato_dotacion_imp on org.dato_dotacion (importacion_id);
create index dato_dotacion_unidad on org.dato_dotacion (proyecto_id, unidad_id);
create index dato_dotacion_cargo on org.dato_dotacion (cargo_id) where cargo_id is not null;

alter table org.importacion_tabla enable row level security;
alter table org.dato_dotacion enable row level security;
create policy imt_sel on org.importacion_tabla for select using (core.es_miembro(proyecto_id));
create policy imt_ins on org.importacion_tabla for insert with check (core.lee_evidencia(proyecto_id));
create policy imt_upd on org.importacion_tabla for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy imt_del on org.importacion_tabla for delete using (core.es_pm(proyecto_id));
create policy dot_sel on org.dato_dotacion for select using (core.es_miembro(proyecto_id));
create policy dot_ins on org.dato_dotacion for insert with check (core.lee_evidencia(proyecto_id));
create policy dot_upd on org.dato_dotacion for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
-- Volver a leer un documento reemplaza sus datos: quien importa también borra los de esa importación.
create policy dot_del on org.dato_dotacion for delete using (core.lee_evidencia(proyecto_id));
grant select, insert, update, delete on org.importacion_tabla, org.dato_dotacion to authenticated;
grant all on org.importacion_tabla, org.dato_dotacion to service_role;

-- Cruce masivo con el catálogo: [{ id, unidad_id, unidad_exacta, cargo_id }]. Corre con los permisos de quien llama (RLS).
create or replace function org.aplicar_cruce_dotacion(p_proyecto uuid, p_cambios jsonb) returns int
language sql security invoker set search_path = '' as $$
  with c as (
    select (x->>'id')::uuid id, nullif(x->>'unidad_id', '')::uuid unidad_id, coalesce((x->>'unidad_exacta')::boolean, false) unidad_exacta, nullif(x->>'cargo_id', '')::uuid cargo_id
      from jsonb_array_elements(p_cambios) x
  ), u as (
    update org.dato_dotacion d set unidad_id = c.unidad_id, unidad_exacta = c.unidad_exacta, cargo_id = c.cargo_id
      from c where d.id = c.id and d.proyecto_id = p_proyecto
    returning 1
  )
  select count(*)::int from u;
$$;
grant execute on function org.aplicar_cruce_dotacion(uuid, jsonb) to authenticated, service_role;
