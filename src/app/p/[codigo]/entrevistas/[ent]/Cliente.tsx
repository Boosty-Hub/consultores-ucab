"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { supaNavegador } from "@/lib/supabase/browser";
import { procesarIngesta, type ResultadoIngesta } from "../actions";

async function sha256(buf: ArrayBuffer) {
  const h = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const EXTENSIONES = ["json", "txt", "md", "docx", "vtt", "srt"];
const TIPOS: Record<string, string> = {
  json: "application/json",
  txt: "text/plain",
  md: "text/plain",
  vtt: "text/vtt",
  srt: "text/plain",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export function CargaTranscripcion({ entrevistaId, proyectoId, ruta }: { entrevistaId: string; proyectoId: string; ruta: string }) {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [estado, setEstado] = useState<string | null>(null);
  const [res, setRes] = useState<ResultadoIngesta | null>(null);
  const [pendiente, start] = useTransition();
  const router = useRouter();

  async function subir() {
    if (!archivo) return;
    setRes(null);
    setEstado("Leyendo el archivo…");
    const buf = await archivo.arrayBuffer();
    const hash = await sha256(buf);
    const ext = (archivo.name.toLowerCase().split(".").pop() ?? "").replace(/[^a-z0-9]/g, "");
    if (!EXTENSIONES.includes(ext)) {
      setEstado(null);
      setRes({ ok: false, error: "Formato no admitido. Usa el JSON de Fireflies o una transcripción en .txt, .docx, .vtt o .srt." });
      return;
    }
    const tipo = TIPOS[ext] ?? "application/octet-stream";
    const path = `${proyectoId}/${entrevistaId}/${hash}.${ext}`;
    setEstado("Subiendo al almacenamiento privado…");
    const s = supaNavegador();
    const { error } = await s.storage.from("evidencia").upload(path, new Blob([buf], { type: tipo }), { upsert: true, contentType: tipo });
    if (error) {
      setEstado(null);
      setRes({ ok: false, error: `No se pudo subir: ${error.message}` });
      return;
    }
    setEstado("Validando la transcripción…");
    start(async () => {
      const r = await procesarIngesta(entrevistaId, path, hash, ruta);
      setEstado(null);
      setRes(r);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <input
          id="archivo"
          type="file"
          accept=".json,.txt,.docx,.vtt,.srt,application/json,text/plain"
          onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
          className="text-sm file:mr-3 file:rounded-lg file:border file:border-line file:bg-surface file:px-3 file:py-1.5 file:text-sm"
        />
        <button className="btn" disabled={!archivo || pendiente || !!estado} onClick={subir} type="button">
          Cargar y validar
        </button>
      </div>
      {estado && <p className="text-sm text-muted">{estado}</p>}
      {res && !res.ok && (
        <div className="rounded-lg bg-bad-soft p-3 text-sm text-bad">
          <b>Archivo rechazado.</b>
          {res.error && <p>{res.error}</p>}
          {res.motivos && <ul className="mt-1 list-disc pl-5">{res.motivos.map((m) => <li key={m}>{m}</li>)}</ul>}
          <p className="mt-1 text-xs">No se gastó IA. Corrige y vuelve a subir.</p>
        </div>
      )}
      {res?.ok && <div className="rounded-lg bg-ok-soft p-3 text-sm text-ok">Transcripción válida. Ahora indica quién es quién y procésala.</div>}
    </div>
  );
}

/** Refresca la página cada 5 s mientras la minuta se genera. */
export function RefrescoAuto({ activo }: { activo: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!activo) return;
    const t = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(t);
  }, [activo, router]);
  return null;
}

export function CopiarTexto({ texto }: { texto: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className="btn-ghost"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(texto);
          setOk(true);
          setTimeout(() => setOk(false), 2000);
        } catch {
          setOk(false);
        }
      }}
    >
      {ok ? "Copiada" : "Copiar como texto"}
    </button>
  );
}
