import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { requerirEquipo } from "@/lib/sesion";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { mascaraDe } from "@/lib/nombres";
import { catalogosDe } from "@/lib/catalogos";
import { COLORES_CLAROS, apilarSugerido, armar, configEstructura, hijosDe, indicadores, niveles, svgCompleto, type MarcaCaja, type NodoOrg } from "@/lib/organigrama";
import { Imprimir } from "@/components/Imprimir";
import Link from "next/link";
import { MARCAS, comparar, marcasDe, type Diferencia } from "@/lib/escenarios";
import { cadena, cambiosDe, cargosPorUnidad, filasEscenario, fusionesDe, nodosDe, refsDe } from "@/lib/escenarios-datos";
import { tableroEscenarios } from "@/lib/escenarios-tablero";
import { ESTADOS_DECISION, tituloVista, type Vista } from "@/lib/mesas";
import { decisionesDe, mesaPorId } from "@/lib/mesas-datos";
import { TableroEscenarios } from "@/components/TableroEscenarios";
import { VistaOrganigrama } from "@/components/VistaOrganigrama";
import { Presentacion, type VistaLista } from "./Presentacion";

export const metadata = { title: "Mesa · modo presentación" };

const GRUPOS: { tipo: Diferencia["tipo"]; titulo: string }[] = [
  { tipo: "nueva", titulo: "Unidades nuevas" }, { tipo: "fusionada", titulo: "Fusionadas" }, { tipo: "eliminada", titulo: "Eliminadas" },
  { tipo: "movida", titulo: "Movidas" }, { tipo: "renombrada", titulo: "Renombradas" }, { tipo: "cambia_tipo", titulo: "Cambian de tipo" },
];

export default async function Presentar({ params, searchParams }: PageProps<"/presentar/[codigo]/[mesa]">) {
  await requerirEquipo();
  const { codigo, mesa: mesaId } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const mesa = await mesaPorId(mesaId);
  if (!mesa || mesa.proyecto_id !== p.id) notFound();
  const [decisiones, { datos, todos, actual }, cats, cargos, m] = await Promise.all([
    decisionesDe(p.id, mesa.id), tableroEscenarios(p), catalogosDe(p.id, ["tipo_unidad"]), cargosPorUnidad(p.id), mascaraDe(p),
  ]);
  const cfg = configEstructura(p.config as Record<string, unknown>);
  const tipos = (cats.tipo_unidad ?? []).filter((t) => t.activo).map((t) => ({ clave: t.clave, nombre: t.nombre }));
  const tipoNombre = (k: string | null) => tipos.find((t) => t.clave === k)?.nombre ?? k ?? "sin tipo";
  const escDe = new Map(todos.map((e) => [e.id, e]));
  const decDe = new Map(decisiones.map((d) => [d.id, d]));
  const metr = new Map(datos.columnas.map((c) => [c.id, c.m]));

  const imprimir = sp.modo === "imprimir";
  const ramas = todos.filter((e) => e.rama && e.mesa_id === mesa.id && e.estado !== "descartado");
  const rama = sp.modo === "proyeccion" && typeof sp.rama === "string" ? ramas.find((e) => e.id === sp.rama) ?? null : null;
  // Escenarios que usa el guion (y la hipótesis proyectada con su base): se leen una sola vez.
  const usados = [...new Set([...mesa.guion.flatMap((v) => [v.escenario_id, v.con && v.con !== "actual" ? v.con : undefined]), rama?.id, rama?.base_id ?? undefined].filter((x): x is string => !!x && escDe.has(x)))];
  const filas = new Map(await Promise.all(usados.map(async (id) => [id, await filasEscenario(id)] as const)));
  const cambios = await cambiosDe([...new Set(usados.flatMap((id) => cadena(id, todos)))]);
  const diferencias = (id: string, con: string) => {
    const B = refsDe(filas.get(id)!);
    const A = con !== "actual" && filas.has(con) ? refsDe(filas.get(con)!) : actual.refs;
    return { A, B, difs: comparar(A, B, fusionesDe(cambios)) };
  };
  const motivo = (id: string, ref: string) => [...cambios].reverse().find((c) => c.escenario_id === id && c.ref === ref && c.nota)?.nota ?? null;
  const cliente = (p.cliente as unknown as { nombre: string } | null)?.nombre ?? p.nombre;
  const nombreTipo = new Map(tipos.map((t) => [t.clave, t.nombre]));
  /** Organigrama fijo (SVG) para imprimir: tres niveles abiertos más el camino hasta cada unidad marcada. */
  const svgEstatico = (nodos: NodoOrg[], marcas: Record<string, MarcaCaja>, titulo: string) => {
    const activos = nodos.filter((n) => n.activa);
    const porId = new Map(activos.map((n) => [n.id, n]));
    const nivel = niveles(hijosDe(activos));
    const abiertas = new Set([...nivel].filter(([, d]) => d < 2).map(([id]) => id));
    for (const id of Object.keys(marcas)) for (let c = porId.get(id), k = 0; c?.padre_id && k < 40; c = porId.get(c.padre_id), k++) abiertas.add(c.padre_id);
    const plano = armar(activos, { raiz: null, abiertas, apilar: apilarSugerido(activos) });
    return svgCompleto(plano, { colores: COLORES_CLAROS, tipos: tipos.map((t) => t.clave), nombreTipo, ind: indicadores(activos, cfg), cfg, marcas, titulo, pie: `Mesa ${mesa.codigo} · Consultores UCAB` })
      .replace("<svg ", '<svg class="estatico" ');
  };
  const nombres = {
    escenario: (id?: string) => { const e = id ? escDe.get(id) : null; return e ? `${e.codigo} · ${e.nombre}` : "Escenario borrado"; },
    decision: (id?: string) => { const d = id ? decDe.get(id) : null; return d ? `${d.codigo} · ${d.pregunta}` : "Pregunta borrada"; },
  };

  const contenido = (v: Vista): ReactNode => {
    switch (v.tipo) {
      case "texto":
        return (
          <div className="flex h-full flex-col justify-center gap-6 px-[6%]">
            {v.titulo && <h1 className="font-display text-[clamp(1.8rem,4vw,3.6rem)] font-semibold leading-tight">{m(v.titulo)}</h1>}
            {v.cuerpo && <ul className="flex flex-col gap-3 text-[clamp(1.05rem,1.8vw,1.7rem)] text-muted">{m(v.cuerpo).split("\n").filter(Boolean).map((l, i) => <li key={i}>{l}</li>)}</ul>}
          </div>
        );
      case "escenario": {
        const e = v.escenario_id ? escDe.get(v.escenario_id) : null;
        if (!e) return <Faltante />;
        const { B, difs } = diferencias(e.id, "actual");
        const nodos = nodosDe(filas.get(e.id)!, cargos).map((n) => ({ ...n, nota: null }));
        const marcas = marcasDe(difs, B);
        if (imprimir) return <div className="flex flex-col gap-3"><Encabezado titulo={v.titulo ?? `${e.codigo} · ${e.nombre}`} sub={`${difs.length} diferencia(s) frente a la estructura actual`} /><Estatico svg={svgEstatico(nodos, marcas, `${e.codigo} · ${e.nombre}`)} /></div>;
        return (
          <div className="flex flex-col gap-3">
            <Encabezado titulo={v.titulo ?? `${e.codigo} · ${e.nombre}`} sub={`${difs.length} diferencia(s) frente a la estructura actual`} />
            <VistaOrganigrama nodos={nodos} tipos={tipos} cfg={cfg} apilarInicial={apilarSugerido(nodos.filter((n) => n.activa))} base={`/p/${p.codigo}`}
              titulo={`${e.codigo} · ${e.nombre} · ${cliente}`} pie={`Escenario ${e.codigo} · Consultores UCAB · Mesa ${mesa.codigo}`} archivo={`mesa-${mesa.codigo}-${e.codigo}`}
              marcas={marcas} leyendaMarcas={Object.values(MARCAS)} seleccionInicial={Object.keys(marcas)[0] ?? null} />
          </div>
        );
      }
      case "comparar": {
        const e = v.escenario_id ? escDe.get(v.escenario_id) : null;
        if (!e) return <Faltante />;
        const con = v.con ?? "actual";
        const { A, B, difs } = diferencias(e.id, con);
        const nombreRef = (refs: typeof A, ref: string | null) => (ref ? refs.find((u) => u.ref === ref)?.nombre ?? "—" : "la cima");
        const detalle = (d: Diferencia) => {
          switch (d.tipo) {
            case "nueva": return <>bajo {nombreRef(B, d.b.padre_ref)}</>;
            case "eliminada": return <>dependía de {nombreRef(A, d.a.padre_ref)}</>;
            case "fusionada": return <>en <b>{d.destino?.nombre ?? "—"}</b></>;
            case "movida": return <>de {nombreRef(A, d.a.padre_ref)} → <b>{nombreRef(B, d.b.padre_ref)}</b></>;
            case "renombrada": return <>«{d.a.nombre}» → <b>«{d.b.nombre}»</b></>;
            case "cambia_tipo": return <>{tipoNombre(d.a.tipo)} → <b>{tipoNombre(d.b.tipo)}</b></>;
          }
        };
        return (
          <div className="flex flex-col gap-4">
            <Encabezado titulo={v.titulo ?? tituloVista(v, nombres)} sub={`${difs.length} diferencia(s)`} />
            {difs.length ? (
              <div className="grid gap-4 lg:grid-cols-2">
                {GRUPOS.filter((g) => difs.some((d) => d.tipo === g.tipo)).map((g) => (
                  <div key={g.tipo} className="card flex flex-col p-4">
                    <h3 className="mb-2 font-display text-lg font-semibold">{g.titulo} <span className="text-base font-normal text-muted">({difs.filter((d) => d.tipo === g.tipo).length})</span></h3>
                    <ul className="flex flex-col divide-y divide-line">
                      {difs.filter((d) => d.tipo === g.tipo).map((d, i) => {
                        const u = "b" in d ? d.b : d.a;
                        const mo = motivo(e.id, u.ref);
                        return <li key={i} className="flex flex-col gap-0.5 py-2"><span><span className="font-medium">{u.nombre}</span> <span className="text-muted">· {detalle(d)}</span></span>{mo && <span className="text-sm text-muted">Por qué: {m(mo)}</span>}</li>;
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            ) : <p className="text-lg text-muted">Sin diferencias.</p>}
          </div>
        );
      }
      case "tablero":
        return <div className="flex flex-col gap-4"><Encabezado titulo={v.titulo ?? "Tablero de escenarios"} sub="Verde: mejora frente a la estructura actual · rojo: empeora" /><TableroEscenarios datos={datos} grande /></div>;
      case "decision": {
        const d = v.decision_id ? decDe.get(v.decision_id) : null;
        if (!d) return <Faltante />;
        const resuelta = d.estado !== "abierta";
        return (
          <div className="flex flex-col gap-5">
            <Encabezado titulo={m(v.titulo ?? d.pregunta)} sub={`${d.codigo}${d.tema ? ` · ${m(d.tema)}` : ""}`} />
            {d.contexto && <p className="max-w-4xl whitespace-pre-line text-lg text-muted">{m(d.contexto)}</p>}
            <ol className={`grid gap-4 ${d.opciones.length > 2 ? "lg:grid-cols-2" : "md:grid-cols-2"}`}>
              {d.opciones.map((o, i) => {
                const e = o.escenario_id ? escDe.get(o.escenario_id) : null;
                const mt = o.escenario_id ? metr.get(o.escenario_id) : null;
                const elegida = d.opcion_elegida === i;
                return (
                  <li key={i} className={`card flex flex-col gap-2 p-5 ${elegida ? "border-2 border-[var(--ok)]" : ""}`}>
                    <span className="font-display text-xl font-semibold">{String.fromCharCode(65 + i)}. {m(o.texto)}{elegida && <span className="ml-2 align-middle text-sm font-normal text-ok">✓ elegida</span>}</span>
                    {o.pros && <span><span className="text-ok">A favor:</span> {m(o.pros)}</span>}
                    {o.contras && <span><span className="text-bad">En contra:</span> {m(o.contras)}</span>}
                    {e && <span className="text-sm text-muted">{e.codigo} · {e.nombre}{mt ? ` — ${mt.unidades} unidades · ${mt.niveles} niveles · ${mt.bajo + mt.alto} fuera de la banda de tramo` : ""}</span>}
                  </li>
                );
              })}
            </ol>
            {v.mostrar_recomendacion && d.recomendacion && <p className="max-w-4xl rounded-lg bg-accent-soft p-4 text-lg"><span className="font-semibold">Recomendación del equipo:</span> {m(d.recomendacion)}</p>}
            {resuelta && (d.resultado || d.criterio_comite) && (
              <div className="max-w-4xl rounded-lg bg-ok-soft p-4 text-lg">
                <span className="font-semibold">{ESTADOS_DECISION[d.estado].label}:</span> {m(d.resultado ?? "")}
                {d.criterio_comite && <span className="mt-1 block text-base text-muted">Criterio: {m(d.criterio_comite)}</span>}
              </div>
            )}
          </div>
        );
      }
    }
  };

  // Respaldo sin conexión: todo el guion en láminas, con los organigramas como dibujo fijo.
  if (imprimir) {
    return (
      <main className="laminas mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
        <div className="no-imprimir flex flex-wrap items-center gap-3">
          <Link href={`/p/${p.codigo}/mesas/${mesa.id}`} className="text-xs text-muted">← {mesa.codigo} · {mesa.titulo}</Link>
          <span className="flex-1" />
          <span className="text-xs text-muted">{mesa.guion.length} lámina(s) · sin notas de quien presenta</span>
          <Imprimir />
        </div>
        {mesa.guion.map((v, i) => (
          <section key={v.id} className="lamina card flex flex-col gap-4 p-8">
            {contenido(v)}
            <footer className="mt-auto flex justify-between text-xs text-muted"><span>{mesa.codigo} · {mesa.titulo} · Consultores UCAB</span><span className="tabular">{i + 1} / {mesa.guion.length}</span></footer>
          </section>
        ))}
      </main>
    );
  }

  // Hipótesis de sesión proyectada: su organigrama frente al escenario del que nace, con marca de agua.
  let contenidoRama: ReactNode = null;
  if (rama) {
    const base = rama.base_id ? escDe.get(rama.base_id) : null;
    const B = refsDe(filas.get(rama.id) ?? []);
    const A = base && filas.has(base.id) ? refsDe(filas.get(base.id)!) : actual.refs;
    const difs = comparar(A, B, fusionesDe(cambios));
    const nodos = nodosDe(filas.get(rama.id) ?? [], cargos).map((n) => ({ ...n, nota: null }));
    const marcas = marcasDe(difs, B);
    contenidoRama = (
      <div className="flex flex-col gap-3">
        <Encabezado titulo={`${rama.codigo} · ${rama.nombre}`} sub={`Borrador de sesión · ${difs.length} cambio(s) frente a ${base ? base.codigo : "la estructura actual"}`} />
        <VistaOrganigrama key={Object.keys(marcas).join()} nodos={nodos} tipos={tipos} cfg={cfg} apilarInicial={apilarSugerido(nodos.filter((n) => n.activa))} base={`/p/${p.codigo}`}
          titulo={`${rama.codigo} · ${rama.nombre}`} pie={`Borrador de sesión · Mesa ${mesa.codigo}`} archivo={`mesa-${mesa.codigo}-${rama.codigo}`}
          marcas={marcas} leyendaMarcas={Object.values(MARCAS)} seleccionInicial={Object.keys(marcas)[0] ?? null} marcaAgua="Borrador de sesión" />
      </div>
    );
  }

  const vistas: VistaLista[] = mesa.guion.map((v) => {
    const d = v.tipo === "decision" && v.decision_id ? decDe.get(v.decision_id) : null;
    return {
      id: v.id, titulo: tituloVista(v, nombres), escenario: v.escenario_id && escDe.has(v.escenario_id) ? v.escenario_id : null, minutos: v.minutos ?? null, nota: v.nota ? m(v.nota) : null, contenido: contenido(v),
      decision: d ? { id: d.id, codigo: d.codigo, clase: d.clase, estado: d.estado, opciones: d.opciones.map((o) => o.texto), opcion_elegida: d.opcion_elegida, resultado: d.resultado, criterio_comite: d.criterio_comite } : null,
    };
  });
  const checklist = decisiones.filter((d) => d.clase === "decision").map((d) => ({ codigo: d.codigo, pregunta: d.pregunta, estado: d.estado }));
  const capturas = decisiones.filter((d) => d.clase !== "decision").map((d) => ({ codigo: d.codigo, clase: d.clase, pregunta: m(d.pregunta) }));
  const v = Number(typeof sp.v === "string" ? sp.v : 0);

  return (
    <Presentacion
      mesa={{ id: mesa.id, codigo: mesa.codigo, titulo: mesa.titulo, proyecto: p.id, ruta: `/presentar/${p.codigo}/${mesa.id}`, volver: `/p/${p.codigo}/mesas/${mesa.id}` }}
      vistas={vistas} inicial={Number.isFinite(v) ? Math.max(0, Math.min(v, vistas.length - 1)) : 0}
      proyeccion={sp.modo === "proyeccion"} puedeRegistrar={rol !== "coordinacion"} checklist={checklist} capturas={capturas}
      ok={typeof sp.ok === "string" ? sp.ok : null} error={typeof sp.error === "string" ? sp.error : null}
      rama={rama ? { id: rama.id, codigo: rama.codigo, contenido: contenidoRama } : null}
      ramas={ramas.map((e) => ({ id: e.id, codigo: e.codigo, nombre: e.nombre, base: e.base_id ? escDe.get(e.base_id)?.codigo ?? "—" : "actual", enlace: `/p/${p.codigo}/escenarios/${e.id}` }))}
      bases={todos.filter((e) => !e.rama && e.estado !== "descartado").map((e) => ({ id: e.id, codigo: e.codigo, nombre: e.nombre }))}
    />
  );
}

function Encabezado({ titulo, sub }: { titulo: string; sub?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <h1 className="font-display text-[clamp(1.4rem,2.6vw,2.4rem)] font-semibold leading-tight">{titulo}</h1>
      {sub && <span className="text-muted">{sub}</span>}
    </div>
  );
}

function Faltante() {
  return <p className="text-lg text-muted">Esta vista apunta a algo que ya no existe. Quítala del guion.</p>;
}

/** SVG generado aquí mismo (textos escapados por svgCompleto). */
function Estatico({ svg }: { svg: string }) {
  return <div className="overflow-hidden rounded-md border border-line bg-white" dangerouslySetInnerHTML={{ __html: svg }} />;
}
