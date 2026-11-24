"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { supaNavegador } from "@/lib/supabase/browser";
import { registrarDocumento } from "./actions";

async function sha256(buf: ArrayBuffer) {
  const h = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const TIPOS = [
  ["propuesta", "Propuesta"],
  ["metodologia", "Metodología"],
  ["calendario", "Calendario / cronograma"],
  ["instrumento", "Instrumento / guion"],
  ["presentacion", "Presentación"],
  ["otro", "Otro"],
];

export function SubirDocumento({ proyectoId, ruta, requerimientos }: { proyectoId: string; ruta: string; requerimientos: { id: string; bloque: string; descripcion: string }[] }) {
  const [categoria, setCategoria] = useState<"proyecto" | "cliente">("proyecto");
  const [archivos, setArchivos] = useState<File[]>([]);
  const [tipo, setTipo] = useState("propuesta");
  const [req, setReq] = useState("");
  const [notas, setNotas] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const router = useRouter();

  async function subir() {
    if (!archivos.length) return;
    setOcupado(true);
    setMsg(null);
    const s = supaNavegador();
    let ok = 0;
    const errores: string[] = [];
    for (const f of archivos) {
      const buf = await f.arrayBuffer();
      const hash = await sha256(buf);
      const limpio = f.name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\-]+/g, "_");
      const path = `${proyectoId}/${categoria}/${hash.slice(0, 16)}-${limpio}`;
      const up = await s.storage.from("documentos").upload(path, new Blob([buf], { type: f.type || "application/octet-stream" }), { upsert: true, contentType: f.type || undefined });
      if (up.error) { errores.push(`${f.name}: ${up.error.message}`); continue; }
      const r = await registrarDocumento({
        proyecto_id: proyectoId, categoria, tipo: categoria === "proyecto" ? tipo : null, requerimiento_id: categoria === "cliente" && req ? req : null,
        titulo: f.name.replace(/\.[^.]+$/, ""), archivo_path: path, nombre_archivo: f.name, mime: f.type, tamano: f.size, sha256: hash, notas: notas || null, ruta,
      });
      if (r.ok) ok++; else errores.push(`${f.name}: ${r.error}`);
    }
    setOcupado(false);
    setArchivos([]);
    setMsg({ ok: errores.length === 0, t: `${ok} archivo(s) cargado(s).${errores.length ? " " + errores.join(" · ") : ""}` });
    router.refresh();
  }

  return (
    <div className="card flex flex-col gap-4 p-5">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Categoría">
        {([["proyecto", "Documento del proyecto (interno)"], ["cliente", "Documento del cliente (A–F)"]] as const).map(([k, v]) => (
          <button key={k} type="button" role="radio" aria-checked={categoria === k} onClick={() => setCategoria(k)} className={categoria === k ? "btn" : "btn-ghost"}>{v}</button>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {categoria === "proyecto" ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="tipo" className="text-xs text-muted">Tipo</label>
            <select id="tipo" className="input" value={tipo} onChange={(e) => setTipo(e.target.value)}>{TIPOS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </div>
        ) : (
          <div className="flex flex-col gap-1.5 md:col-span-2">
            <label htmlFor="req" className="text-xs text-muted">Responde al requerimiento</label>
            <select id="req" className="input" value={req} onChange={(e) => setReq(e.target.value)}>
              <option value="">Sin requerimiento específico</option>
              {requerimientos.map((r) => <option key={r.id} value={r.id}>{r.bloque} · {r.descripcion}</option>)}
            </select>
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="notas" className="text-xs text-muted">Nota (opcional)</label>
          <input id="notas" className="input" value={notas} onChange={(e) => setNotas(e.target.value)} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <input id="archivos" type="file" multiple onChange={(e) => setArchivos([...(e.target.files ?? [])])} className="text-sm file:mr-3 file:rounded-lg file:border file:border-line file:bg-surface file:px-3 file:py-1.5 file:text-sm" />
        <button className="btn" type="button" disabled={!archivos.length || ocupado} onClick={subir}>{ocupado ? "Subiendo…" : "Subir"}</button>
      </div>
      {categoria === "cliente" && <p className="text-xs text-muted">Condición de entrega acordada: sin marcas de agua, sin identificadores institucionales y sin datos personales.</p>}
      {msg && <p className={`text-sm ${msg.ok ? "text-ok" : "text-bad"}`}>{msg.t}</p>}
    </div>
  );
}
