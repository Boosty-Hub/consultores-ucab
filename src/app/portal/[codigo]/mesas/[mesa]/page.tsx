import Link from "next/link";
import { notFound } from "next/navigation";
import { Aviso } from "@/components/Aviso";
import { Chip } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { fechaCorta } from "@/lib/datos";
import { requerirCliente } from "@/lib/sesion";
import { fechaHora } from "@/lib/usuarios";
import { CLASES_DECISION, ESTADOS_DECISION, VEREDICTOS_MINUTA, fechaMesa } from "@/lib/mesas";
import { confirmarMinuta, pedirEnlaceConfirmar } from "../../actions";

type Datos = {
  mesa: { id: string; codigo: string; titulo: string; objetivo: string | null; fecha: string | null; lugar: string | null; minuta: string; publicada_en: string; plazo: string | null };
  decisiones: { codigo: string; clase: string; tema: string | null; pregunta: string; opciones: string[]; opcion_elegida: number | null; resultado: string | null; criterio_comite: string | null; estado: string; responsable: string | null; vence: string | null }[];
  confirmaciones: { nombre: string; veredicto: string; comentario: string | null; en: string; yo: boolean }[];
  yo: { comite: boolean; reciente: boolean; respondio: boolean };
};

/** Minuta de una mesa, como la ve el cliente, y la confirmación del comité. */
export default async function MinutaPortal({ params, searchParams }: PageProps<"/portal/[codigo]/mesas/[mesa]">) {
  await requerirCliente();
  const { codigo, mesa } = await params;
  const sp = await searchParams;
  const s = await supa();
  const { data, error } = await s.schema("portal").rpc("mesa_minuta", { p_mesa: mesa });
  if (error || !data) notFound();
  const d = data as Datos;
  const ruta = `/portal/${codigo.toUpperCase()}/mesas/${mesa}`;
  const grupos = Object.entries(CLASES_DECISION).map(([k, v]) => [v.label, d.decisiones.filter((x) => x.clase === k)] as const).filter(([, xs]) => xs.length);
  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-col gap-1">
        <Link href={`/portal/${codigo.toUpperCase()}/mesas`} className="text-xs text-muted">Mesas /</Link>
        <h1 className="font-display text-xl font-semibold">{d.mesa.titulo}</h1>
        <p className="text-sm text-muted">{d.mesa.codigo} · {fechaMesa(d.mesa.fecha)}{d.mesa.lugar ? ` · ${d.mesa.lugar}` : ""}</p>
        {d.mesa.objetivo && <p className="text-sm">{d.mesa.objetivo}</p>}
      </div>

      <section className="card flex flex-col gap-2 p-5">
        <h2 className="font-display font-semibold">Minuta</h2>
        <div className="whitespace-pre-line text-sm leading-relaxed">{d.mesa.minuta}</div>
      </section>

      {grupos.map(([titulo, xs]) => (
        <section key={titulo} className="card flex flex-col gap-3 p-5">
          <h2 className="font-display font-semibold">{titulo === "Decisión" ? "Decisiones" : titulo === "Acción" ? "Acciones" : titulo === "Acuerdo" ? "Acuerdos" : "Pendientes"}</h2>
          {xs.map((x) => (
            <div key={x.codigo} className="flex flex-col gap-1 border-t border-line pt-3 text-sm first:border-0 first:pt-0">
              <span className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs text-accent">{x.codigo}</span><Chip tono={ESTADOS_DECISION[x.estado].tono}>{ESTADOS_DECISION[x.estado].label}</Chip>{x.tema && <span className="text-xs text-muted">{x.tema}</span>}</span>
              <span className="font-medium">{x.pregunta}</span>
              {x.opcion_elegida !== null && x.opciones[x.opcion_elegida] && <span>Opción elegida: <b>{x.opciones[x.opcion_elegida]}</b></span>}
              {x.resultado && <span>{x.resultado}</span>}
              {x.criterio_comite && <span className="text-muted">Criterio del comité: {x.criterio_comite}</span>}
              {x.clase === "accion" && <span className="text-muted">{x.responsable ?? "Responsable por definir"}{x.vence ? ` · para el ${fechaCorta(x.vence)}` : ""}</span>}
            </div>
          ))}
        </section>
      ))}

      <section className="card flex flex-col gap-3 p-5">
        <h2 className="font-display font-semibold">Confirmación del comité</h2>
        {d.mesa.plazo && <p className="text-sm text-muted">Plazo: {fechaCorta(d.mesa.plazo)}. Sin respuesta en el plazo, vale lo registrado en la sesión.</p>}
        {d.confirmaciones.map((c, i) => (
          <p key={i} className="flex flex-wrap items-center gap-2 text-sm"><Chip tono={VEREDICTOS_MINUTA[c.veredicto].tono}>{VEREDICTOS_MINUTA[c.veredicto].label}</Chip><span>{c.yo ? "Tú" : c.nombre}</span><span className="text-xs text-muted">{fechaHora(c.en)}</span>{c.comentario && <span className="w-full text-muted">«{c.comentario}»</span>}</p>
        ))}
        {d.yo.comite && !d.yo.respondio && (d.yo.reciente ? (
          <form action={confirmarMinuta} className="flex flex-col gap-3 border-t border-line pt-3 text-sm">
            <input type="hidden" name="ruta" value={ruta} /><input type="hidden" name="mesa" value={d.mesa.id} />
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1 text-xs font-medium text-muted">¿La minuta recoge lo tratado?</legend>
              {Object.entries(VEREDICTOS_MINUTA).map(([k, v]) => <label key={k} className="flex items-center gap-2"><input type="radio" name="veredicto" value={k} required /> {v.label}</label>)}
            </fieldset>
            <label className="flex flex-col gap-1 text-xs text-muted">Comentario (obligatorio si no validas tal cual)<textarea name="comentario" rows={3} maxLength={3000} className="input" /></label>
            <p className="text-xs text-muted">Lo que envías no se edita. Queda registrado quién respondió y cuándo.</p>
            <button className="btn self-start">Enviar mi respuesta</button>
          </form>
        ) : (
          <form action={pedirEnlaceConfirmar} className="flex flex-col gap-2 border-t border-line pt-3">
            <input type="hidden" name="ruta" value={ruta} />
            <p className="text-sm">Para confirmar necesitamos verificar que eres tú: te enviamos un enlace a tu correo y, al abrirlo en este navegador, vuelves aquí para responder.</p>
            <button className="btn self-start">Recibir el enlace para confirmar</button>
          </form>
        ))}
        {!d.yo.comite && !d.confirmaciones.length && <p className="text-sm text-muted">El comité aún no ha respondido.</p>}
      </section>
    </>
  );
}
