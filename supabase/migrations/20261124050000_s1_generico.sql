-- S1 · Plataforma genérica: cualquier proyecto se crea y se carga desde la interfaz.
-- Regenerar semanas desde las fases y pausas · copiar plantillas entre proyectos · gestionar el checklist documental.

-- ───────────────────────── checklist documental: alta y baja ─────────────────────────
grant delete on evidencia.requerimiento to authenticated;
-- req_all (for all, es_miembro) ya cubre insert/update; el borrado queda restringido a la PM.
create policy req_del_pm on evidencia.requerimiento as restrictive for delete using (core.es_pm(proyecto_id));

-- ───────────────────────── calendario: semanas desde fases y pausas ─────────────────────────
-- Una semana es pausa si su lunes y su viernes caen dentro de una pausa del proyecto (config.pausas).
-- Conserva agenda y acuerdos de las semanas existentes (se casan por fecha de inicio) y renumera.
create or replace function core.generar_semanas(p_proyecto uuid) returns int
language plpgsql set search_path = '' as $$
declare v_ini date; v_fin date; d date; n int := 0; pausas jsonb; es_pausa boolean; f uuid;
begin
  if not core.es_pm(p_proyecto) then raise exception 'Solo la PM o el socio regeneran el calendario'; end if;
  select min(x.inicio), max(x.fin) into v_ini, v_fin from core.fase x where x.proyecto_id = p_proyecto;
  if v_ini is null then raise exception 'Primero crea al menos una fase'; end if;
  v_ini := v_ini - (extract(isodow from v_ini)::int - 1);
  select coalesce(p.config->'pausas', '[]'::jsonb) into pausas from core.proyecto p where p.id = p_proyecto;
  update core.semana set numero = null where proyecto_id = p_proyecto;
  delete from core.semana where proyecto_id = p_proyecto and (inicio < v_ini or inicio > v_fin) and agenda is null and acuerdos is null;
  d := v_ini;
  while d <= v_fin loop
    es_pausa := exists (select 1 from jsonb_array_elements(pausas) x
                        where d >= (x->>'desde')::date and d + 4 <= (x->>'hasta')::date);
    select x.id into f from core.fase x where x.proyecto_id = p_proyecto and d + 2 between x.inicio and x.fin order by x.orden limit 1;
    if es_pausa then
      insert into core.semana (proyecto_id, fase_id, numero, tipo, inicio, fin) values (p_proyecto, f, null, 'pausa', d, d + 6)
      on conflict (proyecto_id, inicio) do update set tipo = 'pausa', numero = null, fase_id = excluded.fase_id, fin = excluded.fin;
    else
      n := n + 1;
      insert into core.semana (proyecto_id, fase_id, numero, tipo, inicio, fin) values (p_proyecto, f, n, 'trabajo', d, d + 6)
      on conflict (proyecto_id, inicio) do update set tipo = 'trabajo', numero = excluded.numero, fase_id = excluded.fase_id, fin = excluded.fin;
    end if;
    d := d + 7;
  end loop;
  return n;
end $$;

-- ───────────────────────── plantillas: copiar de otro proyecto ─────────────────────────
-- p_que ⊆ {checklist, guiones, preguntas_guia, reglas}. Corre con los permisos de quien llama (RLS):
-- debe poder leer el origen y ser PM/socio del destino.
create or replace function core.copiar_plantillas(p_origen uuid, p_destino uuid, p_que text[]) returns jsonb
language plpgsql set search_path = '' as $$
declare r jsonb := '{}'::jsonb; g record; s record; nuevo_g uuid; nuevo_s uuid; n int;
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

  perform auditoria.registrar(p_destino, 'copiar_plantillas', 'proyecto', p_destino::text, jsonb_build_object('origen', p_origen, 'resultado', r));
  return r;
end $$;

revoke execute on function core.generar_semanas(uuid), core.copiar_plantillas(uuid, uuid, text[]) from public, anon;
grant execute on function core.generar_semanas(uuid), core.copiar_plantillas(uuid, uuid, text[]) to authenticated, service_role;

-- La PM puede editar la ficha de su proyecto (proyecto_upd ya existe); el socio crea clientes y proyectos (ya existe).
-- Un cliente nuevo debe ser visible para el socio que lo crea aunque aún no tenga proyectos: cliente_sel ya incluye es_socio().
