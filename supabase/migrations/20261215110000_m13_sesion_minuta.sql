-- M13 · segunda entrega: ramas de sesión (hipótesis en vivo) y minuta que el comité confirma en el portal (R-ME-03).

-- ───────────── ramas de sesión ─────────────
-- Una rama es un escenario marcado «borrador de sesión»: nace de otro escenario durante una mesa, se edita igual
-- (mismas funciones y registro de cambios) y no entra al tablero. El PM la promueve a escenario (PROP-x) o la descarta.
alter table org.escenario
  add column mesa_id uuid references entregables.mesa(id) on delete set null,
  add column rama boolean not null default false;
create index on org.escenario (mesa_id) where mesa_id is not null;

-- Copia las unidades de un escenario a otro y rearma los superiores por ref. Uso interno (sin grant).
create or replace function org.escenario_copiar(p_proyecto uuid, p_esc uuid, p_base uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into org.escenario_unidad (proyecto_id, escenario_id, ref, nombre, codigo, tipo, activa, orden, nota)
  select p_proyecto, p_esc, b.ref, b.nombre, b.codigo, b.tipo, b.activa, b.orden, b.nota from org.escenario_unidad b where b.escenario_id = p_base;
  update org.escenario_unidad h set padre_id = p.id
  from org.escenario_unidad b
  join org.escenario_unidad bp on bp.id = b.padre_id
  join org.escenario_unidad p on p.escenario_id = p_esc and p.ref = bp.ref
  where b.escenario_id = p_base and h.escenario_id = p_esc and h.ref = b.ref;
end $$;
revoke execute on function org.escenario_copiar(uuid, uuid, uuid) from public, anon, authenticated;

create or replace function org.escenario_rama(p_mesa uuid, p_base uuid, p_nombre text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m entregables.mesa; b org.escenario; esc uuid; n int;
begin
  select * into m from entregables.mesa where id = p_mesa;
  if m.id is null or not core.lee_evidencia(m.proyecto_id) then raise exception 'Tu rol no permite crear hipótesis' using errcode = '42501'; end if;
  if m.estado = 'cerrada' then raise exception 'La mesa está cerrada: ya no admite hipótesis'; end if;
  select * into b from org.escenario where id = p_base and proyecto_id = m.proyecto_id;
  if b.id is null then raise exception 'Elige el escenario de partida'; end if;
  n := core.siguiente_numero(m.proyecto_id, 'rama');
  insert into org.escenario (proyecto_id, numero, codigo, nombre, descripcion, base_id, mesa_id, rama)
  values (m.proyecto_id, n, 'HS-' || n, left(coalesce(nullif(btrim(coalesce(p_nombre, '')), ''), 'Hipótesis sobre ' || b.codigo), 120),
          'Borrador de sesión de la mesa ' || m.codigo || ', a partir de ' || b.codigo || '.', b.id, m.id, true)
  returning id into esc;
  perform org.escenario_copiar(m.proyecto_id, esc, b.id);
  return esc;
end $$;

-- El PM convierte la hipótesis en escenario propuesto: toma el siguiente código PROP-x y entra al tablero.
create or replace function org.escenario_promover(p_esc uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare e org.escenario; n int; cod text;
begin
  select * into e from org.escenario where id = p_esc;
  if e.id is null then raise exception 'El escenario no existe'; end if;
  if not core.es_pm(e.proyecto_id) then raise exception 'Convertir una hipótesis en escenario lo decide el PM' using errcode = '42501'; end if;
  if not e.rama then raise exception 'Ya es un escenario'; end if;
  if e.estado = 'descartado' then raise exception 'La hipótesis está descartada'; end if;
  n := core.siguiente_numero(e.proyecto_id, 'escenario');
  cod := 'PROP-' || case when n <= 26 then chr(64 + n) else n::text end;
  update org.escenario set rama = false, numero = n, codigo = cod,
    descripcion = left(coalesce(descripcion || ' ', '') || 'Promovida a escenario desde la hipótesis ' || e.codigo || '.', 2000)
  where id = e.id;
  return cod;
end $$;

revoke execute on function org.escenario_rama(uuid, uuid, text), org.escenario_promover(uuid) from public, anon;
grant execute on function org.escenario_rama(uuid, uuid, text), org.escenario_promover(uuid) to authenticated;

-- ───────────── minuta al comité ─────────────
alter table entregables.mesa
  add column minuta_publicada_en timestamptz,
  add column minuta_publicada_por uuid,
  add column plazo_confirmacion date;

create table entregables.minuta_confirmacion (
  mesa_id uuid not null references entregables.mesa(id) on delete cascade,
  perfil_id uuid not null references core.perfil(id) on delete cascade,
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  veredicto text not null check (veredicto in ('valida','ajustes','no_valida')),
  comentario text check (length(comentario) <= 3000),
  en timestamptz not null default now(),
  primary key (mesa_id, perfil_id)
);
alter table entregables.minuta_confirmacion enable row level security;
-- El equipo lee; el comité escribe solo con portal.minuta_confirmar (sin políticas de escritura).
create policy mc_sel on entregables.minuta_confirmacion for select using (core.es_miembro(proyecto_id));
grant select on entregables.minuta_confirmacion to authenticated;
grant all on entregables.minuta_confirmacion to service_role;

-- Publicada la minuta, la mesa queda fija (minuta y estado) salvo que el PM la retire sin respuestas.
create or replace function entregables.proteger_minuta() returns trigger
language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('entregables.publicando', true), '') = 'si' then return new; end if;
  if new.minuta_publicada_en is distinct from old.minuta_publicada_en or new.plazo_confirmacion is distinct from old.plazo_confirmacion then
    raise exception 'La minuta se publica o se retira con su botón';
  end if;
  if old.minuta_publicada_en is not null and (new.minuta is distinct from old.minuta or new.estado is distinct from old.estado) then
    raise exception 'La minuta ya se publicó al comité: no se edita ni se reabre la mesa';
  end if;
  return new;
end $$;
create trigger mesa_minuta before update on entregables.mesa for each row execute function entregables.proteger_minuta();

create or replace function entregables.publicar_minuta(p_mesa uuid, p_plazo date) returns void
language plpgsql set search_path = '' as $$
declare m entregables.mesa;
begin
  select * into m from entregables.mesa where id = p_mesa;
  if m.id is null then raise exception 'La mesa no existe o no tienes acceso'; end if;
  if not core.es_pm(m.proyecto_id) then raise exception 'La minuta la publica el PM, tras revisarla' using errcode = '42501'; end if;
  if m.estado <> 'cerrada' or length(btrim(coalesce(m.minuta, ''))) < 10 then raise exception 'Cierra la mesa con su minuta antes de publicarla'; end if;
  if m.minuta_publicada_en is not null then raise exception 'La minuta ya está publicada'; end if;
  if p_plazo is null or p_plazo < (now() at time zone 'America/Caracas')::date then raise exception 'El plazo de confirmación no puede quedar en el pasado'; end if;
  perform set_config('entregables.publicando', 'si', true);
  update entregables.mesa set minuta_publicada_en = now(), minuta_publicada_por = auth.uid(), plazo_confirmacion = p_plazo where id = m.id;
  perform set_config('entregables.publicando', '', true);
end $$;

create or replace function entregables.retirar_minuta(p_mesa uuid) returns void
language plpgsql set search_path = '' as $$
declare m entregables.mesa;
begin
  select * into m from entregables.mesa where id = p_mesa;
  if m.id is null then raise exception 'La mesa no existe o no tienes acceso'; end if;
  if not core.es_pm(m.proyecto_id) then raise exception 'Retirar la minuta lo decide el PM' using errcode = '42501'; end if;
  if m.minuta_publicada_en is null then raise exception 'La minuta no está publicada'; end if;
  if exists (select 1 from entregables.minuta_confirmacion c where c.mesa_id = m.id) then raise exception 'El comité ya respondió: la minuta no se retira'; end if;
  perform set_config('entregables.publicando', 'si', true);
  update entregables.mesa set minuta_publicada_en = null, minuta_publicada_por = null, plazo_confirmacion = null where id = m.id;
  perform set_config('entregables.publicando', '', true);
end $$;
revoke execute on function entregables.publicar_minuta(uuid, date), entregables.retirar_minuta(uuid) from public, anon;
grant execute on function entregables.publicar_minuta(uuid, date), entregables.retirar_minuta(uuid) to authenticated;

-- ───────────── portal ─────────────
create or replace function portal.mis_mesas(p_proyecto uuid)
returns table (id uuid, codigo text, titulo text, fecha timestamptz, publicada_en timestamptz, plazo date, confirmaciones int, mi_veredicto text)
language sql stable security definer set search_path = '' as $$
  select m.id, m.codigo, m.titulo, m.fecha, m.minuta_publicada_en, m.plazo_confirmacion,
         (select count(*)::int from entregables.minuta_confirmacion c where c.mesa_id = m.id),
         (select c.veredicto from entregables.minuta_confirmacion c where c.mesa_id = m.id and c.perfil_id = auth.uid())
    from entregables.mesa m
   where m.proyecto_id = p_proyecto and m.minuta_publicada_en is not null
     and core.roles_cliente_en(p_proyecto) && array['comite','enlace']
   order by m.fecha nulls last, m.numero
$$;

-- La minuta y lo registrado en la mesa, como lo ve el cliente: sin hallazgos, sin recomendación interna ni notas;
-- lo sensible (impacto en dotación, R-ME-02) solo para el comité.
create or replace function portal.mesa_minuta(p_mesa uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m entregables.mesa; roles text[]; comite boolean;
begin
  select * into m from entregables.mesa where id = p_mesa;
  if m.id is null or m.minuta_publicada_en is null then raise exception 'Minuta no disponible'; end if;
  roles := core.roles_cliente_en(m.proyecto_id);
  if not roles && array['comite','enlace'] then raise exception 'Sin acceso a esta minuta'; end if;
  comite := 'comite' = any(roles);
  return jsonb_build_object(
    'mesa', jsonb_build_object('id', m.id, 'codigo', m.codigo, 'titulo', m.titulo, 'objetivo', m.objetivo, 'fecha', m.fecha, 'lugar', m.lugar,
       'minuta', m.minuta, 'publicada_en', m.minuta_publicada_en, 'plazo', m.plazo_confirmacion),
    'decisiones', coalesce((select jsonb_agg(jsonb_build_object('codigo', d.codigo, 'clase', d.clase, 'tema', d.tema, 'pregunta', d.pregunta,
         'opciones', (select coalesce(jsonb_agg(o->>'texto'), '[]'::jsonb) from jsonb_array_elements(d.opciones) o),
         'opcion_elegida', d.opcion_elegida, 'resultado', d.resultado, 'criterio_comite', d.criterio_comite, 'estado', d.estado,
         'responsable', d.responsable, 'vence', d.vence) order by d.numero)
       from entregables.decision d where d.mesa_id = m.id and d.estado <> 'descartada' and (comite or not d.sensible)), '[]'::jsonb),
    'confirmaciones', coalesce((select jsonb_agg(jsonb_build_object('nombre', pf.nombre, 'veredicto', c.veredicto, 'comentario', c.comentario, 'en', c.en, 'yo', c.perfil_id = auth.uid()) order by c.en)
       from entregables.minuta_confirmacion c join core.perfil pf on pf.id = c.perfil_id where c.mesa_id = m.id), '[]'::jsonb),
    'yo', jsonb_build_object('comite', comite, 'reciente', core.autenticado_hace(30),
       'respondio', exists (select 1 from entregables.minuta_confirmacion c where c.mesa_id = m.id and c.perfil_id = auth.uid()))
  );
end $$;

-- «Confirmo» (valida · valida con ajustes · no valida). Lo enviado no se edita. Exige sesión reciente, como la validación.
create or replace function portal.minuta_confirmar(p_mesa uuid, p_veredicto text, p_comentario text) returns void
language plpgsql security definer set search_path = '' as $$
declare m entregables.mesa;
begin
  select * into m from entregables.mesa where id = p_mesa;
  if m.id is null or m.minuta_publicada_en is null then raise exception 'Minuta no disponible'; end if;
  if not ('comite' = any(core.roles_cliente_en(m.proyecto_id))) then raise exception 'Solo el comité confirma la minuta'; end if;
  if p_veredicto not in ('valida','ajustes','no_valida') then raise exception 'Elige si validas la minuta'; end if;
  if p_veredicto <> 'valida' and length(btrim(coalesce(p_comentario, ''))) < 5 then raise exception 'Cuéntanos qué ajustar: el comentario es obligatorio si no validas tal cual'; end if;
  if exists (select 1 from entregables.minuta_confirmacion c where c.mesa_id = m.id and c.perfil_id = auth.uid()) then raise exception 'Ya respondiste: lo enviado no se edita'; end if;
  if not core.autenticado_hace(30) then raise exception 'Para confirmar, vuelve a entrar con el enlace de tu correo'; end if;
  insert into entregables.minuta_confirmacion (mesa_id, perfil_id, proyecto_id, veredicto, comentario)
  values (m.id, auth.uid(), m.proyecto_id, p_veredicto, nullif(btrim(left(coalesce(p_comentario, ''), 3000)), ''));
  perform auditoria.registrar(m.proyecto_id, 'minuta_confirmar', 'mesa', m.id::text, jsonb_build_object('mesa', m.codigo, 'veredicto', p_veredicto));
end $$;
revoke execute on function portal.mis_mesas(uuid), portal.mesa_minuta(uuid), portal.minuta_confirmar(uuid, text, text) from public, anon;
grant execute on function portal.mis_mesas(uuid), portal.mesa_minuta(uuid), portal.minuta_confirmar(uuid, text, text) to authenticated;
