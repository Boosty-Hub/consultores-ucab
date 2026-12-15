-- D11 · La enlace ve en el portal la agenda de entrevistas: fecha, área y estado, sin contenido
-- (ni código, ni nivel, ni consultores, ni minuta). Se apaga por proyecto con config.portal_entrevistas = false.
create or replace function portal.agenda(p_proyecto uuid)
returns table (fecha timestamptz, duracion_min int, area text, estado text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not ('enlace' = any(core.roles_cliente_en(p_proyecto))) then raise exception 'Solo la enlace ve la agenda de entrevistas'; end if;
  if not coalesce((select (p.config->>'portal_entrevistas')::boolean from core.proyecto p where p.id = p_proyecto), true) then return; end if;
  return query
    select e.fecha, e.duracion_min, coalesce(a.nombre, e.area, 'Área por definir'),
           case when e.estado = 'por_agendar' then 'por_agendar' when e.estado = 'agendada' then 'agendada' else 'realizada' end
      from evidencia.entrevista e
      left join core.area a on a.id = e.area_id
     where e.proyecto_id = p_proyecto and e.serie = 'E' and e.estado <> 'cancelada'
     order by e.fecha nulls last, coalesce(a.nombre, e.area);
end $$;
revoke execute on function portal.agenda(uuid) from anon, public;
grant execute on function portal.agenda(uuid) to authenticated, service_role;
