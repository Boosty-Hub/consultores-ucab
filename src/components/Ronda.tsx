import type { ReactNode } from "react";
import { Chip } from "@/components/ui";
import { BloqueInforme } from "@/components/Informe";
import { diaCaracas, fechaCorta } from "@/lib/datos";
import { CONSOLIDADO, ESTADOS_NOTA, ESTADOS_VALIDACION, HISTORIA, VEREDICTOS, diferenciaSeccion, extractoBloque, idBloque, type NotaR, type RondaDatos } from "@/lib/validacion-campos";

/** Piezas de la validación del comité que comparten el admin, el portal y el acta. */

const fecha = (iso: string | null | undefined) => (iso ? fechaCorta(diaCaracas(iso)) : "—");
const PUNTO: Record<string, string> = { valida: "bg-ok", ajustes: "bg-warn", no_valida: "border-2 border-bad bg-bad-soft" };

export function MatrizRonda({ d, nombres = true }: { d: RondaDatos; nombres?: boolean }) {
  const secs = d.documento.secciones.filter((s) => d.ronda.secciones.includes(s.codigo));
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[30rem] text-sm">
        <thead className="text-left text-xs text-muted">
          <tr className="border-b border-line">
            <th className="px-2 py-1">Sección</th>
            {d.integrantes.map((x, i) => <th key={x.perfil_id} className="px-2 py-1 text-center">{nombres ? x.nombre.split(" ")[0] : `Integrante ${i + 1}`}</th>)}
            <th className="px-2 py-1">Consolidado</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {secs.map((s) => {
            const c = d.consolidado[s.codigo] ?? "en_validacion";
            return (
              <tr key={s.codigo}>
                <td className="px-2 py-1.5">{s.codigo}. {s.titulo}</td>
                {d.integrantes.map((x) => {
                  const v = x.veredictos[s.codigo];
                  const visible = v && (x.estado === "enviada" || x.estado === "confirmada");
                  return (
                    <td key={x.perfil_id} className="px-2 py-1.5 text-center" title={visible ? VEREDICTOS[v].label : ESTADOS_VALIDACION[x.estado].label}>
                      <span className={`inline-block h-3 w-3 rounded-full ${visible ? PUNTO[v] : x.estado === "borrador" ? "bg-info" : "bg-line"}`} />
                      <span className="sr-only">{visible ? VEREDICTOS[v].label : ESTADOS_VALIDACION[x.estado].label}</span>
                    </td>
                  );
                })}
                <td className="px-2 py-1.5"><Chip tono={CONSOLIDADO[c].tono}>{CONSOLIDADO[c].label}</Chip></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-1 text-xs text-muted">Verde: valida · ámbar: con ajustes · borde rojo: no valida · azul: en borrador · gris: pendiente.</p>
    </div>
  );
}

export function NotaVista({ n, children }: { n: NotaR; children?: ReactNode }) {
  return (
    <div id={`n-${n.id}`} className="flex flex-col gap-1 rounded-md border border-line p-3 text-sm">
      <span className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <Chip tono={ESTADOS_NOTA[n.estado].tono}>{ESTADOS_NOTA[n.estado].label}</Chip>
        {n.tipo === "consulta" && <Chip tono="info">Consulta</Chip>}
        <span>{n.autor} · {fecha(n.publicada_en ?? n.creada_en)} · sobre {n.version}</span>
      </span>
      {n.ancla_texto && <span className="border-l-2 border-line pl-2 text-xs italic text-muted">«{n.ancla_texto}»</span>}
      <p className="whitespace-pre-line">{n.texto}</p>
      {n.respuesta && <p className="whitespace-pre-line rounded-md bg-surface-2 p-2"><span className="text-xs text-muted">Respuesta de UCAB · {fecha(n.respondida_en)}</span><br />{n.respuesta}</p>}
      {children}
    </div>
  );
}

/** Versión siguiente de una sección con sus cambios marcados: lo nuevo o cambiado lleva borde y «antes» plegable. */
export function SeccionConCambios({ d, codigo }: { d: RondaDatos; codigo: string }) {
  const antes = d.documento.secciones.find((s) => s.codigo === codigo);
  const despues = d.documento_final?.secciones.find((s) => s.codigo === codigo);
  if (!despues) return <p className="text-sm text-muted">La sección no está en la versión nueva.</p>;
  const dif = diferenciaSeccion(antes?.bloques ?? [], despues.bloques);
  return (
    <div className="flex flex-col gap-3">
      {!dif.cambia.size && !dif.quitados.length && <p className="text-xs text-muted">Sin cambios en esta sección.</p>}
      {despues.bloques.map((b, i) => {
        const k = idBloque(b, i);
        const cambio = dif.cambia.has(k);
        const previo = dif.cambia.get(k);
        return (
          <div key={k} className={cambio ? "flex flex-col gap-1 rounded-md border-l-4 border-warn bg-warn-soft/40 p-2" : ""}>
            {cambio && <span className="text-xs font-semibold text-warn">{previo ? "Cambió" : "Nuevo"}</span>}
            <BloqueInforme b={b} />
            {previo && <details className="text-xs text-muted"><summary className="cursor-pointer">Antes</summary><div className="mt-1 opacity-70"><BloqueInforme b={previo} /></div></details>}
          </div>
        );
      })}
      {dif.quitados.map((b, i) => <p key={i} className="rounded-md border-l-4 border-bad p-2 text-xs text-muted"><b>Se quitó:</b> {extractoBloque(b)}</p>)}
    </div>
  );
}

/** Acta de validación (spec-portal §5.4): se lee en pantalla, se imprime y va al paquete para Presidencia. */
export function ActaRonda({ d }: { d: RondaDatos }) {
  const vf = d.version_final ?? d.version;
  const secs = d.documento.secciones.filter((s) => d.ronda.secciones.includes(s.codigo));
  const cerrada = d.ronda.estado === "cerrada";
  return (
    <article className="informe flex flex-col gap-6">
      <header className="flex flex-col gap-1 border-b border-line pb-4">
        <span className="font-mono text-xs text-muted">{d.entregable.codigo} · Ronda {d.ronda.numero}</span>
        <h1 className="font-display text-2xl font-semibold">Acta de validación</h1>
        <p className="text-sm">{d.entregable.titulo}{d.proyecto.cliente ? ` · ${d.proyecto.cliente}` : ""}</p>
        {!cerrada && <p className="no-imprimir text-sm text-warn">Borrador del acta: la ronda no ha cerrado.</p>}
      </header>
      <section className="flex flex-col gap-2 text-sm">
        <p>Versión revisada: <b>{d.version.etiqueta}</b>{d.version_final && d.version_final.id !== d.version.id ? <> · versión final: <b>{d.version_final.etiqueta}</b></> : null}</p>
        <p>Ronda abierta el {fecha(d.ronda.abierta_en)}{d.ronda.confirmacion_en ? ` · confirmación desde el ${fecha(d.ronda.confirmacion_en)}` : ""}{d.ronda.cerrada_en ? ` · cerrada el ${fecha(d.ronda.cerrada_en)}` : ""}.</p>
        <p className="break-all text-xs text-muted">Huella SHA-256 de la versión {vf.etiqueta}: <span className="font-mono">{vf.hash}</span></p>
        {cerrada && d.ronda.resultado === "validada" && <p className="rounded-md bg-ok-soft p-3">El comité directivo valida el entregable en su versión {vf.etiqueta} para su presentación a Presidencia.</p>}
        {cerrada && d.ronda.resultado === "no_validada" && <p className="rounded-md bg-bad-soft p-3">La ronda cerró sin validar el entregable: las secciones no validadas se rehacen y vuelven a una ronda nueva.</p>}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="font-display text-lg font-semibold">Integrantes</h2>
        <ul className="flex flex-col gap-1 text-sm">
          {d.integrantes.map((x) => <li key={x.perfil_id}>{x.nombre} · {ESTADOS_VALIDACION[x.estado].label}{x.enviada_en ? ` · envió el ${fecha(x.enviada_en)}` : ""}{x.confirmada_en ? ` · confirmó el ${fecha(x.confirmada_en)}` : ""}</li>)}
        </ul>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="font-display text-lg font-semibold">Veredictos por sección</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[30rem] text-sm">
            <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="px-2 py-1">Sección</th>{d.integrantes.map((x) => <th key={x.perfil_id} className="px-2 py-1">{x.nombre.split(" ")[0]}</th>)}<th className="px-2 py-1">Consolidado</th><th className="px-2 py-1 text-right">Notas</th></tr></thead>
            <tbody className="divide-y divide-line">
              {secs.map((s) => (
                <tr key={s.codigo}>
                  <td className="px-2 py-1">{s.codigo}. {s.titulo}</td>
                  {d.integrantes.map((x) => { const v = x.estado === "enviada" || x.estado === "confirmada" ? x.veredictos[s.codigo] : undefined; return <td key={x.perfil_id} className="px-2 py-1">{v ? VEREDICTOS[v].corto : "—"}</td>; })}
                  <td className="px-2 py-1">{CONSOLIDADO[d.consolidado[s.codigo] ?? "en_validacion"].label}</td>
                  <td className="px-2 py-1 text-right tabular">{d.notas.filter((n) => n.seccion === s.codigo && n.estado !== "borrador").length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-semibold">Notas y respuestas</h2>
        {secs.map((s) => {
          const ns = d.notas.filter((n) => n.seccion === s.codigo && n.estado !== "borrador");
          if (!ns.length) return null;
          return <div key={s.codigo} className="flex flex-col gap-2"><b className="text-sm">{s.codigo}. {s.titulo}</b>{ns.map((n) => <NotaVista key={n.id} n={n} />)}</div>;
        })}
        {!d.notas.some((n) => n.estado !== "borrador") && <p className="text-sm text-muted">Sin notas.</p>}
      </section>
      {d.ronda.resumen && (
        <section className="flex flex-col gap-2">
          <h2 className="font-display text-lg font-semibold">Resumen ejecutivo</h2>
          <p className="whitespace-pre-line text-sm">{d.ronda.resumen}</p>
        </section>
      )}
      <section className="flex flex-col gap-2">
        <h2 className="font-display text-lg font-semibold">Historial</h2>
        <ul className="flex flex-col gap-0.5 text-xs">
          {d.historia.map((h, i) => <li key={i}>{fecha(h.en)} · {h.actor ?? "—"} {HISTORIA[h.accion] ?? h.accion}{typeof h.detalle.version === "string" ? ` ${h.detalle.version}` : ""}{typeof h.detalle.resultado === "string" ? ` (${h.detalle.resultado === "validada" ? "validada" : "no validada"})` : ""}</li>)}
        </ul>
      </section>
      <footer className="border-t border-line pt-3 text-xs text-muted">
        La confirmación con sesión reciente deja constancia electrónica de aceptación (quién y cuándo). No es una firma electrónica certificada; si se requiere firma con valor legal, el acta se firma aparte.
      </footer>
    </article>
  );
}
