-- F4 · Escenarios de estructura (M6/M13).
-- Decisión (15-dic-2026, Gabriel): la estructura actual sigue en org.unidad sin cambios; cada escenario propuesto es una
-- copia aparte (org.escenario_unidad) que se edita y se compara con el actual o con otro escenario por `ref`
-- (identidad estable: el id de org.unidad para lo que viene del actual; uno nuevo para lo que se crea).
-- Cada cambio deja su motivo en org.escenario_cambio. Congelado o descartado = no admite cambios.

create table org.escenario (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  numero int not null,
  codigo text not null,
  nombre text not null check (length(btrim(nombre)) between 2 and 120),
  descripcion text check (length(descripcion) <= 2000),
  base_id uuid references org.escenario(id) on delete set null,   -- null = copiado del actual
  estado text not null default 'borrador' check (estado in ('borrador','en_revision','congelado','descartado')),
  congelado_en timestamptz,
  congelado_por uuid,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (proyecto_id, codigo)
);
create trigger escenario_tocar before update on org.escenario for each row execute function core.tocar();

create table org.escenario_unidad (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  escenario_id uuid not null references org.escenario(id) on delete cascade,
  ref uuid not null,
  padre_id uuid,
  nombre text not null check (length(btrim(nombre)) between 2 and 200),
  codigo text check (codigo ~ '^[A-Z0-9-]{1,16}$'),
  tipo text,
  activa boolean not null default true,
  nota text check (length(nota) <= 1000),
  orden int not null default 0,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (escenario_id, ref),
  unique (escenario_id, id),
  foreign key (escenario_id, padre_id) references org.escenario_unidad (escenario_id, id) on delete set null (padre_id),
  check (padre_id is null or padre_id <> id)
);
create index on org.escenario_unidad (escenario_id, padre_id);
create unique index escenario_unidad_codigo on org.escenario_unidad (escenario_id, codigo) where codigo is not null;
create trigger escenario_unidad_tocar before update on org.escenario_unidad for each row execute function core.tocar();

create table org.escenario_cambio (
  id bigint generated always as identity primary key,
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  escenario_id uuid not null references org.escenario(id) on delete cascade,
  ref uuid not null,                       -- unidad afectada
  accion text not null check (accion in ('crea','renombra','cambia_tipo','mueve','fusiona','elimina')),
  nombre text not null,                    -- nombre de la unidad al momento del cambio
  detalle jsonb not null default '{}',     -- antes/después; en «fusiona», destino_ref y destino
  nota text check (length(nota) <= 1000),
  por uuid default auth.uid(),
  en timestamptz not null default now()
);
create index on org.escenario_cambio (escenario_id, en);

-- Un escenario congelado o descartado no admite cambios en sus unidades ni en su registro.
create or replace function org.escenario_abierto() returns trigger
language plpgsql set search_path = '' as $$
declare e text; esc uuid := coalesce(new.escenario_id, old.escenario_id);
begin
  select x.estado into e from org.escenario x where x.id = esc;
  if e in ('congelado','descartado') then
    raise exception 'El escenario está %: no admite cambios', e;
  end if;
  return coalesce(new, old);
end $$;
create trigger escenario_unidad_abierto before insert or update or delete on org.escenario_unidad for each row execute function org.escenario_abierto();
create trigger escenario_cambio_abierto before insert on org.escenario_cambio for each row execute function org.escenario_abierto();

-- El superior es del mismo escenario (lo asegura la FK compuesta) y no forma ciclos.
create or replace function org.escenario_validar_padre() returns trigger
language plpgsql set search_path = '' as $$
declare cur uuid := new.padre_id; n int := 0;
begin
  while cur is not null and n < 60 loop
    if cur = new.id then raise exception 'Esa unidad superior formaría un ciclo en la estructura'; end if;
    select u.padre_id into cur from org.escenario_unidad u where u.id = cur;
    n := n + 1;
  end loop;
  return new;
end $$;
create trigger escenario_unidad_padre before update of padre_id on org.escenario_unidad for each row execute function org.escenario_validar_padre();

alter table org.escenario enable row level security;
alter table org.escenario_unidad enable row level security;
alter table org.escenario_cambio enable row level security;
create policy esc_sel on org.escenario for select using (core.es_miembro(proyecto_id));
create policy esc_ins on org.escenario for insert with check (core.lee_evidencia(proyecto_id));
create policy esc_upd on org.escenario for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy esc_del on org.escenario for delete using (core.es_pm(proyecto_id));
create policy escu_sel on org.escenario_unidad for select using (core.es_miembro(proyecto_id));
create policy escu_ins on org.escenario_unidad for insert with check (core.lee_evidencia(proyecto_id));
create policy escu_upd on org.escenario_unidad for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy escu_del on org.escenario_unidad for delete using (core.lee_evidencia(proyecto_id));
create policy escc_sel on org.escenario_cambio for select using (core.es_miembro(proyecto_id));
create policy escc_ins on org.escenario_cambio for insert with check (core.lee_evidencia(proyecto_id));
grant select, insert, update, delete on org.escenario, org.escenario_unidad to authenticated;
grant select, insert on org.escenario_cambio to authenticated;
grant all on org.escenario, org.escenario_unidad, org.escenario_cambio to service_role;

-- ───────────────────────── funciones (corren con los permisos de quien llama: la RLS aplica) ─────────────────────────

-- Crea un escenario copiando el actual (p_base null) u otro escenario, con la misma jerarquía y los mismos `ref`.
-- Security definer: copiar 200+ filas evaluando la RLS fila por fila (y con estadísticas vacías) tardaba más que el límite;
-- el permiso se verifica al entrar (lee_evidencia del proyecto y base del mismo proyecto).
create or replace function org.escenario_crear(p_proyecto uuid, p_nombre text, p_descripcion text, p_base uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare esc uuid; n int; letra text;
begin
  if not core.lee_evidencia(p_proyecto) then raise exception 'Tu rol no permite crear escenarios' using errcode = '42501'; end if;
  if p_base is not null and not exists (select 1 from org.escenario x where x.id = p_base and x.proyecto_id = p_proyecto) then
    raise exception 'El escenario base no es de este proyecto';
  end if;
  n := core.siguiente_numero(p_proyecto, 'escenario');
  letra := case when n <= 26 then chr(64 + n) else n::text end;
  insert into org.escenario (proyecto_id, numero, codigo, nombre, descripcion, base_id)
  values (p_proyecto, n, 'PROP-' || letra, btrim(p_nombre), nullif(btrim(coalesce(p_descripcion, '')), ''), p_base)
  returning id into esc;
  if p_base is null then
    insert into org.escenario_unidad (proyecto_id, escenario_id, ref, nombre, codigo, tipo, activa, orden)
    select p_proyecto, esc, u.id, u.nombre, u.codigo, u.tipo, u.activa, u.orden from org.unidad u where u.proyecto_id = p_proyecto;
    update org.escenario_unidad h set padre_id = p.id
    from org.unidad u join org.escenario_unidad p on p.escenario_id = esc and p.ref = u.padre_id
    where h.escenario_id = esc and u.id = h.ref and u.padre_id is not null;
  else
    insert into org.escenario_unidad (proyecto_id, escenario_id, ref, nombre, codigo, tipo, activa, orden, nota)
    select p_proyecto, esc, b.ref, b.nombre, b.codigo, b.tipo, b.activa, b.orden, b.nota from org.escenario_unidad b where b.escenario_id = p_base;
    update org.escenario_unidad h set padre_id = p.id
    from org.escenario_unidad b
    join org.escenario_unidad bp on bp.id = b.padre_id
    join org.escenario_unidad p on p.escenario_id = esc and p.ref = bp.ref
    where b.escenario_id = p_base and h.escenario_id = esc and h.ref = b.ref;
  end if;
  return esc;
end $$;

-- Renombra o cambia código y tipo de una unidad del escenario; deja el antes y el después en el registro.
create or replace function org.escenario_editar(p_unidad uuid, p_nombre text, p_codigo text, p_tipo text, p_nota text)
returns void language plpgsql set search_path = '' as $$
declare u org.escenario_unidad;
begin
  select * into u from org.escenario_unidad where id = p_unidad;
  if u.id is null then raise exception 'La unidad no existe o no tienes acceso'; end if;
  update org.escenario_unidad set nombre = btrim(p_nombre), codigo = nullif(btrim(upper(coalesce(p_codigo, ''))), ''), tipo = nullif(p_tipo, ''),
    nota = coalesce(nullif(btrim(coalesce(p_nota, '')), ''), nota)
  where id = p_unidad;
  if btrim(p_nombre) is distinct from u.nombre or nullif(btrim(upper(coalesce(p_codigo, ''))), '') is distinct from u.codigo then
    insert into org.escenario_cambio (proyecto_id, escenario_id, ref, accion, nombre, detalle, nota)
    values (u.proyecto_id, u.escenario_id, u.ref, 'renombra', btrim(p_nombre),
      jsonb_build_object('antes', u.nombre, 'despues', btrim(p_nombre), 'codigo_antes', u.codigo, 'codigo_despues', nullif(btrim(upper(coalesce(p_codigo, ''))), '')), nullif(btrim(coalesce(p_nota, '')), ''));
  end if;
  if nullif(p_tipo, '') is distinct from u.tipo then
    insert into org.escenario_cambio (proyecto_id, escenario_id, ref, accion, nombre, detalle, nota)
    values (u.proyecto_id, u.escenario_id, u.ref, 'cambia_tipo', btrim(p_nombre), jsonb_build_object('antes', u.tipo, 'despues', nullif(p_tipo, '')), nullif(btrim(coalesce(p_nota, '')), ''));
  end if;
end $$;

-- Mueve una unidad (con todo lo que cuelga de ella) bajo otro superior del mismo escenario.
create or replace function org.escenario_mover(p_unidad uuid, p_padre uuid, p_nota text)
returns void language plpgsql set search_path = '' as $$
declare u org.escenario_unidad; antes text; despues text;
begin
  select * into u from org.escenario_unidad where id = p_unidad;
  if u.id is null then raise exception 'La unidad no existe o no tienes acceso'; end if;
  if p_padre is not distinct from u.padre_id then return; end if;
  select nombre into antes from org.escenario_unidad where id = u.padre_id;
  select nombre into despues from org.escenario_unidad where id = p_padre and escenario_id = u.escenario_id;
  if p_padre is not null and despues is null then raise exception 'La unidad superior no es de este escenario'; end if;
  update org.escenario_unidad set padre_id = p_padre, nota = coalesce(nullif(btrim(coalesce(p_nota, '')), ''), nota) where id = p_unidad;
  insert into org.escenario_cambio (proyecto_id, escenario_id, ref, accion, nombre, detalle, nota)
  values (u.proyecto_id, u.escenario_id, u.ref, 'mueve', u.nombre, jsonb_build_object('antes', antes, 'despues', despues), nullif(btrim(coalesce(p_nota, '')), ''));
end $$;

-- Crea una unidad nueva bajo un superior (o en la raíz).
create or replace function org.escenario_crear_unidad(p_escenario uuid, p_padre uuid, p_nombre text, p_codigo text, p_tipo text, p_nota text)
returns uuid language plpgsql set search_path = '' as $$
declare e org.escenario; nueva uuid; r uuid := gen_random_uuid();
begin
  select * into e from org.escenario where id = p_escenario;
  if e.id is null then raise exception 'El escenario no existe o no tienes acceso'; end if;
  if p_padre is not null and not exists (select 1 from org.escenario_unidad where id = p_padre and escenario_id = p_escenario) then
    raise exception 'La unidad superior no es de este escenario';
  end if;
  insert into org.escenario_unidad (proyecto_id, escenario_id, ref, padre_id, nombre, codigo, tipo, nota)
  values (e.proyecto_id, p_escenario, r, p_padre, btrim(p_nombre), nullif(btrim(upper(coalesce(p_codigo, ''))), ''), nullif(p_tipo, ''), nullif(btrim(coalesce(p_nota, '')), ''))
  returning id into nueva;
  insert into org.escenario_cambio (proyecto_id, escenario_id, ref, accion, nombre, detalle, nota)
  values (e.proyecto_id, p_escenario, r, 'crea', btrim(p_nombre), jsonb_build_object('superior', (select nombre from org.escenario_unidad where id = p_padre), 'tipo', nullif(p_tipo, '')), nullif(btrim(coalesce(p_nota, '')), ''));
  return nueva;
end $$;

-- Fusiona una unidad en otra: sus dependientes pasan a la de destino y la de origen deja de existir en el escenario.
create or replace function org.escenario_fusionar(p_origen uuid, p_destino uuid, p_nota text)
returns void language plpgsql set search_path = '' as $$
declare o org.escenario_unidad; d org.escenario_unidad; cur uuid; n int := 0;
begin
  select * into o from org.escenario_unidad where id = p_origen;
  select * into d from org.escenario_unidad where id = p_destino;
  if o.id is null or d.id is null or o.escenario_id <> d.escenario_id then raise exception 'Las dos unidades deben ser del mismo escenario'; end if;
  if o.id = d.id then raise exception 'Una unidad no se fusiona consigo misma'; end if;
  -- el destino no puede colgar de la unidad que se fusiona
  cur := d.padre_id;
  while cur is not null and n < 60 loop
    if cur = o.id then raise exception 'La unidad de destino depende de la que se fusiona: muévela antes'; end if;
    select padre_id into cur from org.escenario_unidad where id = cur; n := n + 1;
  end loop;
  update org.escenario_unidad set padre_id = d.id where padre_id = o.id;
  insert into org.escenario_cambio (proyecto_id, escenario_id, ref, accion, nombre, detalle, nota)
  values (o.proyecto_id, o.escenario_id, o.ref, 'fusiona', o.nombre, jsonb_build_object('destino_ref', d.ref, 'destino', d.nombre), nullif(btrim(coalesce(p_nota, '')), ''));
  delete from org.escenario_unidad where id = o.id;
end $$;

-- Elimina una unidad del escenario; lo que dependía de ella sube a su superior.
create or replace function org.escenario_eliminar(p_unidad uuid, p_nota text)
returns void language plpgsql set search_path = '' as $$
declare u org.escenario_unidad; n int;
begin
  select * into u from org.escenario_unidad where id = p_unidad;
  if u.id is null then raise exception 'La unidad no existe o no tienes acceso'; end if;
  select count(*) into n from org.escenario_unidad where padre_id = u.id;
  update org.escenario_unidad set padre_id = u.padre_id where padre_id = u.id;
  insert into org.escenario_cambio (proyecto_id, escenario_id, ref, accion, nombre, detalle, nota)
  values (u.proyecto_id, u.escenario_id, u.ref, 'elimina', u.nombre,
    jsonb_build_object('superior', (select nombre from org.escenario_unidad where id = u.padre_id), 'dependientes', n), nullif(btrim(coalesce(p_nota, '')), ''));
  delete from org.escenario_unidad where id = u.id;
end $$;

-- Estado del escenario. Congelar, descartar y reabrir: solo socio o PM.
create or replace function org.escenario_estado(p_escenario uuid, p_estado text)
returns void language plpgsql set search_path = '' as $$
declare e org.escenario;
begin
  select * into e from org.escenario where id = p_escenario;
  if e.id is null then raise exception 'El escenario no existe o no tienes acceso'; end if;
  if p_estado not in ('borrador','en_revision','congelado','descartado') then raise exception 'Estado no válido'; end if;
  if (p_estado in ('congelado','descartado') or e.estado in ('congelado','descartado')) and not core.es_pm(e.proyecto_id) then
    raise exception 'Congelar, descartar o reabrir un escenario lo decide el PM' using errcode = '42501';
  end if;
  update org.escenario set estado = p_estado,
    congelado_en = case when p_estado = 'congelado' then now() else null end,
    congelado_por = case when p_estado = 'congelado' then auth.uid() else null end
  where id = p_escenario;
end $$;

revoke execute on function org.escenario_crear(uuid, text, text, uuid), org.escenario_editar(uuid, text, text, text, text), org.escenario_mover(uuid, uuid, text),
  org.escenario_crear_unidad(uuid, uuid, text, text, text, text), org.escenario_fusionar(uuid, uuid, text), org.escenario_eliminar(uuid, text), org.escenario_estado(uuid, text) from public, anon;
grant execute on function org.escenario_crear(uuid, text, text, uuid), org.escenario_editar(uuid, text, text, text, text), org.escenario_mover(uuid, uuid, text),
  org.escenario_crear_unidad(uuid, uuid, text, text, text, text), org.escenario_fusionar(uuid, uuid, text), org.escenario_eliminar(uuid, text), org.escenario_estado(uuid, text) to authenticated;
