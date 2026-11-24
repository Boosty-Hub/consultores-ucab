-- S1 · F1 Evidencia
-- Áreas del cliente · calendario (fases, semanas, hitos) · guiones por nivel y cobertura de preguntas
-- · banco de hallazgos con «sin cita no hay hallazgo» · preguntas guía del informe.
-- Nada nace abierto: cada tabla habilita RLS y sus políticas en este mismo archivo.

create schema if not exists entregables;

-- ───────────────────────── áreas del cliente (puente hasta importar la estructura) ─────────────────────────
create table core.area (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  codigo text not null check (codigo ~ '^[A-Z0-9-]{2,12}$'),
  nombre text not null check (length(btrim(nombre)) between 2 and 120),
  orden int not null default 0,
  creado_en timestamptz not null default now(),
  unique (proyecto_id, codigo)
);
alter table evidencia.entrevista add column area_id uuid references core.area(id) on delete set null;

-- ───────────────────────── calendario ─────────────────────────
create table core.fase (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  orden smallint not null,
  nombre text not null,
  inicio date not null,
  fin date not null check (fin >= inicio),
  nota text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (proyecto_id, orden)
);

create table core.semana (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  fase_id uuid references core.fase(id) on delete set null,
  numero smallint,
  tipo text not null default 'trabajo' check (tipo in ('trabajo','pausa')),
  inicio date not null,
  fin date not null check (fin >= inicio),
  agenda text check (length(agenda) <= 4000),        -- sesión semanal del equipo: temas
  acuerdos text check (length(acuerdos) <= 4000),    -- sesión semanal: acuerdos y responsables
  actualizado_en timestamptz not null default now(),
  check (tipo = 'trabajo' or numero is null),
  unique (proyecto_id, inicio)
);
create unique index semana_numero on core.semana (proyecto_id, numero) where numero is not null;

create table core.hito (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  fase_id uuid references core.fase(id) on delete set null,
  tipo text not null check (tipo in ('entrega','comite','reunion','corte')),
  titulo text not null check (length(btrim(titulo)) between 3 and 200),
  fecha date not null,
  publicable boolean not null default false,          -- solo true llegará a la línea de tiempo del portal
  estado text not null default 'previsto' check (estado in ('previsto','cumplido','reprogramado','cancelado')),
  notas text,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index hito_fecha on core.hito (proyecto_id, fecha);

-- ───────────────────────── guiones y cobertura ─────────────────────────
create table evidencia.guion (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  codigo text not null check (codigo ~ '^G-[A-Z0-9-]{1,12}$'),
  nombre text not null,
  nivel text not null check (nivel in ('vp_ejecutiva','vp','gerencia','especialista','otro')),
  version smallint not null default 1,
  estado text not null default 'borrador' check (estado in ('borrador','vigente','retirado')),
  objetivo text,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (proyecto_id, codigo, version)
);
create unique index guion_vigente on evidencia.guion (proyecto_id, codigo) where estado = 'vigente';

create table evidencia.guion_seccion (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  guion_id uuid not null references evidencia.guion(id) on delete cascade,
  orden smallint not null,
  titulo text not null,
  dimension text
);
create index on evidencia.guion_seccion (guion_id, orden);

create table evidencia.pregunta (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  seccion_id uuid not null references evidencia.guion_seccion(id) on delete cascade,
  orden smallint not null,
  texto text not null check (length(btrim(texto)) between 5 and 600),
  critica boolean not null default false,
  dimension text
);
create index on evidencia.pregunta (seccion_id, orden);

alter table evidencia.entrevista add column guion_id uuid references evidencia.guion(id) on delete set null;

create table evidencia.entrevista_cobertura (
  entrevista_id uuid not null references evidencia.entrevista(id) on delete cascade,
  pregunta_id uuid not null references evidencia.pregunta(id) on delete cascade,
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  estado text not null check (estado in ('cubierta','parcial','no_cubierta')),
  segmento_id bigint references evidencia.segmento(id) on delete set null,
  origen text not null default 'consultor' check (origen in ('ia','consultor')),
  nota text,
  actualizado_por uuid default auth.uid(),
  actualizado_en timestamptz not null default now(),
  primary key (entrevista_id, pregunta_id)
);

-- ───────────────────────── preguntas guía ─────────────────────────
create table entregables.pregunta_guia (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  numero int not null,
  codigo text not null,
  texto text not null check (length(btrim(texto)) between 10 and 600),
  origen text not null default 'equipo' check (origen in ('cliente','equipo')),
  orden int not null default 0,
  estado text not null default 'activa' check (estado in ('activa','retirada')),
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (proyecto_id, codigo)
);

create or replace function entregables.asignar_codigo_pg() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.numero := core.siguiente_numero(new.proyecto_id, 'pregunta_guia');
    new.codigo := 'PG-' || lpad(new.numero::text, 2, '0');
    if new.orden = 0 then new.orden := new.numero; end if;
  else
    new.numero := old.numero; new.codigo := old.codigo; new.actualizado_en := now();
  end if;
  return new;
end $$;
create trigger pg_codigo before insert or update on entregables.pregunta_guia
  for each row execute function entregables.asignar_codigo_pg();

-- ───────────────────────── banco de hallazgos ─────────────────────────
create table evidencia.hallazgo (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  numero int not null,
  codigo text not null unique,                       -- CCC-H-012, inmutable
  titulo text not null check (length(btrim(titulo)) between 5 and 200),
  enunciado text not null check (length(enunciado) <= 2000),
  dimension text not null,
  tipo text not null check (tipo in ('brecha','duplicidad','vacio','cuello_botella','tension','fortaleza')),
  area_id uuid references core.area(id) on delete set null,
  impacto text check (impacto in ('alto','medio','bajo')),
  estado text not null default 'propuesto' check (estado in ('propuesto','validado','descartado','fusionado')),
  fusionado_en_id uuid references evidencia.hallazgo(id),
  sensible boolean not null default false,
  origen text not null default 'consultor' check (origen in ('ia','consultor')),
  minuta_id uuid references evidencia.minuta(id) on delete set null,   -- de qué minuta salió (si vino de la IA)
  minuta_indice smallint,
  motivo_descarte text,
  validado_por uuid,
  validado_en timestamptz,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  busqueda tsvector generated always as (to_tsvector('spanish', coalesce(titulo,'') || ' ' || coalesce(enunciado,''))) stored,
  check ((estado = 'fusionado') = (fusionado_en_id is not null))
);
create index hallazgo_dim on evidencia.hallazgo (proyecto_id, dimension, estado);
create index hallazgo_area on evidencia.hallazgo (proyecto_id, area_id);
create index hallazgo_busqueda on evidencia.hallazgo using gin (busqueda);
create unique index hallazgo_de_minuta on evidencia.hallazgo (minuta_id, minuta_indice) where minuta_id is not null and minuta_indice is not null;

create table evidencia.hallazgo_fuente (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  hallazgo_id uuid not null references evidencia.hallazgo(id) on delete cascade,
  tipo text not null check (tipo in ('entrevista','documento')),
  entrevista_id uuid references evidencia.entrevista(id),
  segmento_id bigint references evidencia.segmento(id) on delete set null,
  t_inicio_s int check (t_inicio_s >= 0),
  documento_id uuid references evidencia.documento(id),
  pagina int check (pagina > 0),
  ubicacion text,
  cita_textual text not null check (length(btrim(cita_textual)) between 10 and 2000),
  cita_verificada boolean not null default false,    -- la fija el trigger contra la transcripción; nunca el cliente
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  check (
    (tipo = 'entrevista' and entrevista_id is not null and t_inicio_s is not null and documento_id is null)
    or
    (tipo = 'documento' and documento_id is not null and (pagina is not null or ubicacion is not null) and entrevista_id is null)
  )
);
create index on evidencia.hallazgo_fuente (hallazgo_id);
create index on evidencia.hallazgo_fuente (entrevista_id);

create table evidencia.hallazgo_pregunta (
  hallazgo_id uuid not null references evidencia.hallazgo(id) on delete cascade,
  pregunta_guia_id uuid not null references entregables.pregunta_guia(id) on delete cascade,
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  primary key (hallazgo_id, pregunta_guia_id)
);

-- Código CCC-H-001 y guardia de estados: solo PM/socio validan, descartan o fusionan.
create or replace function evidencia.guardia_hallazgo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare dims text[]; pc text;
begin
  select array(select jsonb_array_elements_text(p.config->'dimensiones')), p.codigo into dims, pc
    from core.proyecto p where p.id = new.proyecto_id;
  if cardinality(dims) > 0 and not (new.dimension = any(dims)) then
    raise exception 'La dimensión «%» no está definida en el proyecto', new.dimension;
  end if;
  if tg_op = 'INSERT' then
    new.numero := core.siguiente_numero(new.proyecto_id, 'hallazgo');
    new.codigo := pc || '-H-' || lpad(new.numero::text, 3, '0');
    if new.estado <> 'propuesto' and auth.uid() is not null and not core.es_pm(new.proyecto_id) then
      new.estado := 'propuesto';
    end if;
  else
    new.numero := old.numero; new.codigo := old.codigo; new.proyecto_id := old.proyecto_id;
    new.actualizado_en := now();
    if new.estado is distinct from old.estado and new.estado <> 'propuesto'
       and auth.uid() is not null and not core.es_pm(new.proyecto_id) then
      raise exception 'Solo la PM o el socio validan, descartan o fusionan hallazgos';
    end if;
  end if;
  if new.estado = 'validado' and (tg_op = 'INSERT' or old.estado is distinct from 'validado') then
    new.validado_por := auth.uid(); new.validado_en := now();
  end if;
  if new.estado = 'propuesto' then new.validado_por := null; new.validado_en := null; end if;
  return new;
end $$;
create trigger hallazgo_guardia before insert or update on evidencia.hallazgo
  for each row execute function evidencia.guardia_hallazgo();

-- «Sin cita no hay hallazgo»: verificado al cerrar la transacción (crear hallazgo y fuente van juntos en crear_hallazgo()).
create or replace function evidencia.verificar_fuente_hallazgo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare hid uuid;
begin
  if tg_table_name = 'hallazgo' then hid := new.id; else hid := old.hallazgo_id; end if;
  if exists (select 1 from evidencia.hallazgo h where h.id = hid)
     and not exists (select 1 from evidencia.hallazgo_fuente f where f.hallazgo_id = hid) then
    raise exception 'Un hallazgo necesita al menos una cita con su fuente';
  end if;
  return null;
end $$;
create constraint trigger hallazgo_exige_fuente after insert on evidencia.hallazgo
  deferrable initially deferred for each row execute function evidencia.verificar_fuente_hallazgo();
create constraint trigger fuente_no_huerfana after delete on evidencia.hallazgo_fuente
  deferrable initially deferred for each row execute function evidencia.verificar_fuente_hallazgo();

-- Normaliza para comparar citas: minúsculas, sin tildes ni puntuación.
create or replace function evidencia.normalizar(t text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(translate(lower(coalesce(t, '')), 'áéíóúüñ', 'aeiouun'), '[^a-z0-9]+', ' ', 'g'))
$$;

-- La cita debe existir en la transcripción (segmento ±2, o ±90 s del minuto indicado). Las elipsis («…») separan tramos.
create or replace function evidencia.verificar_cita() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ctx text; s record; tramo text; ok boolean := true; n int := 0;
begin
  if not exists (select 1 from evidencia.hallazgo h where h.id = new.hallazgo_id and h.proyecto_id = new.proyecto_id) then
    raise exception 'La fuente no corresponde al proyecto del hallazgo';
  end if;
  new.cita_verificada := false;
  if new.tipo = 'documento' then
    if not exists (select 1 from evidencia.documento d where d.id = new.documento_id and d.proyecto_id = new.proyecto_id) then
      raise exception 'El documento no pertenece al proyecto';
    end if;
    return new;
  end if;
  if not exists (select 1 from evidencia.entrevista e where e.id = new.entrevista_id and e.proyecto_id = new.proyecto_id) then
    raise exception 'La entrevista no pertenece al proyecto';
  end if;
  if new.segmento_id is not null then
    select * into s from evidencia.segmento where id = new.segmento_id;
    if s.entrevista_id is distinct from new.entrevista_id then raise exception 'El segmento no pertenece a la entrevista'; end if;
    new.t_inicio_s := coalesce(new.t_inicio_s, s.inicio_s);
    select string_agg(texto, ' ' order by idx) into ctx from evidencia.segmento
     where ingesta_id = s.ingesta_id and idx between s.idx - 2 and s.idx + 2;
  elsif new.t_inicio_s is not null then
    select string_agg(g.texto, ' ' order by g.idx) into ctx from evidencia.segmento g
     where g.entrevista_id = new.entrevista_id
       and g.ingesta_id = (select i.id from evidencia.ingesta i where i.entrevista_id = new.entrevista_id and i.estado = 'mapeada' order by i.creado_en desc limit 1)
       and g.inicio_s between new.t_inicio_s - 90 and new.t_inicio_s + 90;
  end if;
  if ctx is null then return new; end if;
  ctx := evidencia.normalizar(ctx);
  for tramo in select evidencia.normalizar(x) from regexp_split_to_table(new.cita_textual, '\.\.\.|…|\[\.\.\.\]') x loop
    if length(tramo) >= 8 then
      n := n + 1;
      if position(tramo in ctx) = 0 then ok := false; end if;
    end if;
  end loop;
  new.cita_verificada := ok and n > 0;
  return new;
end $$;
create trigger fuente_verifica before insert or update on evidencia.hallazgo_fuente
  for each row execute function evidencia.verificar_cita();

-- Crea hallazgo + fuentes + preguntas guía en una sola transacción (corre con los permisos de quien llama: RLS aplica).
create or replace function evidencia.crear_hallazgo(
  p_proyecto uuid, p_titulo text, p_enunciado text, p_dimension text, p_tipo text,
  p_area uuid, p_impacto text, p_sensible boolean, p_origen text,
  p_minuta uuid, p_minuta_indice smallint, p_fuentes jsonb, p_preguntas uuid[] default '{}'
) returns table (id uuid, codigo text, citas_verificadas int, citas int)
language plpgsql set search_path = '' as $$
declare h evidencia.hallazgo; f jsonb;
begin
  insert into evidencia.hallazgo (proyecto_id, numero, codigo, titulo, enunciado, dimension, tipo, area_id, impacto, sensible, origen, minuta_id, minuta_indice)
  values (p_proyecto, 0, '', p_titulo, p_enunciado, p_dimension, p_tipo, p_area, nullif(p_impacto, ''), coalesce(p_sensible, false), coalesce(p_origen, 'consultor'), p_minuta, p_minuta_indice)
  returning * into h;
  for f in select * from jsonb_array_elements(coalesce(p_fuentes, '[]'::jsonb)) loop
    insert into evidencia.hallazgo_fuente (proyecto_id, hallazgo_id, tipo, entrevista_id, segmento_id, t_inicio_s, documento_id, pagina, ubicacion, cita_textual)
    values (p_proyecto, h.id, f->>'tipo', (f->>'entrevista_id')::uuid, (f->>'segmento_id')::bigint, (f->>'t_inicio_s')::int,
            (f->>'documento_id')::uuid, (f->>'pagina')::int, nullif(f->>'ubicacion', ''), f->>'cita_textual');
  end loop;
  if cardinality(p_preguntas) > 0 then
    insert into evidencia.hallazgo_pregunta (hallazgo_id, pregunta_guia_id, proyecto_id)
    select h.id, unnest(p_preguntas), p_proyecto;
  end if;
  return query select h.id, h.codigo,
    (select count(*)::int from evidencia.hallazgo_fuente x where x.hallazgo_id = h.id and x.cita_verificada),
    (select count(*)::int from evidencia.hallazgo_fuente x where x.hallazgo_id = h.id);
end $$;

-- ───────────────────────── actualizado_en ─────────────────────────
create trigger fase_tocar before update on core.fase for each row execute function core.tocar();
create trigger semana_tocar before update on core.semana for each row execute function core.tocar();
create trigger hito_tocar before update on core.hito for each row execute function core.tocar();
create trigger guion_tocar before update on evidencia.guion for each row execute function core.tocar();
create trigger cob_tocar before update on evidencia.entrevista_cobertura for each row execute function core.tocar();

-- ───────────────────────── RLS ─────────────────────────
alter table core.area enable row level security;
alter table core.fase enable row level security;
alter table core.semana enable row level security;
alter table core.hito enable row level security;
alter table evidencia.guion enable row level security;
alter table evidencia.guion_seccion enable row level security;
alter table evidencia.pregunta enable row level security;
alter table evidencia.entrevista_cobertura enable row level security;
alter table evidencia.hallazgo enable row level security;
alter table evidencia.hallazgo_fuente enable row level security;
alter table evidencia.hallazgo_pregunta enable row level security;
alter table entregables.pregunta_guia enable row level security;

-- Calendario y áreas: los ve todo el equipo del proyecto; los edita la PM. La agenda semanal la edita cualquier miembro.
create policy area_sel on core.area for select using (core.es_miembro(proyecto_id));
create policy area_ins on core.area for insert with check (core.es_pm(proyecto_id));
create policy area_upd on core.area for update using (core.es_pm(proyecto_id));
create policy area_del on core.area for delete using (core.es_pm(proyecto_id));
create policy fase_sel on core.fase for select using (core.es_miembro(proyecto_id));
create policy fase_all on core.fase for all using (core.es_pm(proyecto_id)) with check (core.es_pm(proyecto_id));
create policy semana_sel on core.semana for select using (core.es_miembro(proyecto_id));
create policy semana_upd on core.semana for update using (core.es_miembro(proyecto_id)) with check (core.es_miembro(proyecto_id));
create policy semana_ins on core.semana for insert with check (core.es_pm(proyecto_id));
create policy semana_del on core.semana for delete using (core.es_pm(proyecto_id));
create policy hito_sel on core.hito for select using (core.es_miembro(proyecto_id));
create policy hito_all on core.hito for all using (core.es_pm(proyecto_id)) with check (core.es_pm(proyecto_id));

-- Guiones: los ve el equipo (coordinación agenda con ellos); los editan consultores y PM.
create policy guion_sel on evidencia.guion for select using (core.es_miembro(proyecto_id));
create policy guion_all on evidencia.guion for all using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy gsec_sel on evidencia.guion_seccion for select using (core.es_miembro(proyecto_id));
create policy gsec_all on evidencia.guion_seccion for all using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy preg_sel on evidencia.pregunta for select using (core.es_miembro(proyecto_id));
create policy preg_all on evidencia.pregunta for all using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy cob_all on evidencia.entrevista_cobertura for all using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));

-- Hallazgos: evidencia sensible (citas). Coordinación no los ve. No se borran: se descartan o fusionan.
create policy hall_sel on evidencia.hallazgo for select using (core.lee_evidencia(proyecto_id));
create policy hall_ins on evidencia.hallazgo for insert with check (core.lee_evidencia(proyecto_id));
create policy hall_upd on evidencia.hallazgo for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy hf_all on evidencia.hallazgo_fuente for all using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy hp_all on evidencia.hallazgo_pregunta for all using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));

-- Preguntas guía: las ve el equipo; las edita la PM.
create policy pg_sel on entregables.pregunta_guia for select using (core.es_miembro(proyecto_id));
create policy pg_all on entregables.pregunta_guia for all using (core.es_pm(proyecto_id)) with check (core.es_pm(proyecto_id));

-- ───────────────────────── grants ─────────────────────────
grant usage on schema entregables to authenticated, service_role;
revoke all on schema entregables from anon;
grant select, insert, update, delete on core.area, core.fase, core.semana, core.hito to authenticated;
grant select, insert, update, delete on evidencia.guion, evidencia.guion_seccion, evidencia.pregunta, evidencia.entrevista_cobertura,
  evidencia.hallazgo_fuente, evidencia.hallazgo_pregunta to authenticated;
grant select, insert, update on evidencia.hallazgo to authenticated;
grant select, insert, update, delete on entregables.pregunta_guia to authenticated;
grant all on all tables in schema entregables to service_role;
grant all on core.area, core.fase, core.semana, core.hito, evidencia.guion, evidencia.guion_seccion, evidencia.pregunta,
  evidencia.entrevista_cobertura, evidencia.hallazgo, evidencia.hallazgo_fuente, evidencia.hallazgo_pregunta to service_role;
revoke execute on function evidencia.crear_hallazgo(uuid, text, text, text, text, uuid, text, boolean, text, uuid, smallint, jsonb, uuid[]) from public, anon;
grant execute on function evidencia.crear_hallazgo(uuid, text, text, text, text, uuid, text, boolean, text, uuid, smallint, jsonb, uuid[]) to authenticated, service_role;
grant execute on function evidencia.normalizar(text) to authenticated, service_role;

-- ───────────────────────── semillas CCC: calendario asumido (por confirmar con la PM) ─────────────────────────
do $$
declare p uuid := '00000000-0000-0000-0000-0000000cc0a1'; f1 uuid; f2 uuid; d date; n int := 0;
begin
  if not exists (select 1 from core.proyecto where id = p) then return; end if;
  insert into core.fase (proyecto_id, orden, nombre, inicio, fin, nota)
  values (p, 1, 'Fase 1 · Diagnóstico', '2026-11-16', '2027-01-29', 'Entrevistas, levantamiento documental e informe diagnóstico (entregable 1).')
  returning id into f1;
  insert into core.fase (proyecto_id, orden, nombre, inicio, fin, nota)
  values (p, 2, 'Fase 2 · Modelo propuesto y mesas', '2027-02-01', '2027-03-26', 'Fin por confirmar con la PM: el plan v0.1 llega hasta el 15-mar.')
  returning id into f2;
  -- Semanas: lunes 16-nov-2026 a lunes 22-mar-2027; pausa del 21-dic al 8-ene sin número.
  d := '2026-11-16';
  while d <= '2027-03-22' loop
    if d between '2026-12-21' and '2027-01-04' then
      insert into core.semana (proyecto_id, fase_id, numero, tipo, inicio, fin) values (p, f1, null, 'pausa', d, d + 6);
    else
      n := n + 1;
      insert into core.semana (proyecto_id, fase_id, numero, tipo, inicio, fin)
      values (p, case when d < '2027-02-01' then f1 else f2 end, n, 'trabajo', d, d + 6);
    end if;
    d := d + 7;
  end loop;
  insert into core.hito (proyecto_id, fase_id, tipo, titulo, fecha, publicable, estado, notas) values
    (p, f1, 'reunion', 'Kickoff con el comité directivo', '2026-11-16', true, 'cumplido', null),
    (p, f1, 'reunion', 'Primera entrevista', '2026-11-25', false, 'previsto', null),
    (p, f1, 'corte', 'Cierre de entrevistas antes de la pausa', '2026-12-18', false, 'previsto', 'Meta F1: 14 entrevistas realizadas.'),
    (p, f1, 'entrega', 'Informe diagnóstico (entregable 1)', '2027-01-29', true, 'previsto', null),
    (p, f2, 'reunion', 'Inicio de la fase 2: mesas de trabajo', '2027-02-01', true, 'previsto', 'Fecha por confirmar con la PM.');
end $$;
