-- Bloque 2 · Cargos: importador genérico de descripciones de cargo
-- · org.plantilla_importacion: qué etiquetas del documento abren cada campo (cada proyecto define las suyas).
-- · org.cargo: la descripción de cargo leída, ligada a su unidad del catálogo y a su cargo superior.
-- Las plazas (autorizadas, ocupadas, vacantes) llegan con el conteo de personal, en otro bloque.

create table org.plantilla_importacion (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  nombre text not null check (length(btrim(nombre)) between 2 and 120),
  tipo text not null default 'descripcion_cargo' check (tipo in ('descripcion_cargo')),
  config jsonb not null,                       -- { campos: [{ campo, etiquetas[] }], ignorar: [] }
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (proyecto_id, nombre)
);
create trigger plantilla_tocar before update on org.plantilla_importacion for each row execute function core.tocar();

create table org.cargo (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  titulo text not null check (length(btrim(titulo)) between 2 and 300),
  titulo_norm text generated always as (org.normalizar(titulo)) stored,
  unidad_id uuid references org.unidad(id) on delete set null,
  ubicacion_texto text,                        -- como lo escribe el documento (VPE / VP / Gerencia)
  coordinacion_texto text,
  reporta_a_texto text,
  reporta_a_id uuid references org.cargo(id) on delete set null,
  supervisa_texto text,
  nivel text,                                  -- clave del catálogo nivel_cargo
  familia text,                                -- clave del catálogo familia_cargo
  proposito text,
  funciones text[] not null default '{}',
  comunes text[] not null default '{}',        -- responsabilidades o funciones comunes (bloques fijos)
  resultados text[] not null default '{}',
  naturaleza text,
  perfil jsonb not null default '{}'::jsonb,   -- educación, experiencia, conocimientos, idiomas, competencias
  otros jsonb not null default '{}'::jsonb,    -- secciones del documento sin campo asignado
  texto text,                                  -- texto completo, para citar
  documento_id uuid references evidencia.documento(id) on delete set null,
  archivo text not null,                       -- nombre del archivo (dentro del zip, si venía en uno)
  huella text not null,                        -- huella del contenido normalizado (detecta copias exactas)
  estado text not null default 'importado' check (estado in ('importado','revisado','descartado')),
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (reporta_a_id is null or reporta_a_id <> id)
);
create unique index cargo_origen on org.cargo (proyecto_id, documento_id, archivo);
create index on org.cargo (proyecto_id, unidad_id);
create index on org.cargo (proyecto_id, titulo_norm);
create trigger cargo_tocar before update on org.cargo for each row execute function core.tocar();

alter table org.plantilla_importacion enable row level security;
alter table org.cargo enable row level security;
create policy pli_sel on org.plantilla_importacion for select using (core.es_miembro(proyecto_id));
create policy pli_ins on org.plantilla_importacion for insert with check (core.lee_evidencia(proyecto_id));
create policy pli_upd on org.plantilla_importacion for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy pli_del on org.plantilla_importacion for delete using (core.es_pm(proyecto_id));
create policy car_sel on org.cargo for select using (core.es_miembro(proyecto_id));
create policy car_ins on org.cargo for insert with check (core.lee_evidencia(proyecto_id));
create policy car_upd on org.cargo for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy car_del on org.cargo for delete using (core.es_pm(proyecto_id));
grant select, insert, update, delete on org.plantilla_importacion, org.cargo to authenticated;
grant all on org.plantilla_importacion, org.cargo to service_role;

-- Lo que la persona corrige a mano no lo pisa un nuevo cruce con el catálogo.
alter table org.cargo add column unidad_fijada boolean not null default false;
alter table org.cargo add column reporta_fijado boolean not null default false;
-- Sugerencia para la bandeja de nombres sin reconocer (la unidad más parecida, para aceptarla con un clic).
alter table org.alias_pendiente add column sugerida_id uuid references org.unidad(id) on delete set null;

-- Aplica de una vez el cruce de cargos con el catálogo (unidad y cargo superior). Respeta lo fijado a mano. Con RLS (invoker).
create or replace function org.aplicar_cruce(p_proyecto uuid, p_cambios jsonb) returns int
language sql set search_path = '' as $$
  with c as (
    select (x->>'id')::uuid as id, nullif(x->>'unidad_id', '')::uuid as unidad_id, nullif(x->>'reporta_a_id', '')::uuid as reporta_a_id
      from jsonb_array_elements(p_cambios) x
  ), u as (
    update org.cargo g
       set unidad_id = case when g.unidad_fijada then g.unidad_id else c.unidad_id end,
           reporta_a_id = case when g.reporta_fijado then g.reporta_a_id else c.reporta_a_id end
      from c
     where g.id = c.id and g.proyecto_id = p_proyecto
       and (g.unidad_id is distinct from c.unidad_id or g.reporta_a_id is distinct from c.reporta_a_id)
    returning 1
  )
  select count(*)::int from u;
$$;
revoke execute on function org.aplicar_cruce(uuid, jsonb) from public, anon;
grant execute on function org.aplicar_cruce(uuid, jsonb) to authenticated, service_role;

create or replace function core.copiar_plantillas(p_origen uuid, p_destino uuid, p_que text[]) returns jsonb
language plpgsql set search_path = '' as $$
declare r jsonb := '{}'::jsonb; g record; s record; nuevo_g uuid; nuevo_s uuid; n int; k text;
begin
  if not core.es_pm(p_destino) then raise exception 'Solo la PM o el socio cargan plantillas en el proyecto'; end if;
  if not core.es_miembro(p_origen) then raise exception 'No tienes acceso al proyecto de origen'; end if;

  if 'checklist' = any(p_que) then
    insert into evidencia.requerimiento (proyecto_id, bloque, orden, descripcion)
    select p_destino, q.bloque, q.orden, q.descripcion from evidencia.requerimiento q
     where q.proyecto_id = p_origen
       and not exists (select 1 from evidencia.requerimiento x where x.proyecto_id = p_destino and x.descripcion = q.descripcion);
    get diagnostics n = row_count;
    update core.proyecto d set config = d.config || jsonb_build_object('bloques', o.config->'bloques')
      from core.proyecto o where d.id = p_destino and o.id = p_origen and o.config ? 'bloques' and not d.config ? 'bloques';
    r := r || jsonb_build_object('checklist', n);
  end if;

  if 'preguntas_guia' = any(p_que) then
    insert into entregables.pregunta_guia (proyecto_id, numero, codigo, texto, origen, orden)
    select p_destino, 0, '', q.texto, q.origen, 0 from entregables.pregunta_guia q
     where q.proyecto_id = p_origen and q.estado = 'activa' order by q.orden;
    get diagnostics n = row_count;
    r := r || jsonb_build_object('preguntas_guia', n);
  end if;

  if 'guiones' = any(p_que) then
    n := 0;
    for g in select * from evidencia.guion where proyecto_id = p_origen and estado <> 'retirado' loop
      if exists (select 1 from evidencia.guion x where x.proyecto_id = p_destino and x.codigo = g.codigo) then continue; end if;
      insert into evidencia.guion (proyecto_id, codigo, nombre, nivel, version, estado, objetivo)
      values (p_destino, g.codigo, g.nombre, g.nivel, 1, 'borrador', g.objetivo) returning id into nuevo_g;
      for s in select * from evidencia.guion_seccion where guion_id = g.id order by orden loop
        insert into evidencia.guion_seccion (proyecto_id, guion_id, orden, titulo, dimension)
        values (p_destino, nuevo_g, s.orden, s.titulo, s.dimension) returning id into nuevo_s;
        insert into evidencia.pregunta (proyecto_id, seccion_id, orden, texto, critica, dimension)
        select p_destino, nuevo_s, q.orden, q.texto, q.critica, q.dimension from evidencia.pregunta q where q.seccion_id = s.id;
      end loop;
      n := n + 1;
    end loop;
    r := r || jsonb_build_object('guiones', n);
  end if;

  if 'reglas' = any(p_que) then
    update core.proyecto d set
      reglas_discurso = case when cardinality(d.reglas_discurso) = 0 then o.reglas_discurso else d.reglas_discurso end,
      vocabulario_vetado = case when cardinality(d.vocabulario_vetado) = 0 then o.vocabulario_vetado else d.vocabulario_vetado end
      from core.proyecto o where d.id = p_destino and o.id = p_origen;
    r := r || jsonb_build_object('reglas', true);
  end if;

  if 'catalogos' = any(p_que) then
    insert into core.catalogo_proyecto (proyecto_id, tipo, clave, nombre, descripcion, orden, activo, meta)
    select p_destino, c.tipo, c.clave, c.nombre, c.descripcion, c.orden, c.activo, c.meta
      from core.catalogo_proyecto c where c.proyecto_id = p_origen
    on conflict (proyecto_id, tipo, clave) do nothing;
    get diagnostics n = row_count;
    r := r || jsonb_build_object('catalogos', n);
    -- Las plantillas de lectura de documentos (etiquetas de las descripciones de cargo) viajan con los catálogos.
    insert into org.plantilla_importacion (proyecto_id, nombre, tipo, config)
    select p_destino, t.nombre, t.tipo, t.config from org.plantilla_importacion t where t.proyecto_id = p_origen
    on conflict (proyecto_id, nombre) do nothing;
    get diagnostics n = row_count;
    r := r || jsonb_build_object('plantillas_lectura', n);
  end if;

  -- Configuración metodológica: solo las claves que el destino aún no tiene (nunca pisa lo que ya ajustó).
  if 'configuracion' = any(p_que) then
    n := 0;
    foreach k in array array['dimensiones','atribucion_citas','ocultar_nombres','reglas_cruce','ia_habilitada'] loop
      update core.proyecto d set config = d.config || jsonb_build_object(k, o.config->k)
        from core.proyecto o where d.id = p_destino and o.id = p_origen and o.config ? k and not d.config ? k;
      if found then n := n + 1; end if;
    end loop;
    r := r || jsonb_build_object('configuracion', n);
  end if;

  perform auditoria.registrar(p_destino, 'copiar_plantillas', 'proyecto', p_destino::text, jsonb_build_object('origen', p_origen, 'resultado', r));
  return r;
end $$;
revoke execute on function core.copiar_plantillas(uuid, uuid, text[]) from public, anon;
grant execute on function core.copiar_plantillas(uuid, uuid, text[]) to authenticated, service_role;
