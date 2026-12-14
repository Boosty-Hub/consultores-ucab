-- F1 · Resumen general de entrevistas: síntesis transversal (con IA) de las minutas de un proyecto.
-- Cada generación es una versión nueva; la vigente es la última que no está en error ni reemplazada.

create table evidencia.sintesis (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references core.proyecto(id) on delete cascade,
  version int not null,
  estado text not null default 'procesando' check (estado in ('procesando','borrador','error','revisada','reemplazada')),
  contenido jsonb not null default '{}'::jsonb,
  verificacion jsonb not null default '{}'::jsonb,
  -- Entrevistas (código y versión de minuta) que entraron en la síntesis, para saber si quedó desactualizada.
  insumos jsonb not null default '[]'::jsonb,
  modelo text,
  error text,
  revisada_por uuid,
  revisada_en timestamptz,
  creado_por uuid default auth.uid(),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (proyecto_id, version)
);

alter table evidencia.sintesis enable row level security;
create policy sin_sel on evidencia.sintesis for select using (core.lee_evidencia(proyecto_id));
create policy sin_ins on evidencia.sintesis for insert with check (core.lee_evidencia(proyecto_id));
create policy sin_upd on evidencia.sintesis for update using (core.lee_evidencia(proyecto_id));

create trigger sin_tocar before update on evidencia.sintesis for each row execute function core.tocar();

grant select, insert, update on evidencia.sintesis to authenticated;
grant all on evidencia.sintesis to service_role;
