-- M13 · Mesas de trabajo y registro de decisiones (primera entrega).
-- Una mesa tiene su guion de vistas (jsonb ordenado) y sus decisiones, acuerdos, acciones y pendientes.
-- R-ME-01: una decisión acordada no cambia ningún escenario hasta que el PM la «aplica», que crea una versión nueva
-- (copia del escenario elegido) con referencia a la decisión.

create table entregables.mesa (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  numero int not null,
  codigo text not null,
  titulo text not null check (length(btrim(titulo)) between 3 and 200),
  objetivo text check (length(objetivo) <= 2000),
  fecha timestamptz,
  lugar text check (length(lugar) <= 200),
  hito_id uuid references core.hito(id) on delete set null,
  estado text not null default 'preparacion' check (estado in ('preparacion','lista','en_curso','cerrada')),
  guion jsonb not null default '[]' check (jsonb_typeof(guion) = 'array'),
  minuta text check (length(minuta) <= 20000),
  cerrada_en timestamptz,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (proyecto_id, codigo)
);
create trigger mesa_tocar before update on entregables.mesa for each row execute function core.tocar();

create or replace function entregables.numerar_mesa() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.numero := core.siguiente_numero(new.proyecto_id, 'mesa');
  new.codigo := 'M-' || new.numero;
  return new;
end $$;
create trigger mesa_numerar before insert on entregables.mesa for each row execute function entregables.numerar_mesa();

create table entregables.decision (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  numero int not null,
  codigo text not null,
  mesa_id uuid references entregables.mesa(id) on delete set null,
  clase text not null default 'decision' check (clase in ('decision','acuerdo','accion','pendiente')),
  tema text check (length(tema) <= 200),
  pregunta text not null check (length(btrim(pregunta)) between 5 and 1000),
  contexto text check (length(contexto) <= 4000),
  opciones jsonb not null default '[]' check (jsonb_typeof(opciones) = 'array'),   -- [{texto, pros, contras, escenario_id}]
  recomendacion text check (length(recomendacion) <= 2000),                          -- del equipo, con su criterio
  opcion_elegida int,
  resultado text check (length(resultado) <= 2000),                                 -- lo decidido
  criterio_comite text check (length(criterio_comite) <= 2000),
  estado text not null default 'abierta' check (estado in ('abierta','acordada','aplazada','escala','descartada','cumplida')),
  responsable text check (length(responsable) <= 200),                               -- acciones: rol responsable
  vence date,
  sensible boolean not null default false,                                           -- R-ME-02: impacto en dotación
  registrado_en_mesa boolean not null default false,
  escenario_aplicado uuid references org.escenario(id) on delete set null,
  aplicada_en timestamptz,
  aplicada_por uuid,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (proyecto_id, codigo)
);
create index on entregables.decision (proyecto_id, estado);
create index on entregables.decision (mesa_id);
create trigger decision_tocar before update on entregables.decision for each row execute function core.tocar();

create or replace function entregables.numerar_decision() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cod text;
begin
  select codigo into cod from core.proyecto where id = new.proyecto_id;
  new.numero := core.siguiente_numero(new.proyecto_id, 'decision');
  new.codigo := 'D-' || cod || '-' || lpad(new.numero::text, 3, '0');
  return new;
end $$;
create trigger decision_numerar before insert on entregables.decision for each row execute function entregables.numerar_decision();

-- Hallazgos que motivan cada decisión (así la mesa discute evidencia, no preferencias).
create table entregables.decision_hallazgo (
  decision_id uuid not null references entregables.decision(id) on delete cascade,
  hallazgo_id uuid not null references evidencia.hallazgo(id) on delete cascade,
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  primary key (decision_id, hallazgo_id)
);

-- Versión de escenario creada al aplicar una decisión.
alter table org.escenario add column origen_decision uuid references entregables.decision(id) on delete set null;

alter table entregables.mesa enable row level security;
alter table entregables.decision enable row level security;
alter table entregables.decision_hallazgo enable row level security;
create policy mesa_sel on entregables.mesa for select using (core.es_miembro(proyecto_id));
create policy mesa_ins on entregables.mesa for insert with check (core.lee_evidencia(proyecto_id));
create policy mesa_upd on entregables.mesa for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy mesa_del on entregables.mesa for delete using (core.es_pm(proyecto_id));
create policy dec_sel on entregables.decision for select using (core.es_miembro(proyecto_id));
create policy dec_ins on entregables.decision for insert with check (core.lee_evidencia(proyecto_id));
create policy dec_upd on entregables.decision for update using (core.lee_evidencia(proyecto_id)) with check (core.lee_evidencia(proyecto_id));
create policy dec_del on entregables.decision for delete using (core.es_pm(proyecto_id));
create policy dh_sel on entregables.decision_hallazgo for select using (core.lee_evidencia(proyecto_id));
create policy dh_ins on entregables.decision_hallazgo for insert with check (core.lee_evidencia(proyecto_id));
create policy dh_del on entregables.decision_hallazgo for delete using (core.lee_evidencia(proyecto_id));
grant select, insert, update, delete on entregables.mesa, entregables.decision, entregables.decision_hallazgo to authenticated;
grant all on entregables.mesa, entregables.decision, entregables.decision_hallazgo to service_role;

-- La aplicación de una decisión solo la hace el PM (vía aplicar_decision), no un update directo.
create or replace function entregables.proteger_aplicacion() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.escenario_aplicado is distinct from old.escenario_aplicado or new.aplicada_en is distinct from old.aplicada_en)
     and coalesce(current_setting('entregables.aplicando', true), '') <> 'si' then
    raise exception 'La aplicación de una decisión se registra con «Aplicar»';
  end if;
  return new;
end $$;
create trigger decision_aplicacion before update on entregables.decision for each row execute function entregables.proteger_aplicacion();

-- R-ME-01: «Aplicar» crea una versión nueva del escenario (copia de la base) que cita la decisión.
create or replace function entregables.aplicar_decision(p_decision uuid, p_base uuid)
returns uuid language plpgsql set search_path = '' as $$
declare d entregables.decision; b org.escenario; nuevo uuid;
begin
  select * into d from entregables.decision where id = p_decision;
  if d.id is null then raise exception 'La decisión no existe o no tienes acceso'; end if;
  if not core.es_pm(d.proyecto_id) then raise exception 'Aplicar una decisión lo hace el PM' using errcode = '42501'; end if;
  if d.clase <> 'decision' or d.estado <> 'acordada' then raise exception 'Solo se aplica una decisión acordada'; end if;
  if d.escenario_aplicado is not null then raise exception 'Esta decisión ya se aplicó'; end if;
  select * into b from org.escenario where id = p_base and proyecto_id = d.proyecto_id;
  if b.id is null then raise exception 'Elige el escenario sobre el que se aplica'; end if;
  nuevo := org.escenario_crear(d.proyecto_id, left(b.nombre || ' · aplica ' || d.codigo, 120),
    'Versión con la decisión ' || d.codigo || ': ' || coalesce(d.resultado, d.pregunta), b.id);
  update org.escenario set origen_decision = d.id where id = nuevo;
  perform set_config('entregables.aplicando', 'si', true);
  update entregables.decision set escenario_aplicado = nuevo, aplicada_en = now(), aplicada_por = auth.uid() where id = d.id;
  perform set_config('entregables.aplicando', '', true);
  return nuevo;
end $$;
revoke execute on function entregables.aplicar_decision(uuid, uuid) from public, anon;
grant execute on function entregables.aplicar_decision(uuid, uuid) to authenticated;
