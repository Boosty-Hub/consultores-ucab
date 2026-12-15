import Link from "next/link";
import { BarraApilada, Chip, Seccion } from "@/components/ui";
import { Cifra, deEstaSemana, serieSemanal } from "@/components/datos";
import { supa } from "@/lib/supabase/server";
import { perfilActual } from "@/lib/sesion";
import { calor } from "@/lib/evidencia";
import { filtrosDe } from "@/lib/filtros";
import { ESTADOS_ENTREVISTA, ESTADOS_REQ, TIPOS_HITO, bloquesDe, diaCaracas, dimensionesDe, etiquetaDimension, fechaCorta, hoyCaracas, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";

type Alerta = { tono: "bad" | "warn" | "info"; titulo: string; detalle?: string; href: string; accion: string; peso: number };

const ACCIONES: Record<string, string> = {
  crear: "creó una entrevista", subir_documento: "subió un documento", descargar_documento: "descargó un documento",
  catalogo_agregar: "agregó a un catálogo", catalogo_editar: "editó un catálogo", catalogo_eliminar: "quitó un ítem de un catálogo", unidad_crear: "agregó una unidad", unidad_cargar: "cargó unidades", unidad_editar: "editó una unidad", unidad_eliminar: "eliminó una unidad", unidad_probar_nombres: "probó nombres de unidad", alias_asignar: "asignó un nombre de unidad", alias_ignorar: "ignoró un nombre de unidad", alias_agregar: "agregó nombres alternativos", alias_eliminar: "quitó un nombre alternativo", alertas_evaluar: "evaluó las reglas de cruce", alerta_descartar: "descartó una alerta", alerta_reabrir: "reabrió una alerta", alerta_convertir: "convirtió una alerta en hallazgo", reglas_cruce_editar: "ajustó las reglas de cruce", guion_documento: "adjuntó el documento de un guion", ver_documento_guion: "abrió el documento de un guion", cargos_importar: "importó descripciones de cargo", cargos_cruzar: "cruzó los cargos con las unidades", cargo_editar: "corrigió un cargo", cargo_eliminar: "eliminó un cargo", plantilla_lectura_guardar: "ajustó la plantilla de lectura", alias_sugerencias: "aceptó sugerencias de unidad", dotacion_importar: "importó una tabla de dotación", dotacion_cruzar: "cruzó la dotación con las unidades", dotacion_eliminar: "eliminó una tabla de dotación", plantilla_tabla_eliminar: "eliminó una plantilla de mapeo", procesos_importar: "importó una fuente de procesos", registros_importar: "importó una fuente de gestión", duda_crear: "registró una duda", duda_resolver: "respondió una duda", duda_descartar: "descartó una duda", duda_reabrir: "reabrió una duda", duda_reasignar: "reasignó una duda", informe_crear: "creó un entregable", informe_seccion: "editó una sección del informe", informe_bloque: "editó el contenido del informe", informe_estado: "cambió el estado del informe", informe_congelar: "congeló una versión del informe", informe_eliminar: "eliminó un entregable", informe_publicar: "publicó el informe en el portal", informe_publicacion_retirar: "retiró el informe del portal", informe_publicacion_cerrar: "cerró el informe a observaciones", informe_publicacion_abrir: "reabrió el informe a observaciones", informe_responder_observacion: "respondió una observación del cliente", portal_validar_seccion: "validó una sección (cliente)", portal_observar_seccion: "observó una sección (cliente)", informe_descargar_docx: "descargó el informe en Word", portal_descargar_docx: "descargó el informe en Word (cliente)", informe_word_activar: "permitió al cliente descargar el Word", informe_word_desactivar: "desactivó la descarga en Word", ronda_abrir: "abrió una ronda de validación", ronda_enviar: "envió su validación (cliente)", ronda_todas_enviaron: "recibió todas las validaciones de una ronda", ronda_nota_responder: "respondió una nota del comité", ronda_confirmacion: "pasó una ronda a confirmación", ronda_confirmar: "confirmó los ajustes (cliente)", ronda_cerrar: "cerró una ronda de validación", ronda_cancelar: "canceló una ronda de validación", ronda_reabrir_validacion: "reabrió la validación de una integrante", ronda_resumen: "editó el resumen ejecutivo de una ronda", portal_descargar_paquete: "descargó el paquete para Presidencia (cliente)", portal_descargar_acta: "descargó un acta (cliente)", portal_descargar_pdf: "descargó el informe en PDF (cliente)", informe_descargar_pdf: "descargó el informe en PDF", informe_descargar_paquete: "descargó el paquete para Presidencia", informe_descargar_acta: "descargó un acta de validación", registros_eliminar: "eliminó una fuente de gestión", registros_cruzar: "cruzó los registros de gestión con las unidades", registros_parametros: "ajustó las horas de un estudio de carga", indicadores_obligatorios: "ajustó los campos exigidos a los indicadores", indicadores_pedir: "pidió al cliente datos de indicadores", indicador_calculo: "enlazó un indicador con la dotación", procesos_manda: "eligió la fuente de procesos que manda", procesos_eliminar: "eliminó una fuente de procesos", procesos_cruzar: "cruzó los procesos con las unidades", procesos_proponer: "propuso ejecutores por cruce", procesos_ia: "pidió a la IA la matriz de procesos", procesos_ia_sin_clave: "intentó la matriz con IA (falta la clave)", asignacion_confirmada: "confirmó un ejecutor", asignacion_descartada: "descartó un ejecutor", asignacion_propuesta: "devolvió un ejecutor a propuesta", asignacion_confirmar_varias: "confirmó varias propuestas de ejecutor", asignacion_manual: "agregó un ejecutor", proceso_dueno: "corrigió el dueño de un proceso", comites_cargar: "cargó comités", aprobaciones_cargar: "cargó niveles de aprobación", gobierno_cruzar: "cruzó el gobierno con las unidades", comite_eliminar: "eliminó un comité", aprobaciones_eliminar: "quitó niveles de aprobación", composicion_eliminar: "quitó la composición de comités de una fuente",
  minuta_ia: "procesó una transcripción con IA", minuta_ia_sin_clave: "intentó procesar con IA (falta la clave)", sintesis_ia: "generó el resumen general con IA", sintesis_ia_sin_clave: "intentó el resumen general con IA (falta la clave)", sintesis_revisada: "revisó el resumen general", minuta_manual: "abrió una minuta manual", revisar_minuta: "revisó una minuta", mapa_hablantes: "mapeó hablantes",
  crear_hallazgo: "registró un hallazgo", promover_hallazgo: "llevó un hallazgo al banco", hallazgo_validado: "validó un hallazgo", hallazgo_descartado: "descartó un hallazgo",
  hallazgo_fusionado: "fusionó hallazgos", editar_hallazgo: "editó un hallazgo", estado_requerimiento: "cambió un requerimiento", agregar_requerimientos: "agregó requerimientos",
  sesion_semanal: "actualizó la sesión semanal", crear_hito: "agregó un hito", editar_hito: "actualizó un hito", cobertura_entrevista: "marcó cobertura de preguntas",
  ficha_entrevista: "actualizó la ficha de una entrevista", crear_guion: "creó un guion", editar_ficha: "editó la ficha del proyecto", editar_criterios_estructura: "cambió los criterios de estructura", copiar_plantillas: "copió plantillas",
  agregar_preguntas_guia: "agregó preguntas guía", estado_guion: "cambió el estado de un guion", crear_usuario: "creó una cuenta", roles_cliente: "cambió roles del cliente", asignar_proyecto: "asignó un miembro", crear_area: "agregó un área", crear_proyecto: "creó el proyecto", regenerar_semanas: "regeneró el calendario",
};

const dias = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000);

export default async function Panorama({ params }: PageProps<"/p/[codigo]">) {
  const { codigo } = await params;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const esPm = rol === "socio_admin" || rol === "pm";
  const veEvidencia = rol !== "coordinacion";
  const f = await filtrosDe(p.codigo);
  const hoy = hoyCaracas();
  const base = `/p/${p.codigo}`;
  const s = await supa();
  const ev = s.schema("evidencia");
  const [ents, reqs, docs, hall, fuentes, pgs, vinc, areas, cob, preg, fases, hitos, eventos, perfiles] = await Promise.all([
    ev.from("entrevista").select("id, codigo, serie, area_id, area, estado, fecha, guion_id, actualizado_en").eq("proyecto_id", p.id),
    ev.from("requerimiento").select("id, bloque, estado, fecha_solicitud, actualizado_en").eq("proyecto_id", p.id),
    ev.from("documento").select("id, categoria, creado_en").eq("proyecto_id", p.id),
    ev.from("hallazgo").select("id, dimension, estado, area_id, creado_en, origen").eq("proyecto_id", p.id),
    ev.from("hallazgo_fuente").select("hallazgo_id, tipo, cita_verificada, entrevista_id").eq("proyecto_id", p.id),
    s.schema("entregables").from("pregunta_guia").select("id, codigo, estado").eq("proyecto_id", p.id).eq("estado", "activa"),
    ev.from("hallazgo_pregunta").select("hallazgo_id, pregunta_guia_id").eq("proyecto_id", p.id),
    s.schema("core").from("area").select("id, codigo, nombre").eq("proyecto_id", p.id).order("orden").order("codigo"),
    ev.from("entrevista_cobertura").select("entrevista_id, pregunta_id, estado").eq("proyecto_id", p.id),
    ev.from("pregunta").select("id, critica, seccion_id").eq("proyecto_id", p.id).eq("critica", true),
    s.schema("core").from("fase").select("id, orden, nombre, inicio, fin").eq("proyecto_id", p.id).order("orden"),
    s.schema("core").from("hito").select("id, tipo, titulo, fecha, estado").eq("proyecto_id", p.id).order("fecha"),
    esPm ? s.schema("auditoria").from("evento").select("id, en, actor, accion, objeto").eq("proyecto_id", p.id).order("en", { ascending: false }).limit(8) : Promise.resolve({ data: [] as { id: number; en: string; actor: string | null; accion: string; objeto: string | null }[] }),
    s.schema("core").from("perfil").select("id, nombre"),
  ]);

  const yo = await perfilActual();
  const { data: dudasYo } = yo ? await s.schema("org").from("decision_pendiente").select("codigo").eq("proyecto_id", p.id).eq("estado", "abierta").eq("asignada_a", yo.id) : { data: [] };
  const misDudas = dudasYo ?? [];
  const { count: obsCliente } = veEvidencia ? await s.schema("entregables").from("nota").select("id", { count: "exact", head: true }).eq("proyecto_id", p.id).eq("estado", "por_revisar") : { count: 0 };
  // Filtros globales: área y dimensión
  const enArea = (x: { area_id: string | null }) => !f.area || x.area_id === f.area;
  const E = (ents.data ?? []).filter((e) => e.estado !== "cancelada");
  const EE = E.filter((e) => e.serie === "E" && enArea(e));
  const realizada = (e: { estado: string }) => !["por_agendar", "agendada"].includes(e.estado);
  const H = (hall.data ?? []).filter((h) => (h.estado === "propuesto" || h.estado === "validado") && enArea(h) && (!f.dim || h.dimension === f.dim));
  const idsH = new Set(H.map((h) => h.id));
  const F = (fuentes.data ?? []).filter((x) => idsH.has(x.hallazgo_id));
  const citasEnt = F.filter((x) => x.tipo === "entrevista");
  const R = reqs.data ?? [];
  const resueltos = R.filter((r) => r.estado !== "solicitado");
  const vencidos = R.filter((r) => r.estado === "solicitado" && r.fecha_solicitud && dias(r.fecha_solicitud, hoy) > 14);
  const A = areas.data ?? [];
  const valDe = new Map((hall.data ?? []).map((h) => [h.id, h.estado]));
  const pgEstado = (pgs.data ?? []).map((q) => {
    const hs = (vinc.data ?? []).filter((v) => v.pregunta_guia_id === q.id && ["propuesto", "validado"].includes(valDe.get(v.hallazgo_id) ?? ""));
    const val = hs.filter((v) => valDe.get(v.hallazgo_id) === "validado").length;
    return { q, nivel: val >= 2 ? "sostenida" : hs.length ? "debil" : "sin" };
  });
  const criticas = new Set((preg.data ?? []).map((q) => q.id));
  const cobCrit = (cob.data ?? []).filter((c) => criticas.has(c.pregunta_id));

  // ───── Qué requiere atención ─────
  const al: Alerta[] = [];
  const porRevisar = E.filter((e) => e.estado === "minuta_borrador");
  const viejas = porRevisar.filter((e) => dias(diaCaracas(e.actualizado_en), hoy) >= 2);
  if (porRevisar.length) al.push({ tono: viejas.length ? "bad" : "warn", titulo: `${porRevisar.length} minuta(s) por revisar`, detalle: porRevisar.map((e) => e.codigo).join(", ") + (viejas.length ? ` · ${viejas.length} con 2 días o más` : ""), href: `${base}/entrevistas?estado=minuta_borrador`, accion: "Revisar", peso: viejas.length ? 9 : 6 });
  const errIa = E.filter((e) => e.estado === "error_ia");
  if (errIa.length) al.push({ tono: "bad", titulo: `${errIa.length} minuta(s) con error de IA`, detalle: errIa.map((e) => e.codigo).join(", "), href: `${base}/entrevistas/${errIa[0].codigo}`, accion: "Ver", peso: 8 });
  const sinTrans = E.filter((e) => e.estado === "realizada" && dias(diaCaracas(e.actualizado_en), hoy) >= 2);
  if (sinTrans.length) al.push({ tono: "warn", titulo: `${sinTrans.length} entrevista(s) realizadas sin transcripción`, detalle: sinTrans.map((e) => e.codigo).join(", "), href: `${base}/entrevistas/${sinTrans[0].codigo}`, accion: "Cargar", peso: 7 });
  if (vencidos.length) {
    const bl = [...new Set(vencidos.map((r) => r.bloque))].sort();
    al.push({ tono: "bad", titulo: `${vencidos.length} documento(s) del cliente con más de 14 días`, detalle: `Bloques ${bl.join(", ")}`, href: `${base}/documentos`, accion: "Recordar", peso: 8 });
  }
  const sinEv = pgEstado.filter((x) => x.nivel === "sin");
  if (sinEv.length) al.push({ tono: sinEv.length > 2 ? "bad" : "warn", titulo: `${sinEv.length} pregunta(s) guía sin evidencia`, detalle: sinEv.slice(0, 6).map((x) => x.q.codigo).join(", "), href: `${base}/preguntas`, accion: "Ver", peso: 7 });
  const propuestos = H.filter((h) => h.estado === "propuesto");
  if (esPm && propuestos.length) al.push({ tono: "info", titulo: `${propuestos.length} hallazgo(s) por validar`, detalle: `${propuestos.filter((h) => h.origen === "ia").length} propuestos por la IA`, href: `${base}/hallazgos?estado=propuesto`, accion: "Validar", peso: 5 });
  const sinVer = citasEnt.filter((c) => !c.cita_verificada).length;
  if (veEvidencia && sinVer) al.push({ tono: "warn", titulo: `${sinVer} cita(s) que no aparecen tal cual en la transcripción`, href: `${base}/hallazgos`, accion: "Corregir", peso: 6 });
  const areasSin = A.filter((a) => !E.some((e) => e.area_id === a.id && realizada(e)));
  if (areasSin.length) al.push({ tono: "warn", titulo: `${areasSin.length} área(s) sin entrevistas realizadas`, detalle: areasSin.map((a) => a.codigo).join(", "), href: `${base}/areas/${areasSin[0].codigo}`, accion: "Ver área", peso: 5 });
  const hitosVencidos = (hitos.data ?? []).filter((h) => h.estado === "previsto" && h.fecha < hoy);
  if (hitosVencidos.length) al.push({ tono: "bad", titulo: `${hitosVencidos.length} hito(s) previsto(s) con fecha pasada`, detalle: hitosVencidos.map((h) => h.titulo).join(" · "), href: `${base}/calendario`, accion: "Actualizar", peso: 7 });
  const prox = E.filter((e) => e.estado === "agendada" && e.fecha && diaCaracas(e.fecha) >= hoy && dias(hoy, diaCaracas(e.fecha)) <= 7);
  const proxSinGuion = prox.filter((e) => !e.guion_id);
  if (proxSinGuion.length) al.push({ tono: "info", titulo: `${proxSinGuion.length} entrevista(s) de esta semana sin guion`, detalle: proxSinGuion.map((e) => e.codigo).join(", "), href: `${base}/entrevistas/${proxSinGuion[0].codigo}`, accion: "Asignar", peso: 6 });
  if (obsCliente) al.push({ tono: "bad", titulo: `${obsCliente} nota(s) del comité por responder`, detalle: "Las dejó el comité en su ronda de validación; la respuesta la ve en el portal", href: `${base}/validacion`, accion: "Responder", peso: 9 });
  if (misDudas.length) al.push({ tono: "warn", titulo: `${misDudas.length} duda(s) esperan tu respuesta`, detalle: misDudas.map((d) => d.codigo).join(", "), href: `${base}/dudas?ver=mias`, accion: "Responder", peso: 9 });
  if (!A.length) al.push({ tono: "info", titulo: "Sin áreas del cliente cargadas", detalle: "Sin áreas no hay mapa de cobertura ni vista 360°", href: `${base}/ficha`, accion: "Cargar", peso: 3 });
  al.sort((a, b) => b.peso - a.peso);

  // ───── Matriz de cobertura por área ─────
  const filas = [...A.map((a) => ({ id: a.id, codigo: a.codigo, nombre: a.nombre })), { id: "", codigo: "Sin área", nombre: "Sin área asignada" }];
  const matriz = filas.map((a) => {
    const ea = E.filter((e) => e.serie === "E" && (a.id ? e.area_id === a.id : !e.area_id));
    const er = ea.filter(realizada);
    const ha = (hall.data ?? []).filter((h) => (h.estado === "propuesto" || h.estado === "validado") && (a.id ? h.area_id === a.id : !h.area_id) && (!f.dim || h.dimension === f.dim));
    const idsA = new Set(ha.map((h) => h.id));
    const citas = (fuentes.data ?? []).filter((x) => idsA.has(x.hallazgo_id) && x.cita_verificada).length;
    const idsE = new Set(er.map((e) => e.id));
    const cc = cobCrit.filter((c) => idsE.has(c.entrevista_id));
    const pctCrit = cc.length ? Math.round((cc.filter((c) => c.estado === "cubierta").length / cc.length) * 100) : null;
    return { a, vals: [er.length, ha.length, ha.filter((h) => h.estado === "validado").length, citas], plan: ea.length, pctCrit };
  }).filter((m) => m.a.id || m.plan || m.vals.some(Boolean));
  const maxCol = [0, 1, 2, 3].map((i) => Math.max(1, ...matriz.map((m) => m.vals[i])));
  const enlaceCol = (i: number, areaId: string) => i === 0 ? `${base}/entrevistas?area=${areaId}` : `${base}/hallazgos?area=${areaId || "sin"}${i === 2 ? "&estado=validado" : ""}`;

  // ───── Línea de tiempo ─────
  const FA = fases.data ?? [];
  const ini = [p.inicio, ...FA.map((x) => x.inicio)].filter(Boolean).sort()[0] as string | undefined;
  const fin = [p.fin, ...FA.map((x) => x.fin)].filter(Boolean).sort().reverse()[0] as string | undefined;
  const span = ini && fin ? Math.max(dias(ini, fin), 1) : 0;
  const pos = (d: string) => `${Math.min(Math.max((dias(ini!, d) / span) * 100, 0), 100)}%`;
  const COLOR = ["var(--accent)", "var(--info)", "var(--ok)", "var(--warn)"];
  const meses = span ? Array.from({ length: 24 }, (_, i) => { const d = new Date(ini! + "T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + i, 1); return d.toISOString().slice(0, 10); }).filter((d) => d >= ini! && d <= fin!) : [];

  const nombreDe = new Map((perfiles.data ?? []).map((x) => [x.id, x.nombre.split(" ")[0]]));
  const bloques = bloquesDe(p);
  const ordenReq = ["recibido", "parcial", "fisico", "no_existe", "solicitado"];
  const filtroTxt = [f.area ? A.find((a) => a.id === f.area)?.codigo : null, f.dim ? etiquetaDimension(f.dim, p) : null].filter(Boolean).join(" · ");

  return (
    <>
      {filtroTxt && <p className="text-xs text-muted">Cifras filtradas por <b className="text-fg">{filtroTxt}</b> (filtro global de la barra superior).</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Cifra href={`${base}/entrevistas`} valor={`${EE.filter(realizada).length}/${EE.length}`} etiqueta="Entrevistas realizadas"
          cambio={deEstaSemana(EE.filter(realizada).map((e) => e.fecha)) ? { texto: `+${deEstaSemana(EE.filter(realizada).map((e) => e.fecha))} sem`, bueno: true } : null}
          serie={serieSemanal(EE.filter(realizada).map((e) => e.fecha))} nota={`${EE.filter((e) => ["revisada", "cerrada"].includes(e.estado)).length} con minuta revisada`} />
        {veEvidencia && <Cifra href={`${base}/hallazgos`} valor={H.length} etiqueta="Hallazgos en el banco"
          cambio={deEstaSemana(H.map((h) => h.creado_en)) ? { texto: `+${deEstaSemana(H.map((h) => h.creado_en))} sem`, bueno: true } : null}
          serie={serieSemanal(H.map((h) => h.creado_en))} nota={`${H.filter((h) => h.estado === "validado").length} validados`} />}
        <Cifra href={`${base}/documentos`} valor={R.length ? `${Math.round((resueltos.length / R.length) * 100)} %` : "—"} etiqueta="Checklist documental resuelto"
          cambio={vencidos.length ? { texto: `${vencidos.length} vencidos`, bueno: false } : null} tono={vencidos.length ? "warn" : "ok"}
          serie={serieSemanal(resueltos.map((r) => r.actualizado_en))} nota={`${resueltos.length} de ${R.length} · ${(docs.data ?? []).length} archivos`} />
        <Cifra href={`${base}/preguntas`} valor={pgEstado.length ? `${pgEstado.filter((x) => x.nivel === "sostenida").length}/${pgEstado.length}` : "—"} etiqueta="Preguntas guía sostenidas"
          nota={pgEstado.length ? `${sinEv.length} sin evidencia` : "Aún no hay preguntas guía"} />
        {veEvidencia && <Cifra href={`${base}/hallazgos`} valor={citasEnt.length ? `${Math.round((citasEnt.filter((c) => c.cita_verificada).length / citasEnt.length) * 100)} %` : "—"} etiqueta="Citas verificadas"
          nota={`${citasEnt.length} citas de ${new Set(citasEnt.map((c) => c.entrevista_id)).size} entrevistas`} tono="ok" />}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Seccion titulo="Cobertura por área · ¿dónde sabemos poco?" accion={<Link className="text-sm text-accent" href={`${base}/areas`}>Áreas 360°</Link>}>
          <div className="card overflow-x-auto p-4">
            {!A.length ? (
              <p className="text-sm text-muted">Carga las áreas del cliente en la <Link className="text-accent" href={`${base}/ficha`}>ficha del proyecto</Link> para ver la cobertura por área.</p>
            ) : (
              <table className="w-full min-w-[520px] border-separate border-spacing-1 text-sm">
                <thead>
                  <tr className="text-xs text-muted">
                    <th className="text-left font-medium">Área</th><th className="font-medium">Entrevistas</th><th className="font-medium">Hallazgos</th><th className="font-medium">Validados</th><th className="font-medium">Citas verificadas</th><th className="font-medium">Críticas cubiertas</th>
                  </tr>
                </thead>
                <tbody>
                  {matriz.map(({ a, vals, plan, pctCrit }) => (
                    <tr key={a.codigo}>
                      <th className="pr-2 text-left font-medium">{a.id ? <Link href={`${base}/areas/${a.codigo}`} className="hover:text-accent" title={a.nombre}><span className="font-mono text-xs text-accent">{a.codigo}</span> <span className="hidden lg:inline">{a.nombre}</span></Link> : <span className="text-muted">{a.codigo}</span>}</th>
                      {vals.map((v, i) => {
                        const r = v / maxCol[i];
                        return (
                          <td key={i} className="h-9 min-w-16 rounded-md text-center font-semibold tabular" style={{ background: calor(r), outline: v ? "none" : "1px dashed var(--line)", color: r > 0.6 ? "#fff" : undefined }}>
                            {v || i === 0 ? <Link href={enlaceCol(i, a.id)} className="block py-1.5">{i === 0 ? `${v}/${plan}` : v}</Link> : ""}
                          </td>
                        );
                      })}
                      <td className="text-center font-mono text-xs tabular">{pctCrit === null ? "—" : <span className={pctCrit < 50 ? "text-bad" : pctCrit < 80 ? "text-warn" : "text-ok"}>{pctCrit} %</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {A.length > 0 && <p className="mt-2 text-xs text-muted">Más intenso = más evidencia. Una fila clara es un área donde el diagnóstico todavía es débil. Pulsa una cifra para ver su lista.</p>}
          </div>
        </Seccion>

        <Seccion titulo="Qué requiere atención">
          <div className="flex flex-col gap-1.5">
            {al.slice(0, 8).map((x, i) => (
              <Link key={i} href={x.href} className={`alerta-fila ${x.tono}`}>
                <span className="min-w-0"><b className="font-semibold">{x.titulo}</b>{x.detalle && <span className="block truncate text-xs text-muted">{x.detalle}</span>}</span>
                <span className="text-xs font-semibold text-accent">{x.accion} →</span>
              </Link>
            ))}
            {!al.length && <div className="card p-4 text-sm text-muted">Nada pendiente con las reglas actuales. Buen momento para preparar las próximas entrevistas.</div>}
          </div>
        </Seccion>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Seccion titulo="Línea de tiempo" accion={<Link className="text-sm text-accent" href={`${base}/calendario`}>Calendario</Link>}>
          <div className="card overflow-x-auto p-4">
            {!span ? <p className="text-sm text-muted">Sin fechas de proyecto ni fases.</p> : (
              <div className="relative h-[86px] min-w-[560px]">
                {FA.map((x, i) => (
                  <div key={x.id} className="absolute top-1 h-5 truncate rounded px-2 text-[11px] font-semibold leading-5 text-white" title={`${x.nombre} · ${fechaCorta(x.inicio)} – ${fechaCorta(x.fin)}`}
                    style={{ left: pos(x.inicio), width: `calc(${pos(x.fin)} - ${pos(x.inicio)})`, background: COLOR[i % COLOR.length] }}>{x.nombre}</div>
                ))}
                {(p.config.pausas ?? []).map((pa, i) => (
                  <div key={i} className="absolute top-1 h-5 rounded" title={`Pausa ${fechaCorta(pa.desde)} – ${fechaCorta(pa.hasta)}`}
                    style={{ left: pos(pa.desde), width: `calc(${pos(pa.hasta)} - ${pos(pa.desde)})`, background: "repeating-linear-gradient(45deg, var(--surface) 0 4px, transparent 4px 8px)" }} />
                ))}
                {(hitos.data ?? []).map((h) => (
                  <span key={h.id} className="absolute top-9 block h-2.5 w-2.5 rotate-45" title={`${fechaCorta(h.fecha)} · ${h.titulo} (${TIPOS_HITO[h.tipo]})`}
                    style={{ left: `calc(${pos(h.fecha)} - 5px)`, background: h.tipo === "entrega" ? "var(--bad)" : h.estado === "cumplido" ? "var(--ok)" : "var(--warn)" }} />
                ))}
                {hoy >= ini! && hoy <= fin! && <div className="absolute bottom-5 top-0 w-0.5 bg-fg" style={{ left: pos(hoy) }} title="Hoy" />}
                {meses.map((m) => <span key={m} className="absolute bottom-0 -translate-x-1/2 text-[10px] text-muted" style={{ left: pos(m) }}>{fechaCorta(m).replace(/^1 /, "")}</span>)}
              </div>
            )}
          </div>
        </Seccion>
        {esPm && (
          <Seccion titulo="Actividad reciente">
            <div className="card flex flex-col gap-2 p-4 text-sm">
              {(eventos.data ?? []).map((e) => (
                <div key={e.id} className="grid grid-cols-[64px_minmax(0,1fr)] gap-2">
                  <span className="font-mono text-xs text-muted">{dias(diaCaracas(e.en), hoy) === 0 ? new Date(e.en).toLocaleTimeString("es-VE", { hour: "2-digit", minute: "2-digit", timeZone: "America/Caracas" }) : fechaCorta(diaCaracas(e.en))}</span>
                  <span className="min-w-0 truncate"><b className="font-semibold">{nombreDe.get(e.actor ?? "") ?? "Sistema"}</b> {ACCIONES[e.accion] ?? e.accion.replace(/_/g, " ")}</span>
                </div>
              ))}
              {!eventos.data?.length && <span className="text-muted">Sin actividad todavía.</span>}
            </div>
          </Seccion>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {veEvidencia && (
          <Seccion titulo="Hallazgos por dimensión">
            <div className="card flex flex-col gap-2.5 p-4">
              {!(hall.data ?? []).some((h) => h.estado === "propuesto" || h.estado === "validado") && <p className="text-sm text-muted">Sin hallazgos todavía. Salen de las minutas revisadas («Llevar al banco») o se registran a mano.</p>}
              {(hall.data ?? []).some((h) => h.estado === "propuesto" || h.estado === "validado") && dimensionesDe(p).map((d) => {
                const del = (hall.data ?? []).filter((h) => h.dimension === d && (h.estado === "propuesto" || h.estado === "validado") && enArea(h));
                const max = Math.max(1, ...dimensionesDe(p).map((x) => (hall.data ?? []).filter((h) => h.dimension === x && (h.estado === "propuesto" || h.estado === "validado") && enArea(h)).length));
                return (
                  <Link key={d} href={`${base}/hallazgos?dimension=${d}`} className="hover:opacity-80">
                    <BarraApilada etiqueta={etiquetaDimension(d, p)} total={max}
                      partes={[{ nombre: "Validados", color: "var(--ok)", valor: del.filter((h) => h.estado === "validado").length }, { nombre: "Propuestos", color: "var(--info)", valor: del.filter((h) => h.estado === "propuesto").length }]} />
                  </Link>
                );
              })}
              <div className="flex gap-3 text-xs text-muted"><span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-ok" />Validados</span><span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-info" />Propuestos</span></div>
            </div>
          </Seccion>
        )}
        <Seccion titulo="Checklist por bloque">
          <div className="card flex flex-col gap-2.5 p-4">
            {Object.entries(bloques).map(([b, nombre]) => {
              const del = R.filter((r) => r.bloque === b);
              if (!del.length) return null;
              return <Link key={b} href={`${base}/documentos`} className="hover:opacity-80"><BarraApilada etiqueta={`${b} · ${nombre}`} total={del.length} partes={ordenReq.map((e) => ({ nombre: ESTADOS_REQ[e].label, color: ESTADOS_REQ[e].color, valor: del.filter((r) => r.estado === e).length }))} /></Link>;
            })}
            {!R.length && <p className="text-sm text-muted">Sin checklist documental. <Link className="text-accent" href={`${base}/documentos`}>Créalo</Link> o cópialo de otro proyecto en la ficha.</p>}
          </div>
        </Seccion>
        <Seccion titulo="Entrevistas por estado">
          <div className="card flex flex-col gap-3 p-4">
            {!EE.length ? <p className="text-sm text-muted">Aún no hay entrevistas en el plan.</p> : (
              <>
                <div className="flex h-3 overflow-hidden rounded-full bg-surface-2" role="img" aria-label="Entrevistas por estado">
                  {Object.entries(ESTADOS_ENTREVISTA).map(([k, v]) => { const n = EE.filter((e) => e.estado === k).length; return n ? <span key={k} title={`${v.label}: ${n}`} style={{ width: `${(n / EE.length) * 100}%`, background: `var(--${v.tono === "muted" ? "line" : v.tono})` }} /> : null; })}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(ESTADOS_ENTREVISTA).map(([k, v]) => { const n = EE.filter((e) => e.estado === k).length; return n ? <Link key={k} href={`${base}/entrevistas?estado=${k}`}><Chip tono={v.tono}>{v.label} · {n}</Chip></Link> : null; })}
                </div>
                {prox.length > 0 && <p className="text-xs text-muted">Próximos 7 días: {prox.map((e) => e.codigo).join(", ")}</p>}
              </>
            )}
          </div>
        </Seccion>
      </div>
    </>
  );
}
