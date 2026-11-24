"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { supaNavegador } from "@/lib/supabase/browser";
import { registrarEntrega } from "../actions";

const PERMITIDOS = /\.(pdf|docx?|xlsx?|pptx?|csv|txt|png|jpe?g)$/i;
const MAX = 50 * 1024 * 1024;

async function sha256(f: File) {
  const buf = await crypto.subtle.digest("SHA-256", await f.arrayBuffer());
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
const sanear = (n: string) => n.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^A-Za-z0-9._-]+/g, "_").slice(-80);

/** Sube uno o varios archivos a cuarentena y los registra. UCAB los revisa antes de usarlos. */
export function SubirEntrega({ proyectoId, requerimientoId, ruta }: { proyectoId: string; requerimientoId: string; ruta: string }) {
  const router = useRouter();
  const [archivos, setArchivos] = useState<File[]>([]);
  const [confirmo, setConfirmo] = useState(false);
  const [comentario, setComentario] = useState("");
  const [estado, setEstado] = useState<{ tipo: "ok" | "error" | "subiendo"; msg: string } | null>(null);

  const subir = async () => {
    const malos = archivos.filter((f) => !PERMITIDOS.test(f.name) || f.size > MAX);
    if (malos.length) { setEstado({ tipo: "error", msg: `No se pueden subir: ${malos.map((f) => f.name).join(", ")}. Usa PDF, Word, Excel, PowerPoint, CSV o imagen, de hasta 50 MB.` }); return; }
    const s = supaNavegador();
    const errores: string[] = [];
    for (const [i, f] of archivos.entries()) {
      setEstado({ tipo: "subiendo", msg: `Subiendo ${i + 1} de ${archivos.length}: ${f.name}` });
      const hash = await sha256(f);
      const path = `${proyectoId}/${requerimientoId}/${hash.slice(0, 16)}-${sanear(f.name)}`;
      const up = await s.storage.from("cuarentena").upload(path, f, { contentType: f.type || "application/octet-stream", upsert: false });
      if (up.error && !/exists/i.test(up.error.message)) { errores.push(`${f.name}: ${up.error.message}`); continue; }
      const r = await registrarEntrega({ requerimiento: requerimientoId, path, nombre: f.name, mime: f.type, tamano: f.size, sha256: hash, comentario, ruta });
      if (!r.ok) errores.push(`${f.name}: ${r.error}`);
    }
    if (errores.length) setEstado({ tipo: "error", msg: errores.join(" · ") });
    else { setEstado({ tipo: "ok", msg: "Recibido. UCAB lo revisará y te confirmará aquí." }); setArchivos([]); setComentario(""); setConfirmo(false); }
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-dashed border-line p-3">
      <input type="file" multiple accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,.png,.jpg,.jpeg" aria-label="Elegir archivos"
        onChange={(e) => { setArchivos(Array.from(e.target.files ?? [])); setEstado(null); }} className="text-sm" />
      {archivos.length > 0 && (
        <>
          <input value={comentario} onChange={(e) => setComentario(e.target.value)} maxLength={500} className="input" placeholder="Comentario para UCAB (opcional)" aria-label="Comentario" />
          <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={confirmo} onChange={(e) => setConfirmo(e.target.checked)} className="mt-0.5" /> Confirmo que el archivo no tiene marcas de agua ni datos personales que no se hayan pedido.</label>
          <button type="button" className="btn self-start" disabled={!confirmo || estado?.tipo === "subiendo"} onClick={subir}>
            Entregar {archivos.length > 1 ? `${archivos.length} archivos` : "archivo"}
          </button>
        </>
      )}
      {estado && <p className={`text-xs ${estado.tipo === "error" ? "text-bad" : estado.tipo === "ok" ? "text-ok" : "text-muted"}`} role="status">{estado.msg}</p>}
    </div>
  );
}
