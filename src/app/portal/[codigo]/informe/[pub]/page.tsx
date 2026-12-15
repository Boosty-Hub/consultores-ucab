import Link from "next/link";
import { notFound } from "next/navigation";
import { Aviso } from "@/components/Aviso";
import { BloqueInforme } from "@/components/Informe";
import { Imprimir } from "@/components/Imprimir";
import { Chip } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { diaCaracas, fechaCorta } from "@/lib/datos";
import type { EntregableR } from "@/lib/informe-campos";
import { requerirCliente } from "@/lib/sesion";
import { observarSeccion } from "../../actions";

type Obs = { id: string; seccion: string; tipo: "valida" | "observa"; texto: string | null; autor: string; mia: boolean; creado_en: string; estado: "abierta" | "atendida" | "no_procede"; respuesta: string | null; respondida_en: string | null };
type Pub = { documento: EntregableR & { etiqueta: string; congelado_en: string; hash: string }; recibe_observaciones: boolean; puedo_observar: boolean; docx?: boolean; observaciones: Obs[] };
const ESTADO = { abierta: { label: "Enviada al equipo", tono: "warn" }, atendida: { label: "Atendida", tono: "ok" }, no_procede: { label: "No procede", tono: "muted" } } as const;

/** Un entregable publicado: se lee como documento y, si eres del comité, cada sección se valida u observa. */
export default async function EntregablePortal({ params, searchParams }: PageProps<"/portal/[codigo]/informe/[pub]">) {
  const yo = await requerirCliente();
  const { codigo, pub } = await params;
  const sp = await searchParams;
  const s = await supa();
  const { data, error } = await s.schema("portal").rpc("entregable_publicado", { p_publicacion: pub });
  if (error || !data) notFound();
  const d = data as Pub;
  const doc = d.documento;
  const ruta = `/portal/${codigo.toUpperCase()}/informe/${pub}`;
  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="no-imprimir flex flex-wrap items-center gap-2 text-sm">
        <Link href={`/portal/${codigo.toUpperCase()}/informe`} className="text-xs text-muted">← Informe</Link>
        <span className="flex-1" />
        {d.docx && <a href={`${ruta}/word`} className="btn-ghost py-1 text-xs">Descargar en Word</a>}
        <Imprimir />
      </div>
      {d.puedo_observar && <p className="no-imprimir rounded-md bg-accent-soft p-3 text-sm">{yo.nombre.split(" ")[0]}, al final de cada sección puedes validarla o dejar una observación. El equipo responde cada observación y la respuesta aparece aquí.</p>}
      <article className="informe flex flex-col gap-8">
        <header className="flex flex-col gap-1 border-b border-line pb-4">
          <span className="font-mono text-xs text-muted">{doc.codigo} · {doc.etiqueta}</span>
          <h1 className="font-display text-2xl font-semibold">{doc.titulo}</h1>
          {doc.cliente && <p className="text-sm text-muted">{doc.cliente}</p>}
        </header>
        {doc.secciones.map((sec) => {
          const os = d.observaciones.filter((o) => o.seccion === sec.codigo);
          const validas = os.filter((o) => o.tipo === "valida");
          const yaValide = validas.some((o) => o.mia);
          return (
            <section key={sec.codigo} id={`s-${sec.codigo}`} className="informe-seccion flex flex-col gap-4">
              <h2 className="font-display text-xl font-semibold">{sec.codigo}. {sec.titulo}</h2>
              {sec.bloques.length ? sec.bloques.map((b, i) => <BloqueInforme key={i} b={b} />) : <p className="text-sm text-muted">Sección sin contenido.</p>}
              <div className="no-imprimir flex flex-col gap-2 rounded-md border border-line p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  {validas.length ? <Chip tono="ok">Validada por {validas.map((o) => o.autor).join(", ")}</Chip> : <Chip tono="muted">Sin validar</Chip>}
                </div>
                {os.filter((o) => o.tipo === "observa").map((o) => (
                  <div key={o.id} className="flex flex-col gap-1 border-l-2 border-line pl-3">
                    <span className="text-xs text-muted"><Chip tono={ESTADO[o.estado].tono}>{ESTADO[o.estado].label}</Chip> {o.autor} · {fechaCorta(diaCaracas(o.creado_en))}</span>
                    <p className="whitespace-pre-line">{o.texto}</p>
                    {o.respuesta && <p className="whitespace-pre-line rounded-md bg-surface-2 p-2"><span className="text-xs text-muted">Respuesta del equipo{o.respondida_en ? ` · ${fechaCorta(diaCaracas(o.respondida_en))}` : ""}</span><br />{o.respuesta}</p>}
                  </div>
                ))}
                {d.puedo_observar && (
                  <form action={observarSeccion} className="flex flex-col gap-2">
                    <input type="hidden" name="ruta" value={ruta} />
                    <input type="hidden" name="publicacion" value={pub} />
                    <input type="hidden" name="seccion" value={sec.codigo} />
                    <textarea name="texto" className="input min-h-16" placeholder="Observación sobre esta sección (qué falta, qué no es exacto, qué precisar)" aria-label={`Observación a la sección ${sec.codigo}`} />
                    <div className="flex flex-wrap gap-2">
                      <button name="tipo" value="observa" className="btn-ghost py-1 text-xs">Enviar observación</button>
                      {!yaValide && <button name="tipo" value="valida" className="btn py-1 text-xs">Validar la sección</button>}
                    </div>
                  </form>
                )}
                {!d.recibe_observaciones && <p className="text-xs text-muted">La revisión de esta versión está cerrada.</p>}
              </div>
            </section>
          );
        })}
        <footer className="border-t border-line pt-3 text-xs text-muted">Versión {doc.etiqueta} · {fechaCorta(diaCaracas(doc.congelado_en))} · huella <span className="break-all font-mono">{doc.hash}</span></footer>
      </article>
    </>
  );
}
