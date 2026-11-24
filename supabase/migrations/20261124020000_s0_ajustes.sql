-- Ajustes F0: inserción de segmentos por quien lee evidencia; vista de nombres del equipo para anonimizar.
create policy seg_ins on evidencia.segmento for insert with check (core.lee_evidencia(proyecto_id));

-- Nombres del equipo de un proyecto (para reemplazarlos en transcripciones). Solo para quien lee evidencia.
create or replace function core.nombres_equipo(p_proyecto uuid) returns table(nombre text)
language sql stable security definer set search_path = '' as $$
  select p.nombre from core.miembro_proyecto mp join core.perfil p on p.id = mp.perfil_id
  where mp.proyecto_id = p_proyecto and core.lee_evidencia(p_proyecto)
  union
  select p.nombre from core.miembro_firma mf join core.perfil p on p.id = mf.perfil_id
  where mf.rol = 'socio_admin' and core.lee_evidencia(p_proyecto)
$$;
grant execute on function core.nombres_equipo(uuid) to authenticated;

-- Anonimización posterior (nombres extra que el consultor marca): actualizar texto de segmentos.
create policy seg_upd on evidencia.segmento for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
