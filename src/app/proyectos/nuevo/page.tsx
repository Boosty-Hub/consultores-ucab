import Link from "next/link";
import type { ReactNode } from "react";
import { Aviso } from "@/components/Aviso";
import { Shell } from "@/components/shell/Shell";
import { supa } from "@/lib/supabase/server";
import { requerirSocio } from "@/lib/sesion";
import { ATRIBUCION_CITAS, DIMENSIONES, TIPOS_PROYECTO } from "@/lib/datos";
import { crearProyecto } from "./actions";

function Bloque({ n, titulo, nota, children }: { n: number; titulo: string; nota?: string; children: ReactNode }) {
  return (
    <section className="card grid gap-4 p-5 md:grid-cols-[220px_minmax(0,1fr)]">
      <div>
        <div className="flex items-center gap-2"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent">{n}</span><h2 className="font-display font-semibold">{titulo}</h2></div>
        {nota && <p className="mt-1.5 text-xs text-muted">{nota}</p>}
      </div>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}

function Campo({ id, label, children }: { id?: string; label: string; children: ReactNode }) {
  return <div className="flex flex-col gap-1.5"><label htmlFor={id} className="text-sm font-medium">{label}</label>{children}</div>;
}

export default async function NuevoProyecto({ searchParams }: PageProps<"/proyectos/nuevo">) {
  await requerirSocio();
  const sp = await searchParams;
  const s = await supa();
  const [{ data: clientes }, { data: proyectos }, { data: equipo }] = await Promise.all([
    s.schema("core").from("cliente").select("id, nombre").order("nombre"),
    s.schema("core").from("proyecto").select("id, codigo, nombre").order("codigo"),
    s.schema("core").from("perfil").select("id, nombre, activo, tipo").eq("tipo", "equipo").eq("activo", true).order("nombre"),
  ]);

  return (
    <>
      <Shell>
      <div className="flex w-full max-w-5xl flex-col gap-5">
        <div>
          <Link href="/proyectos" className="text-xs text-muted">Proyectos /</Link>
          <h1 className="font-display text-2xl font-semibold">Nuevo proyecto</h1>
          <p className="text-sm text-muted">Crea el proyecto con su calendario. Alcance, reglas de discurso, áreas, checklist y guiones se completan después en sus pestañas o se copian de otro proyecto.</p>
        </div>
        <Aviso error={sp.error} />
        <form action={crearProyecto} className="flex flex-col gap-5">
          <Bloque n={1} titulo="Cliente">
            <Campo id="cliente_id" label="Cliente">
              <select id="cliente_id" name="cliente_id" className="input" defaultValue={clientes?.length ? "" : "nuevo"}>
                <option value="">Elige…</option>
                {(clientes ?? []).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                <option value="nuevo">— Cliente nuevo —</option>
              </select>
            </Campo>
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo id="cliente_nombre" label="Nombre del cliente nuevo"><input id="cliente_nombre" name="cliente_nombre" className="input" placeholder="Solo si es cliente nuevo" /></Campo>
              <Campo id="cliente_sector" label="Sector"><input id="cliente_sector" name="cliente_sector" className="input" placeholder="Banca, retail, servicios…" /></Campo>
            </div>
          </Bloque>

          <Bloque n={2} titulo="Proyecto" nota="El código se usa en todo: entrevistas (CÓD-E01), hallazgos (CÓD-H-001) y rutas. No cambia después.">
            <div className="grid gap-3 sm:grid-cols-[140px_minmax(0,1fr)]">
              <Campo id="codigo" label="Código"><input id="codigo" name="codigo" required maxLength={8} pattern="[A-Za-z0-9]{2,8}" className="input font-mono uppercase" placeholder="ABC" /></Campo>
              <Campo id="nombre" label="Nombre"><input id="nombre" name="nombre" required className="input" placeholder="Optimización del modelo organizativo" /></Campo>
            </div>
            <Campo id="objetivo" label="Objetivo"><textarea id="objetivo" name="objetivo" rows={2} className="input" /></Campo>
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1 text-sm font-medium">Tipo de proyecto</legend>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {Object.entries(TIPOS_PROYECTO).map(([k, v]) => <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" name="tipo" value={k} /> <span className="font-mono text-xs text-accent">{k}</span> {v}</label>)}
              </div>
            </fieldset>
          </Bloque>

          <Bloque n={3} titulo="Análisis" nota="Las dimensiones ordenan hallazgos, guiones y la minuta de la IA. La atribución define cómo se citan las entrevistas en lo que sale del equipo.">
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1 text-sm font-medium">Dimensiones</legend>
              <div className="grid gap-1.5 sm:grid-cols-3">
                {Object.entries(DIMENSIONES).map(([k, v]) => <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" name="dimensiones" value={k} defaultChecked /> {v}</label>)}
              </div>
              <input name="dimensiones_extra" className="input mt-1" placeholder="Dimensiones propias, separadas por coma (p. ej. Cultura, Experiencia del cliente)" aria-label="Dimensiones propias" />
            </fieldset>
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1 text-sm font-medium">Atribución de citas</legend>
              {Object.entries(ATRIBUCION_CITAS).map(([k, v]) => (
                <label key={k} className="flex items-center gap-2 text-sm"><input type="radio" name="atribucion" value={k} defaultChecked={k === "nivel"} /> {v.label} <span className="text-xs text-muted">{v.ejemplo}</span></label>
              ))}
            </fieldset>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="ia" defaultChecked /> IA habilitada (minutas con Claude). Se puede apagar si el cliente no lo autoriza.</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="ocultar_nombres" defaultChecked /> Ocultar en pantalla los nombres de personas (entrevistados y equipo). Solo afecta lo que se ve; se puede cambiar en la ficha.</label>
          </Bloque>

          <Bloque n={4} titulo="Calendario" nota="Con las fases y pausas se generan las semanas numeradas. Si no cargas fases, se crea una sola con las fechas del proyecto.">
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo id="inicio" label="Inicio del proyecto"><input id="inicio" name="inicio" type="date" required className="input" /></Campo>
              <Campo id="fin" label="Fin previsto"><input id="fin" name="fin" type="date" required className="input" /></Campo>
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">Fases (opcional)</span>
              {[1, 2, 3].map((i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_150px_150px]">
                  <input name={`fase_nombre_${i}`} className="input" placeholder={`Fase ${i} · nombre`} aria-label={`Nombre de la fase ${i}`} />
                  <input name={`fase_inicio_${i}`} type="date" className="input" aria-label={`Inicio de la fase ${i}`} />
                  <input name={`fase_fin_${i}`} type="date" className="input" aria-label={`Fin de la fase ${i}`} />
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">Pausas (opcional)</span>
              {[1, 2].map((i) => (
                <div key={i} className="grid grid-cols-2 gap-2 sm:w-2/3">
                  <input name={`pausa_desde_${i}`} type="date" className="input" aria-label={`Pausa ${i} desde`} />
                  <input name={`pausa_hasta_${i}`} type="date" className="input" aria-label={`Pausa ${i} hasta`} />
                </div>
              ))}
            </div>
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_150px]">
              <input name="entregable_titulo" className="input" placeholder="Primer entregable (p. ej. Informe diagnóstico)" aria-label="Primer entregable" />
              <input name="entregable_fecha" type="date" className="input" aria-label="Fecha del primer entregable" />
            </div>
          </Bloque>

          <Bloque n={5} titulo="Equipo y plantillas" nota="Copiar de otro proyecto trae el checklist documental, los guiones (como borrador), las preguntas guía o las reglas de discurso para ajustarlos.">
            <Campo id="pm_id" label="PM del proyecto">
              <select id="pm_id" name="pm_id" className="input" defaultValue="">
                <option value="">Asignar después</option>
                {(equipo ?? []).map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}
              </select>
            </Campo>
            <Campo id="origen_id" label="Copiar plantillas de">
              <select id="origen_id" name="origen_id" className="input" defaultValue="">
                <option value="">No copiar (empezar en blanco)</option>
                {(proyectos ?? []).map((p) => <option key={p.id} value={p.id}>{p.codigo} · {p.nombre}</option>)}
              </select>
            </Campo>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {[["checklist", "Checklist documental"], ["guiones", "Guiones de entrevista"], ["preguntas_guia", "Preguntas guía"], ["reglas", "Reglas de discurso y vocabulario vetado"], ["catalogos", "Catálogos (tipos de unidad, niveles, bandas, criterios…)"], ["configuracion", "Configuración: dimensiones, citas, nombres y reglas de cruce (si faltan)"]].map(([k, l]) => (
                <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" name="copiar" value={k} defaultChecked={k !== "reglas"} /> {l}</label>
              ))}
            </div>
          </Bloque>

          <div className="flex justify-end gap-2">
            <Link href="/proyectos" className="btn-ghost">Cancelar</Link>
            <button className="btn" type="submit">Crear proyecto</button>
          </div>
        </form>
      </div></Shell>
    </>
  );
}
