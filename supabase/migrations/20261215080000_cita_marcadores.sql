-- La cita se puede crear desde el lector de la transcripción, que muestra los nombres ocultos ([Persona], [Consultor]).
-- La comprobación contra la transcripción salta esos marcadores (y [...]) como si fueran «…»: el resto debe estar tal cual.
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
  for tramo in select evidencia.normalizar(x) from regexp_split_to_table(new.cita_textual, '\.\.\.|…|\[[^]]*\]') x loop
    if length(tramo) >= 8 then
      n := n + 1;
      if position(tramo in ctx) = 0 then ok := false; end if;
    end if;
  end loop;
  new.cita_verificada := ok and n > 0;
  return new;
end $$;
