-- P0 · Portal del cliente: puerta y documentos.
-- El cliente nunca lee tablas internas: todo pasa por funciones del esquema portal (security definer) que
-- revisan su rol en el proyecto. Lo que sube entra a cuarentena; UCAB lo acepta y recién entonces es evidencia.

-- ───────────────────────── solicitudes: campos para el diálogo con el cliente ─────────────────────────
alter table evidencia.requerimiento
  add column fecha_esperada date,
  add column comentario_cliente text check (length(comentario_cliente) <= 1000),
  add column respuesta_ucab text check (length(respuesta_ucab) <= 1000),
  add column fecha_fisica date,
  add column propuesta_estado text check (propuesta_estado in ('no_existe','fisico')),
  add column visible_portal boolean not null default true;

-- Bloques asignados a un colaborador documental.
alter table core.rol_cliente_proyecto add column bloques text[] not null default '{}' check (bloques <@ array['A','B','C','D','E','F']::text[]);

-- Aviso de confidencialidad y uso del portal (se guarda versión y fecha).
create table portal.aceptacion_aviso (
  perfil_id uuid primary key references core.perfil(id) on delete cascade,
  version text not null,
  aceptado_en timestamptz not null default now()
);

-- Entregas en cuarentena.
create table portal.entrega (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  requerimiento_id uuid references evidencia.requerimiento(id) on delete set null,
  archivo_path text not null,
  nombre_archivo text not null,
  mime text,
  tamano bigint,
  sha256 text not null,
  comentario text check (length(comentario) <= 1000),
  estado text not null default 'recibida' check (estado in ('recibida','aceptada','rechazada','retirada')),
  motivo text,
  documento_id uuid references evidencia.documento(id) on delete set null,
  subido_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  revisado_por uuid,
  revisado_en timestamptz
);
create unique index entrega_sin_duplicado on portal.entrega (proyecto_id, sha256) where estado in ('recibida','aceptada');
create index on portal.entrega (proyecto_id, estado);

alter table portal.aceptacion_aviso enable row level security;
alter table portal.entrega enable row level security;
create policy aviso_sel on portal.aceptacion_aviso for select using (perfil_id = auth.uid() or core.es_equipo());
-- Equipo: lee y revisa. Cliente: la enlace ve las del proyecto; los demás, las propias. Escritura del cliente solo por funciones.
create policy entrega_sel on portal.entrega for select using (
  core.es_miembro(proyecto_id)
  or (core.es_cliente_de(proyecto_id) and ('enlace' = any(core.roles_cliente_en(proyecto_id)) or subido_por = auth.uid())));
create policy entrega_upd on portal.entrega for update using (core.es_miembro(proyecto_id)) with check (core.es_miembro(proyecto_id));
grant select on portal.aceptacion_aviso, portal.entrega to authenticated;
grant update on portal.entrega to authenticated;
grant all on portal.aceptacion_aviso, portal.entrega to service_role;

-- ───────────────────────── bucket de cuarentena ─────────────────────────
insert into storage.buckets (id, name, public, file_size_limit)
values ('cuarentena', 'cuarentena', false, 52428800)
on conflict (id) do nothing;

-- Puede entregar documentos de un bloque: la enlace (todos) o un colaborador con ese bloque asignado.
create or replace function portal.puede_entregar(p_proyecto uuid, p_bloque text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from core.rol_cliente_proyecto r
      join core.usuario_cliente u on u.id = r.usuario_cliente_id and u.activo
      join core.perfil pf on pf.id = u.perfil_id and pf.activo and pf.tipo = 'cliente'
      join core.proyecto p on p.id = r.proyecto_id and p.estado in ('activo','pausado')
     where r.proyecto_id = p_proyecto and u.perfil_id = auth.uid() and r.activo
       and ('enlace' = any(r.roles) or ('colaborador' = any(r.roles) and (p_bloque is null or p_bloque = any(r.bloques)))))
$$;

-- Ruta: {proyecto}/{requerimiento}/{archivo}. El cliente solo sube (y retira lo suyo); el equipo lee.
create policy cuarentena_ins on storage.objects for insert to authenticated with check (
  bucket_id = 'cuarentena' and portal.puede_entregar(((storage.foldername(name))[1])::uuid, null));
create policy cuarentena_sel on storage.objects for select to authenticated using (
  bucket_id = 'cuarentena' and core.es_miembro(((storage.foldername(name))[1])::uuid));
create policy cuarentena_del on storage.objects for delete to authenticated using (
  bucket_id = 'cuarentena' and (owner_id = auth.uid()::text or core.es_pm(((storage.foldername(name))[1])::uuid)));

-- ───────────────────────── funciones del portal ─────────────────────────

-- Inicio: lo que el cliente necesita en 10 segundos. Nunca devuelve evidencia (citas, minutas, hallazgos, nombres de entrevistados).
create or replace function portal.inicio(p_proyecto uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare roles text[] := core.roles_cliente_en(p_proyecto); hoy date := (now() at time zone 'America/Caracas')::date; r jsonb;
begin
  if cardinality(roles) = 0 then raise exception 'Sin acceso a este proyecto'; end if;
  select jsonb_build_object(
    'proyecto', jsonb_build_object('codigo', p.codigo, 'nombre', p.nombre, 'cliente', c.nombre, 'estado', p.estado, 'inicio', p.inicio, 'fin', p.fin),
    'roles', to_jsonb(roles),
    'pausas', coalesce(p.config->'pausas', '[]'::jsonb),
    'semana', (select jsonb_build_object('numero', s.numero, 'tipo', s.tipo, 'inicio', s.inicio, 'fin', s.fin) from core.semana s where s.proyecto_id = p.id and hoy between s.inicio and s.fin),
    'semanas_trabajo', (select count(*) from core.semana s where s.proyecto_id = p.id and s.tipo = 'trabajo'),
    'fases', coalesce((select jsonb_agg(jsonb_build_object('nombre', f.nombre, 'inicio', f.inicio, 'fin', f.fin) order by f.orden) from core.fase f where f.proyecto_id = p.id), '[]'::jsonb),
    'hitos', coalesce((select jsonb_agg(jsonb_build_object('titulo', h.titulo, 'fecha', h.fecha, 'tipo', h.tipo, 'estado', h.estado) order by h.fecha) from core.hito h where h.proyecto_id = p.id and h.publicable and h.estado <> 'cancelado'), '[]'::jsonb),
    'entrevistas', case when coalesce((p.config->>'portal_entrevistas')::boolean, true) then jsonb_build_object(
        'previstas', (select count(*) from evidencia.entrevista e where e.proyecto_id = p.id and e.serie = 'E' and e.estado <> 'cancelada'),
        'realizadas', (select count(*) from evidencia.entrevista e where e.proyecto_id = p.id and e.serie = 'E' and e.estado not in ('cancelada','por_agendar','agendada'))) end,
    'solicitudes', (
        select jsonb_build_object('total', count(*), 'pendientes', count(*) filter (where q.estado = 'solicitado'),
          'vencidas', count(*) filter (where q.estado = 'solicitado' and q.fecha_esperada < hoy))
          from evidencia.requerimiento q
         where q.proyecto_id = p.id and q.visible_portal
           and ('enlace' = any(roles) or 'comite' = any(roles) or portal.puede_entregar(p.id, q.bloque))),
    'bloques_estado', (
        select coalesce(jsonb_object_agg(x.bloque, x.estados), '{}'::jsonb) from (
          select q.bloque, jsonb_object_agg(q.estado, q.n) estados from (
            select q2.bloque, q2.estado, count(*) n from evidencia.requerimiento q2
             where q2.proyecto_id = p.id and q2.visible_portal
               and ('enlace' = any(roles) or 'comite' = any(roles) or portal.puede_entregar(p.id, q2.bloque))
             group by q2.bloque, q2.estado) q group by q.bloque) x),
    'bloques_nombre', coalesce(p.config->'bloques', '{}'::jsonb),
    'equipo', coalesce((select jsonb_agg(jsonb_build_object('nombre', pf.nombre, 'rol', mp.rol) order by mp.rol desc, pf.nombre)
        from core.miembro_proyecto mp join core.perfil pf on pf.id = mp.perfil_id and pf.activo
       where mp.proyecto_id = p.id and mp.rol in ('pm','consultor')), '[]'::jsonb)
  ) into r
  from core.proyecto p join core.cliente c on c.id = p.cliente_id
  where p.id = p_proyecto;
  return r;
end $$;

-- Solicitudes visibles para el usuario (enlace: todas; colaborador: sus bloques). Incluye sus entregas.
create or replace function portal.mis_solicitudes(p_proyecto uuid)
returns table (id uuid, bloque text, orden int, descripcion text, estado text, fecha_solicitud date, fecha_esperada date,
               comentario_cliente text, respuesta_ucab text, fecha_fisica date, propuesta_estado text, puede_entregar boolean, entregas jsonb)
language sql stable security definer set search_path = '' as $$
  select q.id, q.bloque, q.orden, q.descripcion, q.estado, q.fecha_solicitud, q.fecha_esperada, q.comentario_cliente, q.respuesta_ucab,
         q.fecha_fisica, q.propuesta_estado, portal.puede_entregar(q.proyecto_id, q.bloque),
         coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.nombre_archivo, 'estado', e.estado, 'motivo', e.motivo,
                    'creado_en', e.creado_en, 'mia', e.subido_por = auth.uid(), 'tamano', e.tamano) order by e.creado_en desc)
                    from portal.entrega e where e.requerimiento_id = q.id and e.estado <> 'retirada'), '[]'::jsonb)
    from evidencia.requerimiento q
   where q.proyecto_id = p_proyecto and q.visible_portal and portal.puede_entregar(p_proyecto, q.bloque)
   order by q.bloque, q.orden
$$;

-- Registra un archivo ya subido a cuarentena. Valida rol, ruta, formato, tamaño y duplicados.
create or replace function portal.registrar_entrega(p_requerimiento uuid, p_path text, p_nombre text, p_mime text, p_tamano bigint, p_sha256 text, p_comentario text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare q evidencia.requerimiento; nuevo uuid;
begin
  select * into q from evidencia.requerimiento where id = p_requerimiento and visible_portal;
  if q.id is null or not portal.puede_entregar(q.proyecto_id, q.bloque) then raise exception 'No puedes entregar documentos en esta solicitud'; end if;
  if split_part(p_path, '/', 1) <> q.proyecto_id::text or split_part(p_path, '/', 2) <> q.id::text then raise exception 'Ruta de archivo no válida'; end if;
  if p_tamano > 52428800 then raise exception 'El archivo supera 50 MB'; end if;
  if lower(p_nombre) !~ '\.(pdf|docx?|xlsx?|pptx?|csv|txt|png|jpe?g)$' then raise exception 'Formato no admitido: usa PDF, Word, Excel, PowerPoint, CSV o imagen'; end if;
  if exists (select 1 from portal.entrega e where e.proyecto_id = q.proyecto_id and e.sha256 = p_sha256 and e.estado in ('recibida','aceptada')) then
    raise exception 'Ese archivo ya fue entregado antes';
  end if;
  insert into portal.entrega (proyecto_id, requerimiento_id, archivo_path, nombre_archivo, mime, tamano, sha256, comentario)
  values (q.proyecto_id, q.id, p_path, left(p_nombre, 200), p_mime, p_tamano, p_sha256, nullif(btrim(p_comentario), ''))
  returning id into nuevo;
  perform auditoria.registrar(q.proyecto_id, 'portal_entrega', 'requerimiento', q.id::text, jsonb_build_object('entrega', nuevo, 'archivo', left(p_nombre, 200)));
  return nuevo;
end $$;

-- Retira un archivo propio mientras UCAB no lo haya revisado.
create or replace function portal.retirar_entrega(p_entrega uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare e portal.entrega;
begin
  select * into e from portal.entrega where id = p_entrega;
  if e.id is null or e.subido_por is distinct from auth.uid() or e.estado <> 'recibida' then raise exception 'Solo puedes retirar tus archivos antes de que UCAB los revise'; end if;
  update portal.entrega set estado = 'retirada' where id = e.id;
  perform auditoria.registrar(e.proyecto_id, 'portal_retiro', 'entrega', e.id::text, jsonb_build_object('archivo', e.nombre_archivo));
  return e.archivo_path;
end $$;

-- «No existe», «entrega física» o volver a pendiente. La enlace lo fija; el colaborador lo propone y la enlace confirma.
create or replace function portal.responder_solicitud(p_requerimiento uuid, p_estado text, p_comentario text, p_fecha_fisica date default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q evidencia.requerimiento; roles text[];
begin
  select * into q from evidencia.requerimiento where id = p_requerimiento and visible_portal;
  if q.id is null or not portal.puede_entregar(q.proyecto_id, q.bloque) then raise exception 'No puedes responder esta solicitud'; end if;
  if p_estado not in ('no_existe','fisico','solicitado','comentario') then raise exception 'Respuesta no válida'; end if;
  if p_estado = 'no_existe' and length(btrim(coalesce(p_comentario, ''))) < 3 then raise exception 'Cuéntanos brevemente por qué no existe'; end if;
  roles := core.roles_cliente_en(q.proyecto_id);
  if p_estado = 'comentario' then
    update evidencia.requerimiento set comentario_cliente = nullif(btrim(p_comentario), '') where id = q.id;
  elsif 'enlace' = any(roles) then
    update evidencia.requerimiento set estado = p_estado, propuesta_estado = null, comentario_cliente = coalesce(nullif(btrim(p_comentario), ''), comentario_cliente),
      fecha_fisica = case when p_estado = 'fisico' then coalesce(p_fecha_fisica, (now() at time zone 'America/Caracas')::date) else fecha_fisica end
     where id = q.id;
  else
    update evidencia.requerimiento set propuesta_estado = case when p_estado in ('no_existe','fisico') then p_estado end,
      comentario_cliente = coalesce(nullif(btrim(p_comentario), ''), comentario_cliente) where id = q.id;
  end if;
  perform auditoria.registrar(q.proyecto_id, 'portal_respuesta', 'requerimiento', q.id::text, jsonb_build_object('estado', p_estado, 'enlace', 'enlace' = any(roles)));
end $$;

-- Colaboradores del proyecto y sus bloques (solo para la enlace).
create or replace function portal.colaboradores(p_proyecto uuid)
returns table (usuario_cliente_id uuid, nombre text, cargo text, bloques text[])
language sql stable security definer set search_path = '' as $$
  select u.id, pf.nombre, u.cargo_texto, r.bloques
    from core.rol_cliente_proyecto r
    join core.usuario_cliente u on u.id = r.usuario_cliente_id and u.activo
    join core.perfil pf on pf.id = u.perfil_id and pf.activo
   where r.proyecto_id = p_proyecto and r.activo and 'colaborador' = any(r.roles)
     and 'enlace' = any(core.roles_cliente_en(p_proyecto))
   order by pf.nombre
$$;

create or replace function portal.asignar_bloques(p_proyecto uuid, p_usuario_cliente uuid, p_bloques text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not ('enlace' = any(core.roles_cliente_en(p_proyecto))) then raise exception 'Solo la enlace asigna bloques'; end if;
  update core.rol_cliente_proyecto set bloques = coalesce(p_bloques, '{}')
   where proyecto_id = p_proyecto and usuario_cliente_id = p_usuario_cliente and 'colaborador' = any(roles);
  perform auditoria.registrar(p_proyecto, 'portal_bloques', 'usuario_cliente', p_usuario_cliente::text, jsonb_build_object('bloques', p_bloques));
end $$;

create or replace function portal.aceptar_aviso(p_version text) returns void
language sql security definer set search_path = '' as $$
  insert into portal.aceptacion_aviso (perfil_id, version) values (auth.uid(), p_version)
  on conflict (perfil_id) do update set version = excluded.version, aceptado_en = now();
$$;

-- Bitácora de visitas: a lo sumo una por hora y por persona.
create or replace function portal.registrar_visita(p_proyecto uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not core.es_cliente_de(p_proyecto) then return; end if;
  if exists (select 1 from auditoria.evento e where e.actor = auth.uid() and e.proyecto_id = p_proyecto and e.accion = 'portal_visita' and e.en > now() - interval '1 hour') then return; end if;
  perform auditoria.registrar(p_proyecto, 'portal_visita', 'proyecto', p_proyecto::text, '{}'::jsonb);
end $$;

revoke execute on all functions in schema portal from public, anon;
grant execute on all functions in schema portal to authenticated, service_role;
