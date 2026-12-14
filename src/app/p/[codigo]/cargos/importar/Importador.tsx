"use client";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { evaluarTrasImportar, importarLote, prepararImportacion, terminarImportacion } from "../actions";

type Doc = { id: string; titulo: string; nombre_archivo: string; tamano: number | null; cargos: number };
type Item = { documento_id: string; archivo: string; etiqueta: string; importado: boolean };
type Fallo = { archivo: string; error?: string };
const LOTE = 6;

const mb = (n: number | null) => (n ? `${(n / 1_048_576).toFixed(1)} MB` : "");

export function Importador({ proyectoId, codigo, plantillaId, documentos }: { proyectoId: string; codigo: string; plantillaId: string | null; documentos: Doc[] }) {
  const router = useRouter();
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [items, setItems] = useState<Item[] | null>(null);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [releer, setReleer] = useState(false);
  const [fase, setFase] = useState<"elegir" | "revisar" | "leyendo" | "cruzando" | "listo">("elegir");
  const [hechos, setHechos] = useState(0);
  const [fallos, setFallos] = useState<Fallo[]>([]);
  const [final, setFinal] = useState<string | null>(null);
  const parar = useRef(false);

  const zips = documentos.filter((d) => /\.zip$/i.test(d.nombre_archivo));
  const porLeer = useMemo(() => (items ?? []).filter((i) => releer || !i.importado), [items, releer]);

  const alternar = (id: string) => setElegidos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function revisar() {
    setFase("revisar");
    setItems(null);
    const r = await prepararImportacion(proyectoId, [...elegidos]);
    setItems(r.items);
    setAvisos(r.avisos);
  }

  async function leer() {
    parar.current = false;
    setFase("leyendo");
    setHechos(0);
    setFallos([]);
    const lista = porLeer;
    let ok = 0;
    const malos: Fallo[] = [];
    for (let i = 0; i < lista.length; i += LOTE) {
      if (parar.current) break;
      const lote = lista.slice(i, i + LOTE).map(({ documento_id, archivo, etiqueta }) => ({ documento_id, archivo, etiqueta }));
      try {
        const r = await importarLote(proyectoId, plantillaId, lote);
        for (const x of r) if (x.ok) ok++; else malos.push({ archivo: x.archivo, error: x.error });
      } catch (e) {
        for (const x of lote) malos.push({ archivo: x.etiqueta, error: (e as Error).message });
      }
      setHechos(Math.min(lista.length, i + LOTE));
      setFallos([...malos]);
    }
    setFase("cruzando");
    const t = await terminarImportacion(proyectoId, { leidos: ok, errores: malos.length, documentos: elegidos.size });
    const alertas = t.ok ? await evaluarTrasImportar(proyectoId).catch(() => 0) : 0;
    setFinal(t.ok
      ? `${ok} descripción(es) leída(s). ${t.cruce.conUnidad} de ${t.cruce.cargos} cargos quedaron en su unidad y ${t.cruce.conSuperior} con su cargo superior.${t.cruce.sinReconocer ? ` ${t.cruce.sinReconocer} nombre(s) de unidad pasaron a la bandeja.` : ""}${alertas ? ` ${alertas} alerta(s) de cruce nuevas.` : ""}`
      : `Se leyeron ${ok}, pero el cruce con el catálogo falló: ${t.error}`);
    setFase("listo");
    router.refresh();
  }

  if (fase === "elegir") {
    return (
      <div className="card flex flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display font-semibold">1. Elige los documentos</h3>
          {zips.length > 1 && <button type="button" className="btn-ghost py-1 text-xs" onClick={() => setElegidos(new Set(zips.map((z) => z.id)))}>Elegir todos los .zip ({zips.length})</button>}
        </div>
        <p className="text-xs text-muted">Sirven .zip con PDF o Word adentro (las carpetas se usan para ubicar la unidad), o PDF y Word sueltos. Se suben en Documentos.</p>
        {documentos.length ? (
          <div className="max-h-[420px] divide-y divide-line overflow-auto rounded-lg border border-line">
            {documentos.map((d) => (
              <label key={d.id} className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-surface-2">
                <input type="checkbox" checked={elegidos.has(d.id)} onChange={() => alternar(d.id)} />
                <span className="min-w-0 flex-1 truncate text-sm">{d.titulo}</span>
                {d.cargos > 0 && <span className="text-xs text-ok">{d.cargos} ya leídos</span>}
                <span className="hidden font-mono text-xs text-muted sm:inline">{d.nombre_archivo.split(".").pop()} {mb(d.tamano)}</span>
              </label>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">No hay documentos PDF, Word ni ZIP en el proyecto. <Link className="text-accent" href={`/p/${codigo}/documentos`}>Súbelos en Documentos</Link>.</p>
        )}
        <button type="button" className="btn self-start" disabled={!elegidos.size} onClick={revisar}>Ver qué contienen</button>
      </div>
    );
  }

  if (fase === "revisar") {
    const nuevos = (items ?? []).filter((i) => !i.importado).length;
    return (
      <div className="card flex flex-col gap-3 p-5">
        <h3 className="font-display font-semibold">2. Revisa y lee</h3>
        {!items ? <p className="text-sm text-muted">Abriendo los documentos…</p> : (
          <>
            <p className="text-sm">{items.length} descripción(es) encontradas: <b>{nuevos}</b> nuevas y {items.length - nuevos} ya leídas antes.</p>
            {!!avisos.length && <ul className="list-disc pl-5 text-xs text-muted">{avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>}
            {items.length - nuevos > 0 && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={releer} onChange={(e) => setReleer(e.target.checked)} />
                Volver a leer también las ya importadas (actualiza el texto; respeta la unidad y el superior que se corrigieron a mano)
              </label>
            )}
            <details className="text-xs">
              <summary className="cursor-pointer text-muted">Ver la lista</summary>
              <ul className="mt-2 max-h-64 overflow-auto font-mono">{items.map((i) => <li key={`${i.documento_id}|${i.archivo}`} className={i.importado ? "text-muted" : ""}>{i.etiqueta}</li>)}</ul>
            </details>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn" disabled={!porLeer.length} onClick={leer}>Leer {porLeer.length} descripción(es)</button>
              <button type="button" className="btn-ghost" onClick={() => setFase("elegir")}>Cambiar documentos</button>
            </div>
          </>
        )}
      </div>
    );
  }

  const total = porLeer.length || 1;
  return (
    <div className="card flex flex-col gap-3 p-5" aria-live="polite">
      <h3 className="font-display font-semibold">{fase === "listo" ? "Listo" : fase === "cruzando" ? "Cruzando con el catálogo de unidades…" : "Leyendo descripciones…"}</h3>
      <div className="h-2 overflow-hidden rounded-full bg-surface-2">
        <div className="h-full bg-accent transition-all" style={{ width: `${Math.round((hechos / total) * 100)}%` }} />
      </div>
      <p className="text-sm text-muted">{hechos} de {porLeer.length}{fallos.length ? ` · ${fallos.length} sin leer` : ""}</p>
      {fase === "leyendo" && <button type="button" className="btn-ghost self-start" onClick={() => { parar.current = true; }}>Detener después de este lote</button>}
      {final && <p className="text-sm">{final}</p>}
      {!!fallos.length && (
        <details open={fase === "listo"} className="text-xs">
          <summary className="cursor-pointer text-bad">{fallos.length} archivo(s) no se pudieron leer</summary>
          <ul className="mt-2 max-h-64 overflow-auto">{fallos.map((f, i) => <li key={i}><span className="font-mono">{f.archivo}</span>: {f.error}</li>)}</ul>
        </details>
      )}
      {fase === "listo" && (
        <div className="flex flex-wrap gap-2">
          <Link href={`/p/${codigo}/cargos`} className="btn">Ver los cargos</Link>
          <Link href={`/p/${codigo}/unidades#pendientes`} className="btn-ghost">Bandeja de nombres de unidad</Link>
        </div>
      )}
    </div>
  );
}
