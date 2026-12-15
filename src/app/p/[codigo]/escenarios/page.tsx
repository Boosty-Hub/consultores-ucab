import Link from "next/link";
import { Aviso } from "@/components/Aviso";
import { Modal } from "@/components/Modal";
import { Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { TableroEscenarios } from "@/components/TableroEscenarios";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { tableroEscenarios } from "@/lib/escenarios-tablero";
import { crearEscenario } from "./actions";

export default async function Escenarios({ params, searchParams }: PageProps<"/p/[codigo]/escenarios">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const puedeCrear = rol !== "coordinacion";
  const { datos, todos, actual } = await tableroEscenarios(p, { incluir: (e) => e.estado !== "descartado" || sp.descartados === "1" });
  const visibles = datos.columnas.slice(1);
  const ramas = todos.filter((e) => e.rama && e.estado !== "descartado");
  const { data: mesasR } = ramas.length ? await (await supa()).schema("entregables").from("mesa").select("id, codigo").in("id", ramas.map((e) => e.mesa_id).filter((x): x is string => !!x)) : { data: [] };
  const mesaDe = new Map((mesasR ?? []).map((m) => [m.id as string, m.codigo as string]));
  const base = `/p/${p.codigo}`;
  const ruta = `${base}/escenarios`;
  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex max-w-3xl flex-col gap-1">
          <h2 className="font-display text-lg font-semibold">Escenarios de estructura</h2>
          <p className="text-sm text-muted">
            Cada escenario es una copia de la estructura actual (o de otro escenario) que se edita sin tocar la original: renombrar, mover, crear, fusionar o eliminar unidades,
            cada cambio con su motivo. Se compara contra el actual y entre escenarios; al congelarlo ya no admite cambios.
          </p>
        </div>
        {puedeCrear && actual.unidades.length > 0 && (
          <Modal boton="Nuevo escenario" titulo="Nuevo escenario" ancho="sm">
            <form action={crearEscenario} className="flex flex-col gap-3 text-sm">
              <input type="hidden" name="ruta" value={ruta} />
              <input type="hidden" name="base_ruta" value={ruta} />
              <input type="hidden" name="proyecto_id" value={p.id} />
              <label className="flex flex-col gap-1 text-xs text-muted">Nombre<input name="nombre" required minLength={2} maxLength={120} className="input" placeholder="Modelo por líneas de negocio" /></label>
              <label className="flex flex-col gap-1 text-xs text-muted">Parte de
                <select name="base_id" className="input" defaultValue="">
                  <option value="">La estructura actual ({actual.unidades.length} unidades)</option>
                  {todos.filter((e) => e.estado !== "descartado" && !e.rama).map((e) => <option key={e.id} value={e.id}>{e.codigo} · {e.nombre}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs text-muted">Idea del escenario (opcional)<textarea name="descripcion" rows={3} maxLength={2000} className="input" placeholder="Qué busca: menos niveles, fábrica de software bajo Tecnología…" /></label>
              <button className="btn self-start">Crear copia y editar</button>
            </form>
          </Modal>
        )}
      </div>

      {!actual.unidades.length ? (
        <div className="card p-5 text-sm text-muted">Primero carga la estructura actual en <Link href={`${base}/unidades`} className="text-accent">Unidades</Link>: los escenarios parten de ella.</div>
      ) : !visibles.length ? (
        <div className="card p-5 text-sm text-muted">Todavía no hay escenarios. Crea el primero con «Nuevo escenario»: nace como copia exacta de la estructura actual.</div>
      ) : null}

      <Seccion titulo="Tablero por escenario" accion={todos.some((e) => e.estado === "descartado" && !e.rama) ? <Link href={sp.descartados === "1" ? ruta : `${ruta}?descartados=1`} className="text-sm text-accent">{sp.descartados === "1" ? "Ocultar descartados" : "Ver descartados"}</Link> : undefined}>
        <TableroEscenarios datos={datos} enlace={(id) => `${ruta}/${id}`} />
        <p className="text-xs text-muted">Verde ▼ = mejora frente al actual; rojo ▲ = empeora. Los criterios (banda de tramo, profundidad máxima, staff) se ajustan en el <Link href={`${base}/organigrama`} className="text-accent">Organigrama</Link>.</p>
      </Seccion>

      {ramas.length > 0 && (
        <Seccion titulo={`Hipótesis de sesión (${ramas.length})`}>
          <p className="-mt-1 text-sm text-muted">Borradores que nacieron en una mesa. No entran al tablero; el PM los convierte en escenario o los descarta.</p>
          <div className="card divide-y divide-line">
            {ramas.map((e) => (
              <Link key={e.id} href={`${ruta}/${e.id}`} className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm hover:bg-surface-2">
                <span className="font-mono text-xs text-accent">{e.codigo}</span><span className="font-medium">{e.nombre}</span>
                <span className="text-xs text-muted">· {mesaDe.get(e.mesa_id ?? "") ?? "mesa borrada"} · desde {todos.find((x) => x.id === e.base_id)?.codigo ?? "—"}</span>
              </Link>
            ))}
          </div>
        </Seccion>
      )}
    </>
  );
}
