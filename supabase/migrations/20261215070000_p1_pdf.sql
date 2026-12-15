-- PDF con marca por descarga (spec-portal §4.4). El archivo se arma en el servidor desde la versión congelada; la base
-- decide quién puede bajarlo, registra la descarga y entrega el id que va impreso en el pie.

-- Fecha en que la versión quedó validada (ronda cerrada como validada), o null.
create or replace function entregables.validada_en(p_version uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select max(cerrada_en) from entregables.ronda where version_final_id = p_version and estado = 'cerrada' and resultado = 'validada'
$$;
grant execute on function entregables.validada_en(uuid) to authenticated, service_role;

-- PDF de un entregable publicado: quien lo ve en el portal (comité y enlace siempre; lector, si está validado).
create or replace function portal.descargar_pdf(p_publicacion uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare pu entregables.publicacion; v entregables.version; nid bigint; quien text;
begin
  select * into pu from entregables.publicacion where id = p_publicacion and retirada_en is null;
  if pu.id is null or not portal.ve_publicacion(pu.id) then raise exception 'Sin acceso a esta descarga'; end if;
  select * into v from entregables.version where id = pu.version_id;
  insert into entregables.descarga (proyecto_id, version_id, publicacion_id, perfil_id, formato, origen)
  values (pu.proyecto_id, v.id, pu.id, auth.uid(), 'pdf', 'portal') returning id into nid;
  select nombre into quien from core.perfil where id = auth.uid();
  perform auditoria.registrar(pu.proyecto_id, 'portal_descargar_pdf', 'version', v.id::text, jsonb_build_object('descarga', nid, 'etiqueta', v.etiqueta));
  return jsonb_build_object(
    'descarga_id', nid, 'descargado_por', quien,
    'validada', entregables.publicacion_validada(pu.id), 'validada_en', entregables.validada_en(v.id),
    'documento', entregables.para_cliente(v.contenido, pu.con_citas) || jsonb_build_object('etiqueta', v.etiqueta, 'congelado_en', v.congelado_en, 'hash', v.hash));
end $$;

-- Acta (o paquete para Presidencia) en PDF: quien puede ver la ronda; el paquete, solo con la ronda cerrada como validada.
create or replace function portal.descargar_acta_pdf(p_ronda uuid, p_paquete boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r entregables.ronda; roles text[]; nid bigint; quien text;
begin
  select * into r from entregables.ronda where id = p_ronda;
  if r.id is null or r.estado = 'cancelada' then raise exception 'Ronda no encontrada'; end if;
  roles := core.roles_cliente_en(r.proyecto_id);
  if not ((auth.uid() = any(r.integrantes) and 'comite' = any(roles)) or 'enlace' = any(roles) or ('lector' = any(roles) and r.estado = 'cerrada' and r.resultado = 'validada')) then
    raise exception 'Sin acceso a esta descarga';
  end if;
  if p_paquete and not (r.estado = 'cerrada' and r.resultado = 'validada') then raise exception 'El paquete está disponible cuando la ronda cierra validada'; end if;
  insert into entregables.descarga (proyecto_id, version_id, publicacion_id, perfil_id, formato, origen)
  values (r.proyecto_id, coalesce(r.version_final_id, r.version_id), r.publicacion_id, auth.uid(), 'pdf', 'portal') returning id into nid;
  select nombre into quien from core.perfil where id = auth.uid();
  perform entregables.actividad(r, case when p_paquete then 'portal_descargar_paquete' else 'portal_descargar_acta' end, jsonb_build_object('descarga', nid, 'formato', 'pdf'));
  return jsonb_build_object('descarga_id', nid, 'descargado_por', quien);
end $$;
grant execute on function portal.descargar_pdf(uuid), portal.descargar_acta_pdf(uuid, boolean) to authenticated, service_role;
