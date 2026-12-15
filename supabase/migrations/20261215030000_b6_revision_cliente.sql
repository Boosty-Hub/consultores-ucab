-- B6 · Revisión del informe por el cliente.
-- El equipo publica en el portal una versión congelada; el comité del cliente valida cada sección o deja observaciones,
-- y el equipo las responde. El cliente nunca lee las tablas: todo pasa por funciones del esquema portal.

-- ───────────────────────── publicaciones ─────────────────────────
create table entregables.publicacion (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  version_id uuid not null unique references entregables.version(id) on delete cascade,
  con_citas boolean not null default false,          -- ¿el cliente ve las citas textuales de los hallazgos? (por defecto no)
  recibe_observaciones boolean not null default true,
  publicada_por uuid default auth.uid(),
  publicada_en timestamptz not null default now(),
  retirada_en timestamptz                             -- retirada: el cliente ya no la ve; lo observado se conserva
);
create index on entregables.publicacion (proyecto_id);

-- ───────────────────────── observaciones del cliente ─────────────────────────
create table entregables.observacion (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  publicacion_id uuid not null references entregables.publicacion(id) on delete cascade,
  seccion_codigo text not null check (seccion_codigo ~ '^[0-9]+(\.[0-9]+)*$'),
  seccion_titulo text not null,
  tipo text not null check (tipo in ('valida','observa')),
  texto text check (length(texto) <= 3000),
  autor_id uuid not null default auth.uid() references core.perfil(id),
  creado_en timestamptz not null default now(),
  estado text not null default 'abierta' check (estado in ('abierta','atendida','no_procede')),
  respuesta text check (length(respuesta) <= 3000),
  respondida_por uuid references core.perfil(id),
  respondida_en timestamptz,
  check (tipo = 'valida' or length(btrim(coalesce(texto, ''))) >= 3),
  check (estado = 'abierta' or tipo = 'valida' or length(btrim(coalesce(respuesta, ''))) >= 2)
);
create index on entregables.observacion (publicacion_id, seccion_codigo);
create index on entregables.observacion (proyecto_id, estado);

-- Al responder, se fija quién y cuándo. Una validación nace atendida (no espera respuesta).
create or replace function entregables.preparar_observacion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.tipo = 'valida' then new.estado := 'atendida'; end if;
  elsif new.estado is distinct from old.estado or new.respuesta is distinct from old.respuesta then
    new.respondida_por := auth.uid(); new.respondida_en := now();
    -- lo que escribió el cliente no se cambia
    new.texto := old.texto; new.tipo := old.tipo; new.autor_id := old.autor_id; new.seccion_codigo := old.seccion_codigo; new.creado_en := old.creado_en;
  end if;
  return new;
end $$;
create trigger observacion_preparar before insert or update on entregables.observacion for each row execute function entregables.preparar_observacion();

alter table entregables.publicacion enable row level security;
alter table entregables.observacion enable row level security;
create policy pub_sel on entregables.publicacion for select using (core.lee_evidencia(proyecto_id));
create policy pub_ins on entregables.publicacion for insert with check (core.es_pm(proyecto_id));
create policy pub_upd on entregables.publicacion for update using (core.es_pm(proyecto_id)) with check (core.es_pm(proyecto_id));
create policy obs_sel on entregables.observacion for select using (core.lee_evidencia(proyecto_id));
create policy obs_upd on entregables.observacion for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
grant select, insert, update on entregables.publicacion to authenticated;
grant select, update on entregables.observacion to authenticated;
grant all on entregables.publicacion, entregables.observacion to service_role;

-- ───────────────────────── funciones del portal ─────────────────────────

-- Quién del cliente ve el informe: comité, enlace y lectores. Solo el comité valida u observa.
create or replace function portal.ve_informe(p_proyecto uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select core.roles_cliente_en(p_proyecto) && array['comite','enlace','lector']::text[]
$$;

-- Versiones publicadas y vigentes, con el avance de la revisión.
create or replace function portal.mis_entregables(p_proyecto uuid)
returns table (publicacion_id uuid, codigo text, titulo text, etiqueta text, publicada_en timestamptz, recibe_observaciones boolean,
               secciones int, validadas int, observaciones int, atendidas int)
language sql stable security definer set search_path = '' as $$
  select pu.id, e.codigo, e.titulo, v.etiqueta, pu.publicada_en, pu.recibe_observaciones,
         jsonb_array_length(v.contenido->'secciones'),
         (select count(distinct o.seccion_codigo)::int from entregables.observacion o where o.publicacion_id = pu.id and o.tipo = 'valida'),
         (select count(*)::int from entregables.observacion o where o.publicacion_id = pu.id and o.tipo = 'observa'),
         (select count(*)::int from entregables.observacion o where o.publicacion_id = pu.id and o.tipo = 'observa' and o.estado <> 'abierta')
    from entregables.publicacion pu
    join entregables.version v on v.id = pu.version_id
    join entregables.entregable e on e.id = v.entregable_id
   where pu.proyecto_id = p_proyecto and pu.retirada_en is null and portal.ve_informe(p_proyecto)
   order by pu.publicada_en desc
$$;

-- Una versión publicada: el documento (sin citas si así se publicó) y las observaciones con su respuesta.
create or replace function portal.entregable_publicado(p_publicacion uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare pu entregables.publicacion; doc jsonb; r jsonb;
begin
  select * into pu from entregables.publicacion where id = p_publicacion and retirada_en is null;
  if pu.id is null or not portal.ve_informe(pu.proyecto_id) then raise exception 'Sin acceso a este documento'; end if;
  select v.contenido || jsonb_build_object('etiqueta', v.etiqueta, 'congelado_en', v.congelado_en, 'hash', v.hash) into doc
    from entregables.version v where v.id = pu.version_id;
  if not pu.con_citas then
    doc := jsonb_set(doc, '{secciones}', coalesce((
      select jsonb_agg(jsonb_set(s, '{bloques}', coalesce((
               select jsonb_agg(case when b->>'tipo' = 'hallazgo' then jsonb_set(b, '{citas}', '[]'::jsonb) else b end order by i)
                 from jsonb_array_elements(s->'bloques') with ordinality as x(b, i)), '[]'::jsonb)) order by j)
        from jsonb_array_elements(doc->'secciones') with ordinality as y(s, j)), '[]'::jsonb));
  end if;
  select jsonb_build_object(
    'documento', doc,
    'recibe_observaciones', pu.recibe_observaciones,
    'puedo_observar', pu.recibe_observaciones and 'comite' = any(core.roles_cliente_en(pu.proyecto_id)),
    'observaciones', coalesce((select jsonb_agg(jsonb_build_object(
        'id', o.id, 'seccion', o.seccion_codigo, 'tipo', o.tipo, 'texto', o.texto, 'autor', pf.nombre, 'mia', o.autor_id = auth.uid(),
        'creado_en', o.creado_en, 'estado', o.estado, 'respuesta', o.respuesta, 'respondida_en', o.respondida_en) order by o.creado_en)
      from entregables.observacion o join core.perfil pf on pf.id = o.autor_id where o.publicacion_id = pu.id), '[]'::jsonb)
  ) into r;
  return r;
end $$;

-- El comité valida una sección u observa. Queda en auditoría con el actor real.
create or replace function portal.observar(p_publicacion uuid, p_seccion text, p_tipo text, p_texto text) returns text
language plpgsql security definer set search_path = '' as $$
declare pu entregables.publicacion; tit text; nid uuid;
begin
  select * into pu from entregables.publicacion where id = p_publicacion and retirada_en is null;
  if pu.id is null or not ('comite' = any(core.roles_cliente_en(pu.proyecto_id))) then raise exception 'Solo el comité validador puede validar u observar'; end if;
  if not pu.recibe_observaciones then raise exception 'Esta versión ya no recibe observaciones'; end if;
  if p_tipo not in ('valida','observa') then raise exception 'Tipo no válido'; end if;
  select s->>'titulo' into tit from entregables.version v, jsonb_array_elements(v.contenido->'secciones') s
   where v.id = pu.version_id and s->>'codigo' = p_seccion;
  if tit is null then raise exception 'La sección no existe en esta versión'; end if;
  if p_tipo = 'valida' and exists (select 1 from entregables.observacion o where o.publicacion_id = pu.id and o.seccion_codigo = p_seccion and o.tipo = 'valida' and o.autor_id = auth.uid()) then
    raise exception 'Ya validaste esta sección';
  end if;
  insert into entregables.observacion (proyecto_id, publicacion_id, seccion_codigo, seccion_titulo, tipo, texto)
  values (pu.proyecto_id, pu.id, p_seccion, tit, p_tipo, nullif(btrim(left(p_texto, 3000)), ''))
  returning id into nid;
  perform auditoria.registrar(pu.proyecto_id, case when p_tipo = 'valida' then 'portal_validar_seccion' else 'portal_observar_seccion' end, 'observacion', nid::text,
    jsonb_build_object('seccion', p_seccion));
  return case when p_tipo = 'valida' then 'Sección validada.' else 'Observación enviada al equipo.' end;
end $$;

revoke execute on all functions in schema portal from anon, public;
grant execute on all functions in schema portal to authenticated, service_role;
