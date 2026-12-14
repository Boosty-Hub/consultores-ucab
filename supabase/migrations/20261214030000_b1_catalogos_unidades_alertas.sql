-- Bloque 1 · base genérica para los módulos de F2
-- · Catálogos por proyecto (módulo 0): criterios de diseño, secciones del informe, bandas y lentes de procesos,
--   niveles y familias de cargo, tipos de unidad y de documento. Cada proyecto define los suyos.
-- · Catálogo de unidades con alias (esquema org): todo importador resuelve nombres contra él; lo que no
--   reconoce queda en una bandeja de pendientes para asignarlo una vez.
-- · Alertas del motor de cruces (evidencia.alerta): reglas genéricas que el proyecto activa y ajusta.
-- · Guion con documento adjunto (el guion deja de ser un archivo público dentro del código).
-- Nada nace abierto: cada tabla habilita RLS y sus políticas en este mismo archivo.

-- ───────────────────────── módulo 0 · catálogos del proyecto ─────────────────────────
create table core.catalogo_proyecto (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  tipo text not null check (tipo in ('criterio_diseno','seccion_informe','banda_proceso','lente_proceso',
                                     'nivel_cargo','familia_cargo','tipo_unidad','tipo_documento')),
  clave text not null check (clave ~ '^[a-z0-9_]{1,40}$'),
  nombre text not null check (length(btrim(nombre)) between 2 and 160),
  descripcion text check (length(descripcion) <= 1000),
  orden int not null default 0,
  activo boolean not null default true,              -- las claves en uso no se borran: se desactivan
  meta jsonb not null default '{}'::jsonb,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (proyecto_id, tipo, clave)
);
create index on core.catalogo_proyecto (proyecto_id, tipo, orden);
create trigger cat_tocar before update on core.catalogo_proyecto for each row execute function core.tocar();

alter table core.catalogo_proyecto enable row level security;
create policy cat_sel on core.catalogo_proyecto for select using (core.es_miembro(proyecto_id));
create policy cat_ins on core.catalogo_proyecto for insert with check (core.es_pm(proyecto_id));
create policy cat_upd on core.catalogo_proyecto for update using (core.es_pm(proyecto_id)) with check (core.es_pm(proyecto_id));
create policy cat_del on core.catalogo_proyecto for delete using (core.es_pm(proyecto_id));
grant select, insert, update, delete on core.catalogo_proyecto to authenticated;
grant all on core.catalogo_proyecto to service_role;

-- ───────────────────────── catálogo de unidades y alias ─────────────────────────
create schema if not exists org;
grant usage on schema org to authenticated, service_role;

-- Normaliza un nombre para compararlo: minúsculas, sin tildes ni signos, espacios simples.
create or replace function org.normalizar(t text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select btrim(regexp_replace(
           translate(lower(coalesce(t, '')), 'áàäâãéèëêíìïîóòöôõúùüûñç', 'aaaaaeeeeiiiiooooouuuunc'),
           '[^a-z0-9]+', ' ', 'g'))
$$;

create table org.unidad (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  codigo text check (codigo ~ '^[A-Z0-9-]{1,16}$'),
  nombre text not null check (length(btrim(nombre)) between 2 and 200),
  nombre_norm text generated always as (org.normalizar(nombre)) stored,
  tipo text,                                          -- clave del catálogo tipo_unidad del proyecto
  padre_id uuid references org.unidad(id) on delete set null,
  area_id uuid references core.area(id) on delete set null,
  activa boolean not null default true,
  fuente text check (length(fuente) <= 300),
  orden int not null default 0,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (padre_id is null or padre_id <> id)
);
create unique index unidad_codigo on org.unidad (proyecto_id, codigo) where codigo is not null;
create index on org.unidad (proyecto_id, padre_id);
create index on org.unidad (proyecto_id, nombre_norm);
create trigger unidad_tocar before update on org.unidad for each row execute function core.tocar();

-- El padre es del mismo proyecto y no forma ciclos.
create or replace function org.validar_padre() returns trigger
language plpgsql set search_path = '' as $$
declare cur uuid := new.padre_id; n int := 0;
begin
  if new.padre_id is null then return new; end if;
  if not exists (select 1 from org.unidad u where u.id = new.padre_id and u.proyecto_id = new.proyecto_id) then
    raise exception 'La unidad superior debe ser del mismo proyecto';
  end if;
  while cur is not null and n < 60 loop
    if cur = new.id then raise exception 'Esa unidad superior formaría un ciclo en la estructura'; end if;
    select u.padre_id into cur from org.unidad u where u.id = cur;
    n := n + 1;
  end loop;
  return new;
end $$;
create trigger unidad_padre before insert or update of padre_id on org.unidad for each row execute function org.validar_padre();

create table org.alias (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  unidad_id uuid not null references org.unidad(id) on delete cascade,
  texto text not null check (length(btrim(texto)) between 2 and 300),
  normalizado text generated always as (org.normalizar(texto)) stored,
  fuente text check (length(fuente) <= 300),
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  unique (proyecto_id, normalizado)
);
create index on org.alias (unidad_id);

create table org.alias_pendiente (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  texto text not null check (length(btrim(texto)) between 2 and 300),
  normalizado text generated always as (org.normalizar(texto)) stored,
  fuente text check (length(fuente) <= 300),
  veces int not null default 1,
  estado text not null default 'pendiente' check (estado in ('pendiente','asignado','ignorado')),
  unidad_id uuid references org.unidad(id) on delete set null,
  resuelto_por uuid,
  resuelto_en timestamptz,
  creado_en timestamptz not null default now(),
  unique (proyecto_id, normalizado)
);

-- Resuelve un nombre contra el catálogo (nombre oficial o alias). Si no lo reconoce, lo deja en la bandeja.
-- Corre con los permisos de quien llama (RLS).
create or replace function org.resolver(p_proyecto uuid, p_texto text, p_fuente text default null) returns uuid
language plpgsql set search_path = '' as $$
declare v_norm text := org.normalizar(p_texto); v_id uuid;
begin
  if length(v_norm) < 2 then return null; end if;
  select u.id into v_id from org.unidad u where u.proyecto_id = p_proyecto and u.nombre_norm = v_norm order by u.activa desc limit 1;
  if v_id is null then
    select a.unidad_id into v_id from org.alias a where a.proyecto_id = p_proyecto and a.normalizado = v_norm;
  end if;
  if v_id is null then
    insert into org.alias_pendiente (proyecto_id, texto, fuente) values (p_proyecto, btrim(p_texto), p_fuente)
    on conflict (proyecto_id, normalizado) do update
      set veces = org.alias_pendiente.veces + 1,
          fuente = coalesce(org.alias_pendiente.fuente, excluded.fuente)
      where org.alias_pendiente.estado = 'pendiente';
  end if;
  return v_id;
end $$;

-- Asigna un nombre pendiente a una unidad: lo guarda como alias y cierra el pendiente.
create or replace function org.asignar_pendiente(p_pendiente uuid, p_unidad uuid) returns void
language plpgsql set search_path = '' as $$
declare p record;
begin
  select * into p from org.alias_pendiente where id = p_pendiente;
  if p is null then raise exception 'Pendiente no encontrado'; end if;
  if not exists (select 1 from org.unidad u where u.id = p_unidad and u.proyecto_id = p.proyecto_id) then
    raise exception 'La unidad no es de este proyecto';
  end if;
  insert into org.alias (proyecto_id, unidad_id, texto, fuente) values (p.proyecto_id, p_unidad, p.texto, p.fuente)
  on conflict (proyecto_id, normalizado) do update set unidad_id = excluded.unidad_id;
  update org.alias_pendiente set estado = 'asignado', unidad_id = p_unidad, resuelto_por = auth.uid(), resuelto_en = now()
   where id = p_pendiente;
end $$;

alter table org.unidad enable row level security;
alter table org.alias enable row level security;
alter table org.alias_pendiente enable row level security;
create policy uni_sel on org.unidad for select using (core.es_miembro(proyecto_id));
create policy uni_ins on org.unidad for insert with check (core.lee_evidencia(proyecto_id));
create policy uni_upd on org.unidad for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy uni_del on org.unidad for delete using (core.es_pm(proyecto_id));
create policy ali_sel on org.alias for select using (core.es_miembro(proyecto_id));
create policy ali_ins on org.alias for insert with check (core.lee_evidencia(proyecto_id));
create policy ali_upd on org.alias for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy ali_del on org.alias for delete using (core.lee_evidencia(proyecto_id));
create policy pen_sel on org.alias_pendiente for select using (core.es_miembro(proyecto_id));
create policy pen_ins on org.alias_pendiente for insert with check (core.lee_evidencia(proyecto_id));
create policy pen_upd on org.alias_pendiente for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy pen_del on org.alias_pendiente for delete using (core.es_pm(proyecto_id));

grant select, insert, update, delete on org.unidad, org.alias, org.alias_pendiente to authenticated;
grant all on org.unidad, org.alias, org.alias_pendiente to service_role;
revoke execute on function org.resolver(uuid, text, text), org.asignar_pendiente(uuid, uuid) from public, anon;
grant execute on function org.normalizar(text), org.resolver(uuid, text, text), org.asignar_pendiente(uuid, uuid) to authenticated, service_role;

-- ───────────────────────── motor de cruces: alertas ─────────────────────────
-- Una alerta la produce una regla genérica (catálogo en src/lib/reglas.ts). `clave` identifica el caso dentro
-- de la regla para no duplicarlo entre evaluaciones. Abierta → descartada (con motivo) o convertida en hallazgo;
-- si el caso deja de darse, queda resuelta sola.
create table evidencia.alerta (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  regla text not null check (regla ~ '^[a-z0-9_]{2,60}$'),
  clave text not null check (length(clave) between 1 and 300),
  modulo text not null,
  titulo text not null check (length(btrim(titulo)) between 3 and 300),
  detalle text check (length(detalle) <= 4000),
  referencias jsonb not null default '[]'::jsonb,
  estado text not null default 'abierta' check (estado in ('abierta','descartada','convertida','resuelta')),
  motivo text check (length(motivo) <= 1000),
  hallazgo_id uuid references evidencia.hallazgo(id) on delete set null,
  detectada_en timestamptz not null default now(),
  vista_en timestamptz not null default now(),          -- última evaluación que la encontró
  revisada_por uuid,
  revisada_en timestamptz,
  actualizado_en timestamptz not null default now(),
  unique (proyecto_id, regla, clave)
);
create index on evidencia.alerta (proyecto_id, estado);
create trigger alerta_tocar before update on evidencia.alerta for each row execute function core.tocar();

alter table evidencia.alerta enable row level security;
create policy ale_sel on evidencia.alerta for select using (core.lee_evidencia(proyecto_id));
create policy ale_ins on evidencia.alerta for insert with check (core.lee_evidencia(proyecto_id));
create policy ale_upd on evidencia.alerta for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
grant select, insert, update on evidencia.alerta to authenticated;
grant all on evidencia.alerta to service_role;

-- ───────────────────────── guion con documento adjunto ─────────────────────────
alter table evidencia.guion add column documento_id uuid references evidencia.documento(id) on delete set null;

-- ───────────────────────── plantillas: copiar también catálogos y configuración ─────────────────────────
-- p_que ⊆ {checklist, guiones, preguntas_guia, reglas, catalogos, configuracion}.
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
