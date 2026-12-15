-- Guardia de publicación y descarga en Word (D9).
-- 1) La publicación guarda el resultado de la guardia con la que salió y si permite descargar el Word.
-- 2) Lo que ve el cliente se arma en un solo lugar (entregables.para_cliente): sin notas internas y, si van citas,
--    atribuidas según la regla del proyecto, nunca con código de entrevista ni minuto.
-- 3) Cada descarga queda en una bitácora (entregables.descarga) y su id va impreso en el pie del archivo.

alter table entregables.publicacion
  add column if not exists guardia jsonb,
  add column if not exists permite_docx boolean not null default false;

-- ───────────────────────── vista del cliente ─────────────────────────
create or replace function entregables.para_cliente(p_doc jsonb, p_con_citas boolean) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_set(p_doc, '{secciones}', coalesce((
    select jsonb_agg(jsonb_set(s, '{bloques}', coalesce((
             select jsonb_agg(case when b->>'tipo' = 'hallazgo' then jsonb_set(b, '{citas}',
                      case when p_con_citas then coalesce((
                        select jsonb_agg(jsonb_build_object('texto', c->>'texto',
                                 'fuente', coalesce(c->>'cliente', case when c->>'fuente' ~* '[A-Z]{2,6}-E[0-9]' then 'Persona entrevistada' else c->>'fuente' end))
                                 order by k)
                          from jsonb_array_elements(coalesce(b->'citas', '[]'::jsonb)) with ordinality as z(c, k)), '[]'::jsonb)
                      else '[]'::jsonb end)
                    else b end order by i)
               from jsonb_array_elements(s->'bloques') with ordinality as x(b, i)
              where b->>'tipo' <> 'nota_interna'), '[]'::jsonb)) order by j)
      from jsonb_array_elements(p_doc->'secciones') with ordinality as y(s, j)), '[]'::jsonb))
$$;

-- Una publicación está validada cuando el comité validó todas sus secciones y no quedan observaciones abiertas.
create or replace function entregables.publicacion_validada(p_publicacion uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select bool_and(exists (select 1 from entregables.observacion o where o.publicacion_id = pu.id and o.tipo = 'valida' and o.seccion_codigo = s->>'codigo'))
           and jsonb_array_length(v.contenido->'secciones') > 0
           and not exists (select 1 from entregables.observacion o where o.publicacion_id = pu.id and o.tipo = 'observa' and o.estado = 'abierta')
      from entregables.publicacion pu
      join entregables.version v on v.id = pu.version_id
      cross join lateral jsonb_array_elements(v.contenido->'secciones') s
     where pu.id = p_publicacion
     group by pu.id, v.contenido), false)
$$;
grant execute on function entregables.para_cliente(jsonb, boolean), entregables.publicacion_validada(uuid) to authenticated, service_role;

-- ───────────────────────── bitácora de descargas ─────────────────────────
create table if not exists entregables.descarga (
  id bigint generated always as identity primary key,
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  version_id uuid not null references entregables.version(id) on delete cascade,
  publicacion_id uuid references entregables.publicacion(id) on delete set null,
  perfil_id uuid not null default auth.uid() references core.perfil(id),
  formato text not null check (formato in ('docx','pdf')),
  origen text not null check (origen in ('equipo','portal')),
  en timestamptz not null default now()
);
create index if not exists descarga_proyecto on entregables.descarga (proyecto_id, en desc);
alter table entregables.descarga enable row level security;
drop policy if exists desc_sel on entregables.descarga;
drop policy if exists desc_ins on entregables.descarga;
create policy desc_sel on entregables.descarga for select using (core.lee_evidencia(proyecto_id));
-- El equipo registra sus propias descargas; las del cliente las registra portal.descargar_docx.
create policy desc_ins on entregables.descarga for insert with check (core.lee_evidencia(proyecto_id) and perfil_id = auth.uid() and origen = 'equipo');
grant select, insert on entregables.descarga to authenticated;
grant all on entregables.descarga to service_role;

-- ───────────────────────── portal ─────────────────────────
create or replace function portal.entregable_publicado(p_publicacion uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare pu entregables.publicacion; doc jsonb; r jsonb; roles text[];
begin
  select * into pu from entregables.publicacion where id = p_publicacion and retirada_en is null;
  if pu.id is null or not portal.ve_informe(pu.proyecto_id) then raise exception 'Sin acceso a este documento'; end if;
  roles := core.roles_cliente_en(pu.proyecto_id);
  select entregables.para_cliente(v.contenido, pu.con_citas) || jsonb_build_object('etiqueta', v.etiqueta, 'congelado_en', v.congelado_en, 'hash', v.hash) into doc
    from entregables.version v where v.id = pu.version_id;
  select jsonb_build_object(
    'documento', doc,
    'recibe_observaciones', pu.recibe_observaciones,
    'puedo_observar', pu.recibe_observaciones and 'comite' = any(roles),
    'docx', pu.permite_docx and roles && array['enlace','comite'] and entregables.publicacion_validada(pu.id),
    'observaciones', coalesce((select jsonb_agg(jsonb_build_object(
        'id', o.id, 'seccion', o.seccion_codigo, 'tipo', o.tipo, 'texto', o.texto, 'autor', pf.nombre, 'mia', o.autor_id = auth.uid(),
        'creado_en', o.creado_en, 'estado', o.estado, 'respuesta', o.respuesta, 'respondida_en', o.respondida_en) order by o.creado_en)
      from entregables.observacion o join core.perfil pf on pf.id = o.autor_id where o.publicacion_id = pu.id), '[]'::jsonb)
  ) into r;
  return r;
end $$;

-- Descarga en Word para la enlace y el comité: solo si el PM la activó y la versión está validada. Queda en la bitácora.
create or replace function portal.descargar_docx(p_publicacion uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare pu entregables.publicacion; v entregables.version; nid bigint; quien text; validada timestamptz;
begin
  select * into pu from entregables.publicacion where id = p_publicacion and retirada_en is null;
  if pu.id is null or not (core.roles_cliente_en(pu.proyecto_id) && array['enlace','comite']) then raise exception 'Sin acceso a esta descarga'; end if;
  if not pu.permite_docx then raise exception 'La descarga en Word no está activada para esta versión'; end if;
  if not entregables.publicacion_validada(pu.id) then raise exception 'La descarga en Word se habilita cuando el comité valida todas las secciones'; end if;
  select * into v from entregables.version where id = pu.version_id;
  insert into entregables.descarga (proyecto_id, version_id, publicacion_id, perfil_id, formato, origen)
  values (pu.proyecto_id, v.id, pu.id, auth.uid(), 'docx', 'portal') returning id into nid;
  select nombre into quien from core.perfil where id = auth.uid();
  select max(creado_en) into validada from entregables.observacion where publicacion_id = pu.id and tipo = 'valida';
  perform auditoria.registrar(pu.proyecto_id, 'portal_descargar_docx', 'version', v.id::text, jsonb_build_object('descarga', nid, 'etiqueta', v.etiqueta));
  return jsonb_build_object(
    'descarga_id', nid, 'descargado_por', quien, 'validada_en', validada,
    'documento', entregables.para_cliente(v.contenido, pu.con_citas) || jsonb_build_object('etiqueta', v.etiqueta, 'congelado_en', v.congelado_en, 'hash', v.hash));
end $$;
grant execute on function portal.descargar_docx(uuid) to authenticated, service_role;
