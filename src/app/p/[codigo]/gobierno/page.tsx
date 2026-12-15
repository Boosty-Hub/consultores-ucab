import Link from "next/link";
import { Modal } from "@/components/Modal";
import { Aviso } from "@/components/Aviso";
import { Chip, Kpi, Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { catalogosDe } from "@/lib/catalogos";
import { ESTADOS_COMITE, ROLES_COMITE } from "@/lib/procesos-campos";
import { cargarComites, cargarNiveles, cruzarGobiernoAhora, eliminarComite, eliminarFuenteGobierno } from "./actions";

type Comite = { id: string; nombre: string; clasificacion: string | null; estado: keyof typeof ESTADOS_COMITE; anio: number | null; frecuencia: string | null; documentacion: string | null };
type Miembro = { id: string; comite_id: string; fuente: string; rol: keyof typeof ROLES_COMITE; texto: string; unidad_id: string | null; cargo_id: string | null };
type Nivel = { id: string; fuente: string; documento_id: string | null; operacion: string; aprobador_texto: string; unidad_id: string | null; comite_id: string | null; cargo_id: string | null; nivel_cargo: string | null; tipo_unidad: string | null; monto_desde: number | null; monto_hasta: number | null; moneda: string | null; condicion: string | null };

const monto = (n: number | null) => (n === null ? "" : Number(n).toLocaleString("es-VE", { maximumFractionDigits: 2 }));

export default async function Gobierno({ params, searchParams }: PageProps<"/p/[codigo]/gobierno">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const s = await supa();
  const org = s.schema("org");
  const [{ data: cs }, { data: ms }, { data: ns }, { data: docs }, cats] = await Promise.all([
    org.from("comite").select("id, nombre, clasificacion, estado, anio, frecuencia, documentacion").eq("proyecto_id", p.id).order("estado").order("nombre"),
    org.from("comite_miembro").select("id, comite_id, fuente, rol, texto, unidad_id, cargo_id").eq("proyecto_id", p.id).order("orden").limit(10000),
    org.from("nivel_aprobacion").select("id, fuente, documento_id, operacion, aprobador_texto, unidad_id, comite_id, cargo_id, nivel_cargo, tipo_unidad, monto_desde, monto_hasta, moneda, condicion").eq("proyecto_id", p.id).order("fuente").order("orden").limit(10000),
    s.schema("evidencia").from("documento").select("id, titulo").eq("proyecto_id", p.id).order("titulo"),
    catalogosDe(p.id, ["nivel_cargo", "tipo_unidad"]),
  ]);
  const comites = (cs ?? []) as Comite[];
  const miembros = (ms ?? []) as Miembro[];
  const niveles = (ns ?? []) as Nivel[];
  const catNombre = new Map([...(cats.nivel_cargo ?? []), ...(cats.tipo_unidad ?? [])].map((x) => [x.clave, x.nombre]));
  const ruta = `/p/${p.codigo}/gobierno`;
  const edita = rol !== "coordinacion";
  const esPm = rol === "pm" || rol === "socio_admin";
  const oculto = (k: string, v: string) => <input type="hidden" name={k} value={v} />;
  const reconocido = (m: { unidad_id: string | null; cargo_id: string | null }) => !!(m.unidad_id || m.cargo_id);
  const fuentesComp = [...new Set(miembros.map((m) => m.fuente))];
  const operaciones = [...new Set(niveles.map((n) => `${n.fuente}|${n.operacion}`))];

  const Integrante = ({ m }: { m: Miembro }) => (
    <span className={reconocido(m) ? "" : "text-warn"} title={reconocido(m) ? undefined : "No está en la estructura"}>
      {m.unidad_id ? <Link className="hover:text-accent" href={`/p/${p.codigo}/unidades/${m.unidad_id}`}>{m.texto}</Link> : m.cargo_id ? <Link className="hover:text-accent" href={`/p/${p.codigo}/cargos/${m.cargo_id}`}>{m.texto}</Link> : m.texto}
    </span>
  );
  const aprobador = (n: Nivel) =>
    n.unidad_id ? <Link className="hover:text-accent" href={`/p/${p.codigo}/unidades/${n.unidad_id}`}>{n.aprobador_texto}</Link>
    : n.comite_id ? <a className="hover:text-accent" href={`#c-${n.comite_id}`}>{n.aprobador_texto}</a>
    : n.cargo_id ? <Link className="hover:text-accent" href={`/p/${p.codigo}/cargos/${n.cargo_id}`}>{n.aprobador_texto}</Link>
    : n.nivel_cargo || n.tipo_unidad ? <span title={`Nivel: ${catNombre.get((n.nivel_cargo ?? n.tipo_unidad)!) ?? ""}`}>{n.aprobador_texto} <span className="text-xs text-muted">({catNombre.get((n.nivel_cargo ?? n.tipo_unidad)!) ?? "nivel"})</span></span>
    : <span className="text-warn" title="No está en la estructura">{n.aprobador_texto}</span>;

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex max-w-3xl flex-col gap-1">
          <h2 className="font-display text-lg font-semibold">Gobierno y decisiones</h2>
          <p className="text-sm text-muted">
            Comités (quién preside, quién lleva la secretaría y quiénes son miembros, según cada fuente) y niveles de aprobación por monto. Los integrantes y aprobadores se cruzan con unidades, comités, cargos y niveles del proyecto; lo que no se reconoce queda en ámbar y pasa a la bandeja de Unidades.
          </p>
        </div>
        {edita && (
          <div className="flex flex-wrap gap-2">
            <Modal boton="Cargar comités" titulo="Cargar comités" ancho="lg">
          <form action={cargarComites} className="flex flex-col gap-2 text-sm">
            {oculto("ruta", ruta)}{oculto("proyecto_id", p.id)}
            <p className="text-xs text-muted">Una línea por comité: <code>Nombre | Clasificación | Estado | Año | Preside | Secretaría | Miembros separados por ; | Frecuencia | Documentación</code>. Estado: activo, nuevo, suprimido o propuesto. Lo que no se sepa se deja vacío. La composición se guarda con la fuente: si dos fuentes la dan distinta, la regla lo señala.</p>
            <textarea name="filas" required rows={10} className="input font-mono text-xs" placeholder={"Comité de Compras | Financieros | activo | 2013 | Vicepresidencia de Finanzas | Gerencia de Compras | Vicepresidencia de Tecnología; Gerencia de Riesgo | mensual | Documentado, no firmado"} />
            <input name="fuente" maxLength={200} className="input" placeholder="Fuente (p. ej. presentación de comités, cuadro comparativo)" aria-label="Fuente" />
            <select name="documento_id" className="input" defaultValue="" aria-label="Documento"><option value="">Documento (opcional)</option>{(docs ?? []).map((d) => <option key={d.id} value={d.id}>{d.titulo}</option>)}</select>
            <button className="btn self-start">Cargar comités</button>
          </form>
            </Modal>
            <Modal boton="Cargar niveles de aprobación" titulo="Cargar niveles de aprobación" ancho="lg" principal={false}>
          <form action={cargarNiveles} className="flex flex-col gap-2 text-sm">
            {oculto("ruta", ruta)}{oculto("proyecto_id", p.id)}
            <p className="text-xs text-muted">Una línea por nivel: <code>Operación | Aprueba | Desde | Hasta | Moneda | Condición</code>. «Aprueba» puede ser una unidad, un cargo, un comité o un nivel («Vicepresidentes»). Sin «Hasta» = sin tope. Reemplaza lo cargado antes de la misma fuente.</p>
            <textarea name="filas" required rows={10} className="input font-mono text-xs" placeholder={"Órdenes de compra | Gerentes | 1 | 10000 | USD\nÓrdenes de compra | Vicepresidentes | 10001 | 100000 | USD\nÓrdenes de compra | Comité de Compras | 100001 | | USD\nÓrdenes de compra | Junta Directiva | | | | informativo"} />
            <input name="fuente" required maxLength={200} className="input" placeholder="Fuente (p. ej. código de la circular)" aria-label="Fuente" />
            <select name="documento_id" className="input" defaultValue="" aria-label="Documento"><option value="">Documento (opcional)</option>{(docs ?? []).map((d) => <option key={d.id} value={d.id}>{d.titulo}</option>)}</select>
            <button className="btn self-start">Cargar niveles</button>
          </form>
            </Modal>
            <form action={cruzarGobiernoAhora}>{oculto("ruta", ruta)}{oculto("proyecto_id", p.id)}<button className="btn-ghost" disabled={!miembros.length && !niveles.length}>Volver a cruzar con Unidades</button></form>
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi valor={comites.filter((c) => c.estado !== "suprimido").length} etiqueta="Comités vigentes" nota={comites.some((c) => c.estado === "suprimido") ? `${comites.filter((c) => c.estado === "suprimido").length} suprimidos` : undefined} />
        <Kpi valor={miembros.length ? `${miembros.filter(reconocido).length} de ${miembros.length}` : "—"} etiqueta="Integrantes en la estructura" />
        <Kpi valor={niveles.length} etiqueta="Niveles de aprobación" nota={operaciones.length ? `${operaciones.length} operación(es)` : undefined} />
        <Kpi valor={niveles.length ? `${niveles.filter((n) => n.unidad_id || n.comite_id || n.cargo_id || n.nivel_cargo || n.tipo_unidad).length} de ${niveles.length}` : "—"} etiqueta="Aprobadores reconocidos" />
      </div>

      <Seccion titulo={`Comités (${comites.length})`}>
        {comites.length ? (
          <div className="card divide-y divide-line">
            {comites.map((c) => {
              const suyos = miembros.filter((m) => m.comite_id === c.id);
              const fs = [...new Set(suyos.map((m) => m.fuente))];
              return (
                <div key={c.id} id={`c-${c.id}`} className="flex scroll-mt-20 flex-col gap-2 px-4 py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium">{c.nombre} <Chip tono={c.estado === "suprimido" ? "bad" : c.estado === "nuevo" ? "info" : c.estado === "propuesto" ? "acc" : "ok"}>{ESTADOS_COMITE[c.estado]}</Chip></span>
                    <span className="text-xs text-muted">{[c.clasificacion, c.anio && `desde ${c.anio}`, c.frecuencia, c.documentacion].filter(Boolean).join(" · ")}</span>
                  </div>
                  {fs.map((f) => (
                    <div key={f} className="text-sm">
                      {fs.length > 1 && <span className="mb-1 block text-xs text-muted">Según {f}</span>}
                      {(["preside", "secretaria", "miembro", "suplente", "invitado"] as const).map((r) => {
                        const xs = suyos.filter((m) => m.fuente === f && m.rol === r);
                        if (!xs.length) return null;
                        return <span key={r} className="block"><span className="text-muted">{ROLES_COMITE[r]}:</span> {xs.map((m, i) => <span key={m.id}>{i ? " · " : ""}<Integrante m={m} /></span>)}</span>;
                      })}
                    </div>
                  ))}
                  {!fs.length && <span className="text-xs text-muted">Sin composición cargada.</span>}
                  {esPm && <form action={eliminarComite} className="self-end">{oculto("ruta", ruta)}{oculto("id", c.id)}<button className="btn-ghost py-1 text-xs text-bad">Eliminar comité</button></form>}
                </div>
              );
            })}
          </div>
        ) : <div className="card p-5 text-sm text-muted">Todavía no hay comités. Cárgalos con el formulario de abajo, a partir de la presentación, los manuales o las actas.</div>}
        {fuentesComp.length > 0 && esPm && (
          <div className="flex flex-wrap gap-2 text-xs text-muted">Composición cargada según: {fuentesComp.map((f) => (
            <form key={f} action={eliminarFuenteGobierno} className="inline-flex items-center gap-1">{oculto("ruta", ruta)}{oculto("proyecto_id", p.id)}{oculto("fuente", f)}{oculto("que", "miembros")}<Chip>{f}</Chip><button className="text-bad" title="Quitar la composición cargada de esta fuente">×</button></form>
          ))}</div>
        )}
      </Seccion>

      <div id="aprobaciones" className="scroll-mt-20">
        <Seccion titulo={`Niveles de aprobación (${niveles.length})`}>
          {operaciones.length ? (
            <div className="flex flex-col gap-3">
              {operaciones.map((k) => {
                const [f, op] = k.split("|");
                const xs = niveles.filter((n) => n.fuente === f && n.operacion === op);
                return (
                  <div key={k} className="card overflow-x-auto">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 px-3 pt-3"><b className="text-sm">{op}</b><span className="text-xs text-muted">{f}</span></div>
                    <table className="w-full text-sm">
                      <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="px-3 py-2">Aprueba</th><th className="px-3 py-2 text-right">Desde</th><th className="px-3 py-2 text-right">Hasta</th><th className="px-3 py-2">Condición</th></tr></thead>
                      <tbody className="divide-y divide-line">{xs.map((n) => <tr key={n.id}><td className="px-3 py-2">{aprobador(n)}</td><td className="px-3 py-2 text-right font-mono">{monto(n.monto_desde)} {n.monto_desde !== null ? n.moneda ?? "" : ""}</td><td className="px-3 py-2 text-right font-mono">{n.monto_hasta === null ? (n.monto_desde !== null ? "sin tope" : "") : `${monto(n.monto_hasta)} ${n.moneda ?? ""}`}</td><td className="px-3 py-2 text-xs text-muted">{n.condicion ?? ""}</td></tr>)}</tbody>
                    </table>
                  </div>
                );
              })}
              {esPm && <div className="flex flex-wrap gap-2 text-xs text-muted">Fuentes: {[...new Set(niveles.map((n) => n.fuente))].map((f) => (
                <form key={f} action={eliminarFuenteGobierno} className="inline-flex items-center gap-1">{oculto("ruta", ruta)}{oculto("proyecto_id", p.id)}{oculto("fuente", f)}{oculto("que", "niveles")}<Chip>{f}</Chip><button className="text-bad" title="Quitar los niveles de esta fuente">×</button></form>
              ))}</div>}
            </div>
          ) : <div className="card p-5 text-sm text-muted">Todavía no hay niveles de aprobación.</div>}
        </Seccion>
      </div>

    </>
  );
}
