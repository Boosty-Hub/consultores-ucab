import Link from "next/link";
import { Modal } from "@/components/Modal";
import { Aviso } from "@/components/Aviso";
import { Chip, Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { NIVELES, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { crearGuion } from "./actions";

const ESTADO_GUION: Record<string, { label: string; tono: string }> = {
  borrador: { label: "Borrador", tono: "warn" },
  vigente: { label: "Vigente", tono: "ok" },
  retirado: { label: "Retirado", tono: "muted" },
};

export default async function Guiones({ params, searchParams }: PageProps<"/p/[codigo]/guiones">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const puedeEditar = rol !== "coordinacion";
  const s = await supa();
  const [{ data: guiones }, { data: secciones }, { data: preguntas }, { data: ents }] = await Promise.all([
    s.schema("evidencia").from("guion").select("id, codigo, nombre, nivel, version, estado, objetivo").eq("proyecto_id", p.id).order("codigo"),
    s.schema("evidencia").from("guion_seccion").select("id, guion_id").eq("proyecto_id", p.id),
    s.schema("evidencia").from("pregunta").select("id, seccion_id, critica").eq("proyecto_id", p.id),
    s.schema("evidencia").from("entrevista").select("id, guion_id").eq("proyecto_id", p.id),
  ]);
  const ruta = `/p/${p.codigo}/guiones`;

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-col gap-6">
        <Seccion titulo="Guiones de entrevista por nivel" accion={puedeEditar ? (
          <Modal boton="Nuevo guion" titulo="Nuevo guion">
            <form action={crearGuion} className="flex flex-col gap-3">
              <input type="hidden" name="ruta" value={ruta} />
              <input type="hidden" name="proyecto_id" value={p.id} />
              <input type="hidden" name="codigo_proyecto" value={p.codigo} />
              <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-3">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="codigo" className="text-sm font-medium">Código</label>
                  <div className="flex items-center gap-1"><span className="font-mono text-sm text-muted">G-</span><input id="codigo" name="codigo" required maxLength={12} className="input font-mono uppercase" placeholder="VP" /></div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="nombre" className="text-sm font-medium">Nombre</label>
                  <input id="nombre" name="nombre" required className="input" placeholder="Guion para VP de área" />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="nivel" className="text-sm font-medium">Nivel</label>
                <select id="nivel" name="nivel" className="input" defaultValue="vp">
                  {Object.entries(NIVELES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="objetivo" className="text-sm font-medium">Objetivo (opcional)</label>
                <textarea id="objetivo" name="objetivo" rows={2} className="input" />
              </div>
              <button className="btn self-start" type="submit">Crear y editar</button>
            </form>
          </Modal>
        ) : undefined}>
          {!guiones?.length ? (
            <div className="card p-6 text-sm text-muted">
              Todavía no hay guiones. Crea uno por nivel (VP ejecutiva, VP, gerencia…) con sus bloques y preguntas; marca las críticas para medir la cobertura de cada entrevista.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {guiones.map((g) => {
                const secs = (secciones ?? []).filter((x) => x.guion_id === g.id).map((x) => x.id);
                const qs = (preguntas ?? []).filter((q) => secs.includes(q.seccion_id));
                const usos = (ents ?? []).filter((e) => e.guion_id === g.id).length;
                return (
                  <Link key={g.id} href={`${ruta}/${g.id}`} className="card flex flex-col gap-3 p-5 hover:border-accent">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-accent">{g.codigo} · v{g.version}</span>
                      <Chip tono={ESTADO_GUION[g.estado]?.tono}>{ESTADO_GUION[g.estado]?.label}</Chip>
                    </div>
                    <div>
                      <div className="font-display font-semibold">{g.nombre}</div>
                      <div className="text-sm text-muted">{NIVELES[g.nivel] ?? g.nivel}</div>
                    </div>
                    <div className="grid grid-cols-4 gap-2 text-center">
                      {[[secs.length, "bloques"], [qs.length, "preguntas"], [qs.filter((q) => q.critica).length, "críticas"], [usos, "entrevistas"]].map(([v, l]) => (
                        <div key={l as string} className="rounded-lg bg-surface-2 px-1 py-2">
                          <div className="font-display text-lg font-semibold tabular">{v}</div>
                          <div className="text-[11px] text-muted">{l}</div>
                        </div>
                      ))}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </Seccion>

      </div>
    </>
  );
}
