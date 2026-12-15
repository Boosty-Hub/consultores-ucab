import Link from "next/link";
import { notFound } from "next/navigation";
import { Aviso } from "@/components/Aviso";
import { BloqueInforme } from "@/components/Informe";
import { Chip } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { diaCaracas, fechaCorta } from "@/lib/datos";
import type { EntregableR } from "@/lib/informe-campos";
import { requerirCliente } from "@/lib/sesion";
import { ESTADOS_RONDA, type EstadoRonda } from "@/lib/validacion-campos";

type Pub = { documento: EntregableR & { etiqueta: string; congelado_en: string; hash: string }; validada: boolean; docx?: boolean; rondas: { id: string; numero: number; estado: EstadoRonda; resultado: string | null }[] };

/** Un entregable publicado, para leer. La validación se hace en su ronda (pestaña «Validación»). */
export default async function EntregablePortal({ params, searchParams }: PageProps<"/portal/[codigo]/informe/[pub]">) {
  await requerirCliente();
  const { codigo, pub } = await params;
  const sp = await searchParams;
  const s = await supa();
  const { data, error } = await s.schema("portal").rpc("entregable_publicado", { p_publicacion: pub });
  if (error || !data) notFound();
  const d = data as Pub;
  const doc = d.documento;
  const base = `/portal/${codigo.toUpperCase()}`;
  const ruta = `${base}/informe/${pub}`;
  const enCurso = d.rondas.find((r) => r.estado !== "cerrada");
  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="no-imprimir flex flex-wrap items-center gap-2 text-sm">
        <Link href={`${base}/informe`} className="text-xs text-muted">← Informe</Link>
        <span className="flex-1" />
        {d.docx && <a href={`${ruta}/word`} className="btn-ghost py-1 text-xs">Descargar en Word</a>}
        <a href={`${ruta}/pdf`} className="btn py-1 text-xs">Descargar PDF</a>
      </div>
      {enCurso && (
        <Link href={`${base}/validacion/${enCurso.id}`} className="no-imprimir flex flex-wrap items-center gap-2 rounded-md bg-accent-soft p-3 text-sm">
          <Chip tono={ESTADOS_RONDA[enCurso.estado].tono}>{ESTADOS_RONDA[enCurso.estado].label}</Chip> Esta versión está en la ronda de validación {enCurso.numero}. <b className="text-accent">Ir a la ronda →</b>
        </Link>
      )}
      <article className="informe flex flex-col gap-8">
        <header className="flex flex-col gap-1 border-b border-line pb-4">
          <span className="flex flex-wrap items-center gap-2 font-mono text-xs text-muted">{doc.codigo} · {doc.etiqueta}{d.validada && <Chip tono="ok">Validada por el comité</Chip>}</span>
          <h1 className="font-display text-2xl font-semibold">{doc.titulo}</h1>
          {doc.cliente && <p className="text-sm text-muted">{doc.cliente}</p>}
        </header>
        <nav className="no-imprimir flex flex-col gap-0.5 text-sm">{doc.secciones.map((sec) => <a key={sec.codigo} href={`#s-${sec.codigo}`} className="hover:text-accent">{sec.codigo}. {sec.titulo}</a>)}</nav>
        {doc.secciones.map((sec) => (
          <section key={sec.codigo} id={`s-${sec.codigo}`} className="informe-seccion flex flex-col gap-4">
            <h2 className="font-display text-xl font-semibold">{sec.codigo}. {sec.titulo}</h2>
            {sec.bloques.length ? sec.bloques.map((b, i) => <BloqueInforme key={i} b={b} />) : <p className="text-sm text-muted">Sección sin contenido.</p>}
          </section>
        ))}
        {d.rondas.filter((r) => r.estado === "cerrada").map((r) => (
          <p key={r.id} className="no-imprimir text-sm"><Link href={`${base}/validacion/${r.id}/acta`} className="text-accent">Acta de la ronda {r.numero} ({r.resultado === "validada" ? "validada" : "no validada"}) →</Link></p>
        ))}
        <footer className="border-t border-line pt-3 text-xs text-muted">Versión {doc.etiqueta} · {fechaCorta(diaCaracas(doc.congelado_en))} · huella <span className="break-all font-mono">{doc.hash}</span></footer>
      </article>
    </>
  );
}
