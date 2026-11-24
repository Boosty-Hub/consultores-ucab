-- Un hallazgo propuesto por la IA no se valida mientras tenga una cita de entrevista sin verificar contra la transcripción.
create or replace function evidencia.exigir_citas_verificadas() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.estado = 'validado' and old.estado is distinct from 'validado' and new.origen = 'ia'
     and exists (select 1 from evidencia.hallazgo_fuente f where f.hallazgo_id = new.id and f.tipo = 'entrevista' and not f.cita_verificada) then
    raise exception 'Este hallazgo viene de la IA y tiene citas sin verificar: corrígelas contra la transcripción antes de validarlo';
  end if;
  return new;
end $$;
create trigger hallazgo_citas_ia before update on evidencia.hallazgo
  for each row execute function evidencia.exigir_citas_verificadas();
