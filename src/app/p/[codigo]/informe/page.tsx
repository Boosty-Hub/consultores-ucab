import Link from "next/link";
import { Modal } from "@/components/Modal";
import { notFound } from "next/navigation";
import { Aviso } from "@/components/Aviso";
import { Chip } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { diaCaracas, fechaCorta, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { ESTADOS_ENTREGABLE, type EstadoEntregable } from "@/lib/informe-campos";
import { crearEntregable } from "./actions";

export default async function Informe({ params, searchParams }: PageProps<"/p/[codigo]/informe">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  if (rol === "coordinacion") notFound();
  const esPm = rol === "socio_admin" || rol === "pm";
  const s = await supa();
  const e = s.schema("entregables");
  const [{ data: ents }, { data: secs }, { data: vers }, { data: hitos }, { data: cat }] = await Promise.all([
    e.from("entregable").select("id, codigo, titulo, estado, actualizado_en, hito_id").eq("proyecto_id", p.id).order("numero"),
    e.from("seccion").select("entregable_id, estado").eq("proyecto_id", p.id),
    e.from("version").select("id, entregable_id, etiqueta, congelado_en").eq("proyecto_id", p.id).order("numero", { ascending: false }),
    s.schema("core").from("hito").select("id, titulo, fecha").eq("proyecto_id", p.id).order("fecha"),
    s.schema("core").from("catalogo_proyecto").select("nombre").eq("proyecto_id", p.id).eq("tipo", "seccion_informe").eq("activo", true).order("orden"),
  ]);
  const [{ data: pubs }, { data: obs }] = await Promise.all([
    e.from("publicacion").select("id, version_id, retirada_en").eq("proyecto_id", p.id),
    e.from("observacion").select("publicacion_id").eq("proyecto_id", p.id).eq("estado", "abierta"),
  ]);
  const entDeVer = new Map((vers ?? []).map((v) => [v.id, v.entregable_id]));
  const entDePub = new Map((pubs ?? []).map((x) => [x.id, entDeVer.get(x.version_id)]));
  const enPortal = new Set((pubs ?? []).filter((x) => !x.retirada_en).map((x) => entDeVer.get(x.version_id)));
  const obsDe = (eid: string) => (obs ?? []).filter((o) => entDePub.get(o.publicacion_id) === eid).length;
  const base = `/p/${p.codigo}`;
  const hito = new Map((hitos ?? []).map((h) => [h.id, h]));
  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex max-w-3xl flex-col gap-1">
        <h2 className="font-display text-lg font-semibold">Informe</h2>
        <p className="text-sm text-muted">
          Cada entregable se arma por secciones; cada párrafo lleva los hallazgos validados que lo sostienen, y los datos de los módulos se insertan vivos
          hasta que se congela una versión. Las notas internas nunca salen al cliente.
        </p>
      </div>
        {esPm && (
          <Modal boton="Nuevo entregable" titulo="Nuevo entregable">
        <form action={crearEntregable} className="flex flex-col gap-3 text-sm">
          <input type="hidden" name="ruta" value={`${base}/informe`} />
          <input type="hidden" name="proyecto_id" value={p.id} />
          <div className="flex flex-wrap gap-3">
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-muted">Título<input name="titulo" required minLength={3} className="input" placeholder="Informe de diagnóstico" /></label>
            <label className="flex flex-col gap-1 text-xs text-muted">Hito (opcional)<select name="hito_id" className="input max-w-64"><option value="">—</option>{(hitos ?? []).map((h) => <option key={h.id} value={h.id}>{h.titulo}</option>)}</select></label>
          </div>
          <p className="text-xs text-muted">
            {cat?.length ? <>Nace con las {cat.length} secciones del catálogo: {cat.map((c) => c.nombre).join(" · ")}.</> : <>El proyecto no tiene secciones en su catálogo: nace vacío.</>}{" "}
            <Link className="text-accent" href={`${base}/catalogos`}>Cambiar en Catálogos →</Link>
          </p>
          <button className="btn self-start">Crear</button>
        </form>
          </Modal>
        )}
      </div>
      <div className="flex flex-col gap-3">
        {(ents ?? []).map((x) => {
          const ss = (secs ?? []).filter((y) => y.entregable_id === x.id);
          const v = (vers ?? []).find((y) => y.entregable_id === x.id);
          const st = ESTADOS_ENTREGABLE[x.estado as EstadoEntregable];
          return (
            <Link key={x.id} href={`${base}/informe/${x.id}`} className="card flex flex-wrap items-center gap-x-4 gap-y-1 p-4 hover:border-accent">
              <span className="font-mono text-xs text-muted">{x.codigo}</span>
              <b className="min-w-0 flex-1">{x.titulo}</b>
              <Chip tono={st.tono}>{st.label}</Chip>
              {enPortal.has(x.id) && <Chip tono="info">En el portal</Chip>}
              {obsDe(x.id) > 0 && <Chip tono="bad">{obsDe(x.id)} observación(es) del cliente</Chip>}
              <span className="text-xs text-muted">{ss.filter((y) => y.estado === "validado").length} de {ss.length} secciones validadas · {v ? `última versión ${v.etiqueta} (${fechaCorta(diaCaracas(v.congelado_en))})` : "sin versiones"}{x.hito_id && hito.get(x.hito_id) ? ` · hito: ${hito.get(x.hito_id)!.titulo}` : ""}</span>
            </Link>
          );
        })}
        {!ents?.length && <div className="card p-5 text-sm text-muted">Todavía no hay entregables.{esPm ? " Crea el primero con «Nuevo entregable»." : " Los crea un socio o el PM."}</div>}
      </div>
    </>
  );
}
