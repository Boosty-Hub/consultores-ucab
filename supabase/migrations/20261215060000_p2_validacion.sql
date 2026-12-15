-- P2 · Validación por el comité en rondas (spec-portal §3.10 y §5, adaptado de Rower).
-- Ronda (entregable × versión) → cada integrante emite veredicto por sección y notas ancladas a bloques → envía
-- (lo enviado no se edita) → UCAB responde cada nota → versión siguiente → el comité confirma con sesión reciente →
-- cierre con acta. Todo cambio de estado pasa por funciones; nadie escribe las tablas directo.

create table entregables.ronda (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  numero int not null,
  publicacion_id uuid references entregables.publicacion(id) on delete set null,
  entregable_id uuid not null references entregables.entregable(id) on delete cascade,
  version_id uuid not null references entregables.version(id) on delete cascade,
  version_final_id uuid references entregables.version(id) on delete set null,
  secciones text[] not null check (cardinality(secciones) > 0),
  preguntas jsonb not null default '{}'::jsonb,              -- {codigo_seccion: pregunta guía}
  integrantes uuid[] not null check (cardinality(integrantes) > 0),
  plazo date not null,
  plazo_respuesta date,
  estado text not null default 'abierta' check (estado in ('abierta','en_revision_ucab','en_confirmacion','cerrada','cancelada')),
  resultado text check (resultado in ('validada','no_validada')),
  resumen text,                                               -- resumen ejecutivo para Presidencia (lo escribe UCAB al cerrar)
  motivo_cancelacion text,
  abierta_por uuid default auth.uid() references core.perfil(id),
  abierta_en timestamptz not null default now(),
  confirmacion_en timestamptz,
  cerrada_en timestamptz,
  unique (proyecto_id, numero)
);
create index on entregables.ronda (entregable_id);

create table entregables.validacion (
  id uuid primary key default gen_random_uuid(),
  ronda_id uuid not null references entregables.ronda(id) on delete cascade,
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  perfil_id uuid not null references core.perfil(id),
  veredictos jsonb not null default '{}'::jsonb,              -- {codigo_seccion: valida|ajustes|no_valida}
  estado text not null default 'pendiente' check (estado in ('pendiente','borrador','enviada','confirmada')),
  huella text,                                                -- hash de la versión sobre la que envió
  enviada_en timestamptz,
  confirmada_en timestamptz,
  unique (ronda_id, perfil_id)
);

create table entregables.nota (
  id uuid primary key default gen_random_uuid(),
  ronda_id uuid not null references entregables.ronda(id) on delete cascade,
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  perfil_id uuid not null references core.perfil(id),
  seccion_codigo text not null,
  ancla_id text,                                              -- id estable del bloque (o «b<n>» en versiones viejas)
  ancla_texto text,                                           -- extracto leído
  version_id uuid not null references entregables.version(id) on delete cascade,
  tipo text not null default 'escrita' check (tipo in ('escrita','consulta')),
  texto text not null check (length(btrim(texto)) > 0),
  estado text not null default 'borrador' check (estado in ('borrador','por_revisar','se_incorpora','no_se_incorpora','requiere_consulta','confirmada')),
  respuesta text,
  respondida_por uuid references core.perfil(id),
  respondida_en timestamptz,
  publicada_en timestamptz,
  creada_en timestamptz not null default now()
);
create index on entregables.nota (ronda_id);

alter table entregables.ronda enable row level security;
alter table entregables.validacion enable row level security;
alter table entregables.nota enable row level security;
-- El equipo lee; las notas en borrador son privadas de su autora. Nadie escribe directo: solo las funciones.
create policy ronda_sel on entregables.ronda for select using (core.lee_evidencia(proyecto_id));
create policy val_sel on entregables.validacion for select using (core.lee_evidencia(proyecto_id));
create policy nota_sel on entregables.nota for select using (core.lee_evidencia(proyecto_id) and estado <> 'borrador');
grant select on entregables.ronda, entregables.validacion, entregables.nota to authenticated;
grant all on entregables.ronda, entregables.validacion, entregables.nota to service_role;

-- ───────────────────────── ayudas ─────────────────────────
-- Sesión reciente: la confirmación exige haber entrado (enlace o contraseña) hace menos de p_min minutos.
create or replace function core.autenticado_hace(p_min int) returns boolean
language sql stable set search_path = '' as $$
  select coalesce((select max((a->>'timestamp')::bigint) from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]'::jsonb)) a), 0)
         > extract(epoch from now()) - p_min * 60
$$;

-- Consolidado por sección: todas emitieron → no_validada si alguna no valida; con_ajustes si alguna pidió ajustes; si no, validada.
create or replace function entregables.consolidado(p_ronda uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(sc, est), '{}'::jsonb) from (
    select sc, case
        when count(va.id) filter (where va.veredictos ? sc) < max(cardinality(r.integrantes)) then 'en_validacion'
        when bool_or(va.veredictos->>sc = 'no_valida') then 'no_validada'
        when bool_or(va.veredictos->>sc = 'ajustes') then 'con_ajustes'
        else 'validada' end as est
      from entregables.ronda r
      cross join unnest(r.secciones) sc
      left join entregables.validacion va on va.ronda_id = r.id and va.estado in ('enviada','confirmada')
     where r.id = p_ronda
     group by sc) x
$$;

create or replace function entregables.version_validada(p_version uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from entregables.ronda where version_final_id = p_version and estado = 'cerrada' and resultado = 'validada')
$$;

-- D9 y portal: una publicación está validada si una ronda la cerró como validada (o, en lo anterior a las rondas,
-- si el comité validó todas las secciones sin observaciones abiertas).
create or replace function entregables.publicacion_validada(p_publicacion uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select entregables.version_validada(pu.version_id) from entregables.publicacion pu where pu.id = p_publicacion), false)
      or coalesce((
    select bool_and(exists (select 1 from entregables.observacion o where o.publicacion_id = pu.id and o.tipo = 'valida' and o.seccion_codigo = s->>'codigo'))
           and not exists (select 1 from entregables.observacion o where o.publicacion_id = pu.id and o.tipo = 'observa' and o.estado = 'abierta')
      from entregables.publicacion pu
      join entregables.version v on v.id = pu.version_id
      cross join lateral jsonb_array_elements(v.contenido->'secciones') s
     where pu.id = p_publicacion
     group by pu.id), false)
$$;

create or replace function entregables.actividad(p_ronda entregables.ronda, p_accion text, p_detalle jsonb default '{}'::jsonb) returns void
language sql security definer set search_path = '' as $$
  select auditoria.registrar(p_ronda.proyecto_id, p_accion, 'ronda', p_ronda.id::text, coalesce(p_detalle, '{}'::jsonb) || jsonb_build_object('ronda', p_ronda.id, 'numero', p_ronda.numero))
$$;

-- ───────────────────────── equipo (UCAB) ─────────────────────────
create or replace function entregables.ronda_abrir(p_publicacion uuid, p_secciones text[], p_preguntas jsonb, p_plazo date, p_plazo_respuesta date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pu entregables.publicacion; v entregables.version; r entregables.ronda; ints uuid[]; secs text[];
begin
  select * into pu from entregables.publicacion where id = p_publicacion and retirada_en is null;
  if pu.id is null then raise exception 'La versión no está publicada en el portal'; end if;
  if not core.es_pm(pu.proyecto_id) then raise exception 'Abrir una ronda lo hace un socio o el PM'; end if;
  select * into v from entregables.version where id = pu.version_id;
  if exists (select 1 from entregables.ronda where entregable_id = v.entregable_id and estado not in ('cerrada','cancelada')) then
    raise exception 'Este entregable ya tiene una ronda en curso';
  end if;
  select array_agg(s->>'codigo' order by o) into secs from jsonb_array_elements(v.contenido->'secciones') with ordinality as x(s, o)
   where s->>'codigo' = any(p_secciones);
  if coalesce(cardinality(secs), 0) = 0 then raise exception 'Elige al menos una sección'; end if;
  select array_agg(u.perfil_id order by pf.nombre) into ints
    from core.rol_cliente_proyecto rc join core.usuario_cliente u on u.id = rc.usuario_cliente_id join core.perfil pf on pf.id = u.perfil_id
   where rc.proyecto_id = pu.proyecto_id and rc.activo and u.activo and pf.activo and 'comite' = any(rc.roles);
  if coalesce(cardinality(ints), 0) = 0 then raise exception 'El proyecto no tiene usuarios del cliente con el rol «Comité validador»'; end if;
  if p_plazo is null or p_plazo < (now() at time zone 'America/Caracas')::date then raise exception 'El plazo debe ser hoy o una fecha futura'; end if;
  insert into entregables.ronda (proyecto_id, numero, publicacion_id, entregable_id, version_id, secciones, preguntas, integrantes, plazo, plazo_respuesta)
  values (pu.proyecto_id, core.siguiente_numero(pu.proyecto_id, 'ronda'), pu.id, v.entregable_id, v.id, secs, coalesce(p_preguntas, '{}'::jsonb), ints, p_plazo, p_plazo_respuesta)
  returning * into r;
  insert into entregables.validacion (ronda_id, proyecto_id, perfil_id) select r.id, r.proyecto_id, unnest(ints);
  perform entregables.actividad(r, 'ronda_abrir', jsonb_build_object('version', v.etiqueta, 'secciones', cardinality(secs), 'integrantes', cardinality(ints), 'plazo', p_plazo));
  return r.id;
end $$;

create or replace function entregables.nota_responder(p_nota uuid, p_estado text, p_respuesta text) returns void
language plpgsql security definer set search_path = '' as $$
declare n entregables.nota; r entregables.ronda;
begin
  select * into n from entregables.nota where id = p_nota;
  if n.id is null or n.estado = 'borrador' then raise exception 'Nota no encontrada'; end if;
  if not core.lee_evidencia(n.proyecto_id) then raise exception 'Sin permiso'; end if;
  select * into r from entregables.ronda where id = n.ronda_id;
  if r.estado in ('cerrada','cancelada') then raise exception 'La ronda ya terminó'; end if;
  if n.estado = 'confirmada' then raise exception 'La integrante ya confirmó esta nota'; end if;
  if p_estado not in ('se_incorpora','no_se_incorpora','requiere_consulta','por_revisar') then raise exception 'Respuesta no válida'; end if;
  if p_estado = 'no_se_incorpora' and length(btrim(coalesce(p_respuesta, ''))) < 3 then raise exception '«No se incorpora» exige el motivo'; end if;
  update entregables.nota set estado = p_estado, respuesta = nullif(btrim(left(p_respuesta, 3000)), ''),
         respondida_por = case when p_estado = 'por_revisar' then null else auth.uid() end,
         respondida_en = case when p_estado = 'por_revisar' then null else now() end
   where id = n.id;
  perform entregables.actividad(r, 'ronda_nota_responder', jsonb_build_object('nota', n.id, 'estado', p_estado, 'seccion', n.seccion_codigo));
end $$;

-- Pasa a confirmación con la versión siguiente (ya publicada). Exige: todas enviaron, toda nota respondida, ninguna sección no validada.
create or replace function entregables.ronda_a_confirmacion(p_ronda uuid, p_version uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r entregables.ronda; v0 entregables.version; v1 entregables.version; c jsonb;
begin
  select * into r from entregables.ronda where id = p_ronda for update;
  if r.id is null or not core.es_pm(r.proyecto_id) then raise exception 'Lo hace un socio o el PM'; end if;
  if r.estado <> 'en_revision_ucab' then raise exception 'La ronda no está en revisión de UCAB'; end if;
  if exists (select 1 from entregables.nota where ronda_id = r.id and estado = 'por_revisar') then raise exception 'Faltan notas por responder'; end if;
  c := entregables.consolidado(r.id);
  if exists (select 1 from jsonb_each_text(c) where value = 'no_validada') then raise exception 'Hay secciones no validadas: ciérrala como no validada y abre una ronda nueva con la versión corregida'; end if;
  if not exists (select 1 from jsonb_each_text(c) where value = 'con_ajustes') then raise exception 'No hay ajustes que confirmar: cierra la ronda como validada'; end if;
  select * into v0 from entregables.version where id = r.version_id;
  select * into v1 from entregables.version where id = p_version;
  if v1.id is null or v1.entregable_id <> v0.entregable_id or v1.numero <= v0.numero then raise exception 'Elige una versión posterior del mismo entregable'; end if;
  if not exists (select 1 from entregables.publicacion where version_id = v1.id and retirada_en is null) then raise exception 'Publica primero esa versión en el portal'; end if;
  update entregables.ronda set estado = 'en_confirmacion', version_final_id = v1.id, confirmacion_en = now() where id = r.id;
  perform entregables.actividad(r, 'ronda_confirmacion', jsonb_build_object('version', v1.etiqueta));
end $$;

-- Cierre por UCAB: validada (todo «valida», sin versión nueva) o no validada (alguna sección no valida). Con ajustes se cierra al confirmar.
create or replace function entregables.ronda_cerrar(p_ronda uuid, p_resultado text, p_resumen text) returns void
language plpgsql security definer set search_path = '' as $$
declare r entregables.ronda; c jsonb;
begin
  select * into r from entregables.ronda where id = p_ronda for update;
  if r.id is null or not core.es_pm(r.proyecto_id) then raise exception 'Lo hace un socio o el PM'; end if;
  if r.estado <> 'en_revision_ucab' then raise exception 'Se cierra cuando todas enviaron (o al confirmar los ajustes)'; end if;
  if exists (select 1 from entregables.nota where ronda_id = r.id and estado = 'por_revisar') then raise exception 'Faltan notas por responder'; end if;
  c := entregables.consolidado(r.id);
  if p_resultado = 'validada' then
    if exists (select 1 from jsonb_each_text(c) where value <> 'validada') then raise exception 'Solo se cierra como validada si todas las secciones quedaron validadas sin ajustes'; end if;
    update entregables.ronda set estado = 'cerrada', resultado = 'validada', version_final_id = r.version_id, cerrada_en = now(), resumen = nullif(btrim(left(p_resumen, 6000)), '') where id = r.id;
  elsif p_resultado = 'no_validada' then
    if not exists (select 1 from jsonb_each_text(c) where value = 'no_validada') then raise exception 'Ninguna sección quedó no validada'; end if;
    update entregables.ronda set estado = 'cerrada', resultado = 'no_validada', cerrada_en = now(), resumen = nullif(btrim(left(p_resumen, 6000)), '') where id = r.id;
  else raise exception 'Resultado no válido'; end if;
  perform entregables.actividad(r, 'ronda_cerrar', jsonb_build_object('resultado', p_resultado));
end $$;

create or replace function entregables.ronda_resumen(p_ronda uuid, p_resumen text) returns void
language plpgsql security definer set search_path = '' as $$
declare r entregables.ronda;
begin
  select * into r from entregables.ronda where id = p_ronda;
  if r.id is null or not core.es_pm(r.proyecto_id) then raise exception 'Lo hace un socio o el PM'; end if;
  update entregables.ronda set resumen = nullif(btrim(left(p_resumen, 6000)), '') where id = r.id;
  perform entregables.actividad(r, 'ronda_resumen', '{}'::jsonb);
end $$;

create or replace function entregables.ronda_cancelar(p_ronda uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare r entregables.ronda;
begin
  select * into r from entregables.ronda where id = p_ronda for update;
  if r.id is null or not core.es_pm(r.proyecto_id) then raise exception 'Lo hace un socio o el PM'; end if;
  if r.estado in ('cerrada','cancelada') then raise exception 'La ronda ya terminó'; end if;
  if length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escribe el motivo'; end if;
  update entregables.ronda set estado = 'cancelada', motivo_cancelacion = btrim(left(p_motivo, 1000)), cerrada_en = now() where id = r.id;
  perform entregables.actividad(r, 'ronda_cancelar', jsonb_build_object('motivo', btrim(left(p_motivo, 300))));
end $$;

-- UCAB reabre lo enviado por una integrante (a su pedido): vuelve a borrador y la ronda vuelve a «abierta».
create or replace function entregables.validacion_reabrir(p_validacion uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare va entregables.validacion; r entregables.ronda;
begin
  select * into va from entregables.validacion where id = p_validacion;
  select * into r from entregables.ronda where id = va.ronda_id for update;
  if r.id is null or not core.es_pm(r.proyecto_id) then raise exception 'Lo hace un socio o el PM'; end if;
  if r.estado not in ('abierta','en_revision_ucab') or va.estado <> 'enviada' then raise exception 'Solo se reabre lo enviado mientras la ronda está en revisión'; end if;
  update entregables.validacion set estado = 'borrador', enviada_en = null, huella = null where id = va.id;
  update entregables.ronda set estado = 'abierta' where id = r.id;
  perform entregables.actividad(r, 'ronda_reabrir_validacion', jsonb_build_object('perfil', va.perfil_id));
end $$;

grant execute on function core.autenticado_hace(int), entregables.consolidado(uuid), entregables.version_validada(uuid), entregables.publicacion_validada(uuid),
  entregables.ronda_abrir(uuid, text[], jsonb, date, date), entregables.nota_responder(uuid, text, text), entregables.ronda_a_confirmacion(uuid, uuid),
  entregables.ronda_cerrar(uuid, text, text), entregables.ronda_resumen(uuid, text), entregables.ronda_cancelar(uuid, text), entregables.validacion_reabrir(uuid)
  to authenticated, service_role;
revoke execute on function entregables.actividad(entregables.ronda, text, jsonb) from public, authenticated;

-- ───────────────────────── portal (cliente) ─────────────────────────
-- Todo lo de una ronda en un solo JSON, para el comité, la enlace, el lector (si cerró validada) y el equipo.
-- Nunca devuelve borradores ajenos ni veredictos sin enviar de otras integrantes.
create or replace function portal.ronda_datos(p_ronda uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r entregables.ronda; roles text[]; equipo boolean; integrante boolean; con_citas boolean; res jsonb;
begin
  select * into r from entregables.ronda where id = p_ronda;
  if r.id is null then raise exception 'Ronda no encontrada'; end if;
  roles := core.roles_cliente_en(r.proyecto_id);
  equipo := core.lee_evidencia(r.proyecto_id);
  integrante := auth.uid() = any(r.integrantes) and 'comite' = any(roles);
  if not (equipo or integrante or 'enlace' = any(roles) or ('lector' = any(roles) and r.estado = 'cerrada' and r.resultado = 'validada')) or r.estado = 'cancelada' and not equipo then
    raise exception 'Sin acceso a esta ronda';
  end if;
  select coalesce(pu.con_citas, false) into con_citas from entregables.publicacion pu where pu.id = r.publicacion_id;
  select jsonb_build_object(
    'ronda', jsonb_build_object('id', r.id, 'numero', r.numero, 'estado', r.estado, 'resultado', r.resultado, 'plazo', r.plazo, 'plazo_respuesta', r.plazo_respuesta,
       'secciones', to_jsonb(r.secciones), 'preguntas', r.preguntas, 'abierta_en', r.abierta_en, 'confirmacion_en', r.confirmacion_en, 'cerrada_en', r.cerrada_en,
       'resumen', r.resumen, 'motivo_cancelacion', r.motivo_cancelacion, 'publicacion_id', r.publicacion_id, 'proyecto_id', r.proyecto_id, 'entregable_id', r.entregable_id),
    'proyecto', (select jsonb_build_object('codigo', p.codigo, 'cliente', c.nombre, 'pausas', coalesce(p.config->'pausas', '[]'::jsonb)) from core.proyecto p left join core.cliente c on c.id = p.cliente_id where p.id = r.proyecto_id),
    'entregable', (select jsonb_build_object('codigo', e.codigo, 'titulo', e.titulo) from entregables.entregable e where e.id = r.entregable_id),
    'version', (select jsonb_build_object('id', v.id, 'numero', v.numero, 'etiqueta', v.etiqueta, 'hash', v.hash, 'congelado_en', v.congelado_en) from entregables.version v where v.id = r.version_id),
    'version_final', (select jsonb_build_object('id', v.id, 'numero', v.numero, 'etiqueta', v.etiqueta, 'hash', v.hash, 'congelado_en', v.congelado_en) from entregables.version v where v.id = r.version_final_id),
    'documento', (select entregables.para_cliente(v.contenido, con_citas) from entregables.version v where v.id = r.version_id),
    'documento_final', (select entregables.para_cliente(v.contenido, coalesce((select pu.con_citas from entregables.publicacion pu where pu.version_id = v.id), con_citas)) from entregables.version v where v.id = r.version_final_id),
    'integrantes', coalesce((select jsonb_agg(jsonb_build_object(
        'perfil_id', va.perfil_id, 'nombre', pf.nombre, 'estado', va.estado, 'enviada_en', va.enviada_en, 'confirmada_en', va.confirmada_en, 'yo', va.perfil_id = auth.uid(),
        'veredictos', case when va.estado in ('enviada','confirmada') or va.perfil_id = auth.uid() then va.veredictos else '{}'::jsonb end)
        order by array_position(r.integrantes, va.perfil_id))
      from entregables.validacion va join core.perfil pf on pf.id = va.perfil_id where va.ronda_id = r.id), '[]'::jsonb),
    'notas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', n.id, 'perfil_id', n.perfil_id, 'autor', pf.nombre, 'mia', n.perfil_id = auth.uid(), 'seccion', n.seccion_codigo, 'ancla_id', n.ancla_id,
        'ancla_texto', n.ancla_texto, 'version', (select v.etiqueta from entregables.version v where v.id = n.version_id), 'version_id', n.version_id, 'tipo', n.tipo, 'texto', n.texto,
        'estado', n.estado, 'respuesta', n.respuesta, 'respondida_en', n.respondida_en, 'creada_en', n.creada_en, 'publicada_en', n.publicada_en) order by n.creada_en)
      from entregables.nota n join core.perfil pf on pf.id = n.perfil_id
     where n.ronda_id = r.id and (n.estado <> 'borrador' or n.perfil_id = auth.uid())), '[]'::jsonb),
    'consolidado', entregables.consolidado(r.id),
    'historia', coalesce((select jsonb_agg(jsonb_build_object('en', ev.en, 'accion', ev.accion, 'actor', pf.nombre, 'detalle', ev.detalle - 'ronda' - 'numero') order by ev.en, ev.id)
      from auditoria.evento ev left join core.perfil pf on pf.id = ev.actor
     where ev.proyecto_id = r.proyecto_id and ev.objeto = 'ronda' and ev.objeto_id = r.id::text and ev.accion <> 'ronda_nota_responder' and ev.accion not like '%descargar%'), '[]'::jsonb),
    'yo', jsonb_build_object('equipo', equipo, 'integrante', integrante, 'reciente', core.autenticado_hace(30),
       'puede_editar', integrante and r.estado = 'abierta' and exists (select 1 from entregables.validacion va where va.ronda_id = r.id and va.perfil_id = auth.uid() and va.estado in ('pendiente','borrador')),
       'puede_confirmar', integrante and r.estado = 'en_confirmacion' and exists (select 1 from entregables.validacion va where va.ronda_id = r.id and va.perfil_id = auth.uid() and va.estado = 'enviada'))
  ) into res;
  return res;
end $$;

create or replace function portal.mis_rondas(p_proyecto uuid)
returns table (id uuid, numero int, titulo text, etiqueta text, estado text, resultado text, plazo date, secciones int, integrantes int, enviadas int, mi_estado text, cerrada_en timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, r.numero, e.titulo, v.etiqueta, r.estado, r.resultado, r.plazo, cardinality(r.secciones), cardinality(r.integrantes),
         (select count(*)::int from entregables.validacion va where va.ronda_id = r.id and va.estado in ('enviada','confirmada')),
         (select va.estado from entregables.validacion va where va.ronda_id = r.id and va.perfil_id = auth.uid()),
         r.cerrada_en
    from entregables.ronda r
    join entregables.entregable e on e.id = r.entregable_id
    join entregables.version v on v.id = coalesce(r.version_final_id, r.version_id)
   where r.proyecto_id = p_proyecto and r.estado <> 'cancelada'
     and (core.roles_cliente_en(p_proyecto) && array['comite','enlace']
          or ('lector' = any(core.roles_cliente_en(p_proyecto)) and r.estado = 'cerrada' and r.resultado = 'validada'))
   order by r.abierta_en desc
$$;

create or replace function portal.veredicto_guardar(p_ronda uuid, p_seccion text, p_veredicto text) returns void
language plpgsql security definer set search_path = '' as $$
declare r entregables.ronda; va entregables.validacion;
begin
  select * into r from entregables.ronda where id = p_ronda;
  select * into va from entregables.validacion where ronda_id = p_ronda and perfil_id = auth.uid() for update;
  if r.id is null or va.id is null or not ('comite' = any(core.roles_cliente_en(r.proyecto_id))) then raise exception 'No integras el comité de esta ronda'; end if;
  if r.estado <> 'abierta' or va.estado not in ('pendiente','borrador') then raise exception 'Ya enviaste tu validación: lo enviado no se edita'; end if;
  if not p_seccion = any(r.secciones) then raise exception 'La sección no está en esta ronda'; end if;
  if p_veredicto is null or p_veredicto = '' then
    update entregables.validacion set veredictos = veredictos - p_seccion, estado = 'borrador' where id = va.id;
  elsif p_veredicto in ('valida','ajustes','no_valida') then
    update entregables.validacion set veredictos = veredictos || jsonb_build_object(p_seccion, p_veredicto), estado = 'borrador' where id = va.id;
  else raise exception 'Veredicto no válido'; end if;
end $$;

create or replace function portal.nota_guardar(p_ronda uuid, p_seccion text, p_ancla_id text, p_ancla_texto text, p_tipo text, p_texto text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r entregables.ronda; va entregables.validacion; nid uuid;
begin
  select * into r from entregables.ronda where id = p_ronda;
  select * into va from entregables.validacion where ronda_id = p_ronda and perfil_id = auth.uid();
  if r.id is null or va.id is null or not ('comite' = any(core.roles_cliente_en(r.proyecto_id))) then raise exception 'No integras el comité de esta ronda'; end if;
  if r.estado <> 'abierta' or va.estado not in ('pendiente','borrador') then raise exception 'Ya enviaste tu validación: lo enviado no se edita'; end if;
  if not p_seccion = any(r.secciones) then raise exception 'La sección no está en esta ronda'; end if;
  if length(btrim(coalesce(p_texto, ''))) < 2 then raise exception 'Escribe la nota'; end if;
  insert into entregables.nota (ronda_id, proyecto_id, perfil_id, seccion_codigo, ancla_id, ancla_texto, version_id, tipo, texto)
  values (r.id, r.proyecto_id, auth.uid(), p_seccion, nullif(left(p_ancla_id, 80), ''), nullif(left(p_ancla_texto, 300), ''), r.version_id,
          case when p_tipo = 'consulta' then 'consulta' else 'escrita' end, btrim(left(p_texto, 3000)))
  returning id into nid;
  update entregables.validacion set estado = 'borrador' where id = va.id and estado = 'pendiente';
  return nid;
end $$;

create or replace function portal.nota_borrar(p_nota uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from entregables.nota where id = p_nota and perfil_id = auth.uid() and estado = 'borrador';
  if not found then raise exception 'Solo se borran tus notas en borrador'; end if;
end $$;

create or replace function portal.validacion_enviar(p_ronda uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r entregables.ronda; va entregables.validacion; falta text; sin_nota text;
begin
  select * into r from entregables.ronda where id = p_ronda for update;
  select * into va from entregables.validacion where ronda_id = p_ronda and perfil_id = auth.uid() for update;
  if r.id is null or va.id is null or not ('comite' = any(core.roles_cliente_en(r.proyecto_id))) then raise exception 'No integras el comité de esta ronda'; end if;
  if r.estado <> 'abierta' or va.estado not in ('pendiente','borrador') then raise exception 'Ya enviaste tu validación'; end if;
  select string_agg(s, ', ') into falta from unnest(r.secciones) s where not va.veredictos ? s;
  if falta is not null then raise exception 'Falta el veredicto de la(s) sección(es) %', falta; end if;
  select string_agg(s, ', ') into sin_nota from unnest(r.secciones) s
   where va.veredictos->>s in ('ajustes','no_valida')
     and not exists (select 1 from entregables.nota n where n.ronda_id = r.id and n.perfil_id = auth.uid() and n.seccion_codigo = s);
  if sin_nota is not null then raise exception 'Un ajuste sin nota no deja enviar: anota la(s) sección(es) %', sin_nota; end if;
  update entregables.validacion set estado = 'enviada', enviada_en = now(), huella = (select hash from entregables.version where id = r.version_id) where id = va.id;
  update entregables.nota set estado = 'por_revisar', publicada_en = now() where ronda_id = r.id and perfil_id = auth.uid() and estado = 'borrador';
  perform entregables.actividad(r, 'ronda_enviar', jsonb_build_object('veredictos', va.veredictos));
  if not exists (select 1 from entregables.validacion where ronda_id = r.id and estado in ('pendiente','borrador')) then
    update entregables.ronda set estado = 'en_revision_ucab' where id = r.id;
    perform entregables.actividad(r, 'ronda_todas_enviaron', '{}'::jsonb);
  end if;
end $$;

-- «Confirmo»: exige sesión reciente (constancia de aceptación; no es firma electrónica certificada).
create or replace function portal.validacion_confirmar(p_ronda uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r entregables.ronda; va entregables.validacion;
begin
  select * into r from entregables.ronda where id = p_ronda for update;
  select * into va from entregables.validacion where ronda_id = p_ronda and perfil_id = auth.uid() for update;
  if r.id is null or va.id is null or not ('comite' = any(core.roles_cliente_en(r.proyecto_id))) then raise exception 'No integras el comité de esta ronda'; end if;
  if r.estado <> 'en_confirmacion' or va.estado <> 'enviada' then raise exception 'No hay nada que confirmar'; end if;
  if not core.autenticado_hace(30) then raise exception 'Para confirmar, vuelve a entrar con el enlace de tu correo'; end if;
  update entregables.validacion set estado = 'confirmada', confirmada_en = now() where id = va.id;
  update entregables.nota set estado = 'confirmada' where ronda_id = r.id and perfil_id = auth.uid() and estado = 'se_incorpora';
  perform entregables.actividad(r, 'ronda_confirmar', jsonb_build_object('version', (select etiqueta from entregables.version where id = r.version_final_id)));
  if not exists (select 1 from entregables.validacion where ronda_id = r.id and estado <> 'confirmada') then
    update entregables.ronda set estado = 'cerrada', resultado = 'validada', cerrada_en = now() where id = r.id;
    perform entregables.actividad(r, 'ronda_cerrar', jsonb_build_object('resultado', 'validada'));
  end if;
end $$;

-- El lector ve un entregable solo cuando su versión quedó validada; el comité y la enlace lo ven desde que se publica.
create or replace function portal.ve_publicacion(p_publicacion uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from entregables.publicacion pu where pu.id = p_publicacion and pu.retirada_en is null
     and (core.roles_cliente_en(pu.proyecto_id) && array['comite','enlace']
          or ('lector' = any(core.roles_cliente_en(pu.proyecto_id)) and entregables.publicacion_validada(pu.id))))
$$;

create or replace function portal.mis_entregables(p_proyecto uuid)
returns table (publicacion_id uuid, codigo text, titulo text, etiqueta text, publicada_en timestamptz, recibe_observaciones boolean,
               secciones int, validadas int, observaciones int, atendidas int)
language sql stable security definer set search_path = '' as $$
  select pu.id, e.codigo, e.titulo, v.etiqueta, pu.publicada_en, pu.recibe_observaciones,
         jsonb_array_length(v.contenido->'secciones'),
         case when entregables.version_validada(v.id) then jsonb_array_length(v.contenido->'secciones')
              else (select count(distinct o.seccion_codigo)::int from entregables.observacion o where o.publicacion_id = pu.id and o.tipo = 'valida') end,
         (select count(*)::int from entregables.observacion o where o.publicacion_id = pu.id and o.tipo = 'observa'),
         (select count(*)::int from entregables.observacion o where o.publicacion_id = pu.id and o.tipo = 'observa' and o.estado <> 'abierta')
    from entregables.publicacion pu
    join entregables.version v on v.id = pu.version_id
    join entregables.entregable e on e.id = v.entregable_id
   where pu.proyecto_id = p_proyecto and portal.ve_publicacion(pu.id)
   order by pu.publicada_en desc
$$;

create or replace function portal.entregable_publicado(p_publicacion uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare pu entregables.publicacion; doc jsonb; r jsonb; roles text[];
begin
  select * into pu from entregables.publicacion where id = p_publicacion and retirada_en is null;
  if pu.id is null or not portal.ve_publicacion(pu.id) then raise exception 'Sin acceso a este documento'; end if;
  roles := core.roles_cliente_en(pu.proyecto_id);
  select entregables.para_cliente(v.contenido, pu.con_citas) || jsonb_build_object('etiqueta', v.etiqueta, 'congelado_en', v.congelado_en, 'hash', v.hash) into doc
    from entregables.version v where v.id = pu.version_id;
  select jsonb_build_object(
    'documento', doc,
    'validada', entregables.publicacion_validada(pu.id),
    'docx', pu.permite_docx and roles && array['enlace','comite'] and entregables.publicacion_validada(pu.id),
    'rondas', coalesce((select jsonb_agg(jsonb_build_object('id', ro.id, 'numero', ro.numero, 'estado', ro.estado, 'resultado', ro.resultado) order by ro.abierta_en desc)
        from entregables.ronda ro where (ro.version_id = pu.version_id or ro.version_final_id = pu.version_id) and ro.estado <> 'cancelada'
         and (roles && array['comite','enlace'] or (ro.estado = 'cerrada' and ro.resultado = 'validada'))), '[]'::jsonb)
  ) into r;
  return r;
end $$;

grant execute on all functions in schema portal to authenticated, service_role;

-- Paquete para Presidencia (acta + entregable validado) en Word: enlace y comité, solo con la ronda cerrada como validada. Queda en la bitácora.
create or replace function portal.descargar_paquete(p_ronda uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r entregables.ronda; nid bigint; quien text;
begin
  select * into r from entregables.ronda where id = p_ronda;
  if r.id is null or not (core.roles_cliente_en(r.proyecto_id) && array['enlace','comite']) then raise exception 'Sin acceso a esta descarga'; end if;
  if not (r.estado = 'cerrada' and r.resultado = 'validada') then raise exception 'El paquete está disponible cuando la ronda cierra validada'; end if;
  insert into entregables.descarga (proyecto_id, version_id, publicacion_id, perfil_id, formato, origen)
  values (r.proyecto_id, r.version_final_id, (select id from entregables.publicacion where version_id = r.version_final_id), auth.uid(), 'docx', 'portal') returning id into nid;
  select nombre into quien from core.perfil where id = auth.uid();
  perform entregables.actividad(r, 'portal_descargar_paquete', jsonb_build_object('descarga', nid));
  return jsonb_build_object('descarga_id', nid, 'descargado_por', quien);
end $$;
grant execute on function portal.descargar_paquete(uuid) to authenticated, service_role;
