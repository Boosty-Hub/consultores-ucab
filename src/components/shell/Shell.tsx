import Link from "next/link";
import type { ReactNode } from "react";
import { supa } from "@/lib/supabase/server";
import { perfilActual, ROLES_FIRMA } from "@/lib/sesion";
import { ESTADOS_ENTREVISTA, dimensionesDe, etiquetaDimension, fechaCorta, hoyCaracas, type Proyecto } from "@/lib/datos";
import { filtrosDe, nombreCookieFiltros } from "@/lib/filtros";
import { Menu, type GrupoMenu } from "./Menu";
import { BotonBuscar, Paleta, type EntradaPaleta } from "./Paleta";
import { FiltrosGlobales } from "./FiltrosGlobales";

type Props = { children: ReactNode; proyecto?: { p: Proyecto; rol: string | null } };

/**
 * Esqueleto del admin: menú lateral por etapas del método (levantar → diagnosticar → diseñar → entregar),
 * barra superior con estado del proyecto, filtros globales y búsqueda universal.
 */
export async function Shell({ children, proyecto }: Props) {
  const yo = await perfilActual();
  const s = await supa();
  const esSocio = yo?.rolFirma === "socio_admin";
  const [{ data: proyectos }, { count: misMinutas }] = await Promise.all([
    s.schema("core").from("proyecto").select("id, codigo, nombre, estado").in("estado", ["activo", "pausado"]).order("codigo"),
    yo ? s.schema("evidencia").from("entrevista").select("id", { count: "exact", head: true }).eq("estado", "minuta_borrador").contains("consultores", [yo.id]) : Promise.resolve({ count: 0 }),
  ]);

  const grupos: GrupoMenu[] = [{
    items: [
      { href: "/semana", label: "Mi semana", cuenta: misMinutas || null, alerta: !!misMinutas },
      { href: "/proyectos", label: "Proyectos", cuenta: proyectos?.length ?? 0, exacto: true },
    ],
  }];
  const paleta: EntradaPaleta[] = [
    { grupo: "Ir a", label: "Mi semana", href: "/semana" },
    { grupo: "Ir a", label: "Proyectos", href: "/proyectos" },
    ...(proyectos ?? []).map((x) => ({ grupo: "Proyectos", label: `${x.codigo} · ${x.nombre}`, pista: x.codigo, href: `/p/${x.codigo}` })),
    ...(esSocio ? [{ grupo: "Acciones", label: "Nuevo proyecto", href: "/proyectos/nuevo" }, { grupo: "Ir a", label: "Usuarios", href: "/usuarios" }] : []),
  ];

  let estado: ReactNode = null;
  let filtros: ReactNode = null;
  let selector: ReactNode = null;

  if (proyecto) {
    const { p, rol } = proyecto;
    const base = `/p/${p.codigo}`;
    const veEvidencia = rol !== "coordinacion";
    const esPm = rol === "socio_admin" || rol === "pm";
    const hoy = hoyCaracas();
    const [ents, reqs, hall, pgs, guiones, areas, semana, totalSemanas, fase, entrega, alertas, unidades, cargos, tablas, fuentesProc, comitesN, gestionF, dudasA, entregablesN, observacionesN] = await Promise.all([
      s.schema("evidencia").from("entrevista").select("codigo, serie, area, estado").eq("proyecto_id", p.id).order("codigo"),
      s.schema("evidencia").from("requerimiento").select("estado").eq("proyecto_id", p.id),
      veEvidencia ? s.schema("evidencia").from("hallazgo").select("id, codigo, titulo, estado").eq("proyecto_id", p.id).order("numero", { ascending: false }).limit(400) : Promise.resolve({ data: [] as { id: string; codigo: string; titulo: string; estado: string }[] }),
      s.schema("entregables").from("pregunta_guia").select("codigo, texto, estado").eq("proyecto_id", p.id).eq("estado", "activa").order("orden"),
      s.schema("evidencia").from("guion").select("id, codigo, nombre").eq("proyecto_id", p.id).neq("estado", "retirado"),
      s.schema("core").from("area").select("id, codigo, nombre").eq("proyecto_id", p.id).order("orden").order("codigo"),
      s.schema("core").from("semana").select("numero, tipo").eq("proyecto_id", p.id).lte("inicio", hoy).gte("fin", hoy).maybeSingle(),
      s.schema("core").from("semana").select("id", { count: "exact", head: true }).eq("proyecto_id", p.id).eq("tipo", "trabajo"),
      s.schema("core").from("fase").select("orden, nombre").eq("proyecto_id", p.id).lte("inicio", hoy).gte("fin", hoy).maybeSingle(),
      s.schema("core").from("hito").select("titulo, fecha").eq("proyecto_id", p.id).eq("tipo", "entrega").gte("fecha", hoy).neq("estado", "cancelado").order("fecha").limit(1).maybeSingle(),
      veEvidencia ? s.schema("evidencia").from("alerta").select("id", { count: "exact", head: true }).eq("proyecto_id", p.id).eq("estado", "abierta") : Promise.resolve({ count: 0 }),
      s.schema("org").from("unidad").select("id", { count: "exact", head: true }).eq("proyecto_id", p.id).eq("activa", true),
      s.schema("org").from("cargo").select("id", { count: "exact", head: true }).eq("proyecto_id", p.id).neq("estado", "descartado"),
      s.schema("org").from("importacion_tabla").select("id", { count: "exact", head: true }).eq("proyecto_id", p.id),
      s.schema("procesos").from("fuente").select("id", { count: "exact", head: true }).eq("proyecto_id", p.id),
      s.schema("org").from("comite").select("id", { count: "exact", head: true }).eq("proyecto_id", p.id).neq("estado", "suprimido"),
      s.schema("gestion").from("fuente").select("entidad, filas").eq("proyecto_id", p.id),
      s.schema("org").from("decision_pendiente").select("asignada_a").eq("proyecto_id", p.id).eq("estado", "abierta"),
      veEvidencia ? s.schema("entregables").from("entregable").select("id", { count: "exact", head: true }).eq("proyecto_id", p.id) : Promise.resolve({ count: 0 }),
      veEvidencia ? s.schema("entregables").from("nota").select("id", { count: "exact", head: true }).eq("proyecto_id", p.id).eq("estado", "por_revisar") : Promise.resolve({ count: 0 }),
    ]);
    const dudasMias = (dudasA.data ?? []).filter((d) => d.asignada_a === yo?.id).length;
    const filasDe = (...es: string[]) => (gestionF.data ?? []).filter((f) => es.includes(f.entidad)).reduce((a, f) => a + (f.filas ?? 0), 0) || null;
    const E = (ents.data ?? []).filter((e) => e.estado !== "cancelada");
    const porRevisar = E.filter((e) => e.estado === "minuta_borrador").length;
    const R = reqs.data ?? [];
    const H = hall.data ?? [];
    const propuestos = H.filter((h) => h.estado === "propuesto").length;
    const A = areas.data ?? [];
    const dias = entrega.data ? Math.round((new Date(entrega.data.fecha).getTime() - new Date(hoy).getTime()) / 86400000) : null;

    grupos.push(
      { titulo: "Proyecto", items: [
        { href: base, label: "Panorama", exacto: true },
        { href: `${base}/calendario`, label: "Calendario", cuenta: semana.data?.numero ? `S${semana.data.numero}/${totalSemanas.count ?? "?"}` : semana.data?.tipo === "pausa" ? "pausa" : null },
        { href: `${base}/dudas`, label: "Dudas y decisiones", cuenta: dudasMias ? `${dudasMias} tuyas` : (dudasA.data ?? []).length || null, alerta: dudasMias > 0 },
      ] },
      { titulo: "Levantamiento", items: [
        { href: `${base}/entrevistas`, label: "Entrevistas", cuenta: porRevisar || `${E.filter((e) => e.serie === "E" && !["por_agendar", "agendada"].includes(e.estado)).length}/${E.filter((e) => e.serie === "E").length}`, alerta: porRevisar > 0 },
        { href: `${base}/documentos`, label: "Documentos", cuenta: R.length ? `${R.filter((r) => r.estado !== "solicitado").length}/${R.length}` : null },
        { href: `${base}/guiones`, label: "Guiones", cuenta: guiones.data?.length || null },
      ] },
      { titulo: "Diagnóstico", items: [
        ...(veEvidencia ? [{ href: `${base}/hallazgos`, label: "Hallazgos", cuenta: esPm && propuestos ? propuestos : H.filter((h) => h.estado === "propuesto" || h.estado === "validado").length || null, alerta: esPm && propuestos > 0 }] : []),
        ...(veEvidencia ? [{ href: `${base}/diagnostico`, label: "Diagnóstico visual" }] : []),
        { href: `${base}/preguntas`, label: "Preguntas guía", cuenta: pgs.data?.length || null },
        { href: `${base}/areas`, label: "Áreas 360°", cuenta: A.length || null },
        ...(veEvidencia ? [{ href: `${base}/alertas`, label: "Alertas de cruce", cuenta: alertas.count || null, alerta: (alertas.count ?? 0) > 0 }] : []),
      ] },
      { titulo: "Diseño", items: [
        { href: `${base}/unidades`, label: "Unidades", cuenta: unidades.count || null },
        { href: `${base}/organigrama`, label: "Organigrama" },
        { href: `${base}/escenarios`, label: "Escenarios" },
        { href: `${base}/mesas`, label: "Mesas y decisiones" },
        { href: `${base}/procesos`, label: "Procesos", cuenta: fuentesProc.count || null },
        { href: `${base}/cargos`, label: "Cargos", cuenta: cargos.count || null },
        { href: `${base}/dotacion`, label: "Dotación", cuenta: tablas.count || null },
        { href: `${base}/gobierno`, label: "Gobierno", cuenta: comitesN.count || null },
      ] },
      { titulo: "Gestión", items: [
        { href: `${base}/indicadores`, label: "Indicadores", cuenta: filasDe("indicador") },
        { href: `${base}/cartera`, label: "Cartera y demanda", cuenta: filasDe("cartera", "demanda") },
        { href: `${base}/capacidad`, label: "Capacidad", cuenta: filasDe("carga") },
        { href: `${base}/normativa`, label: "Normativa", cuenta: filasDe("norma") },
        { href: `${base}/referentes`, label: "Referentes", cuenta: filasDe("referente", "condicionante") },
      ] },
      { titulo: "Entregables", items: [
        ...(veEvidencia ? [{ href: `${base}/informe`, label: "Informe", cuenta: entregablesN.count || null }] : []),
        ...(veEvidencia ? [{ href: `${base}/validacion`, label: "Validación del comité", cuenta: observacionesN.count ? `${observacionesN.count} notas` : null, alerta: !!observacionesN.count }] : []),
        { href: "#", label: "Publicado al cliente", futuro: "F3" },
      ] },
      { titulo: "Configuración", items: [{ href: `${base}/ficha`, label: "Ficha del proyecto" }, { href: `${base}/catalogos`, label: "Catálogos" }] },
    );

    paleta.push(
      ...[["Panorama", ""], ["Calendario", "/calendario"], ["Entrevistas", "/entrevistas"], ...(veEvidencia ? [["Resumen general de entrevistas", "/entrevistas/resumen"]] : []), ["Documentos", "/documentos"], ["Guiones", "/guiones"], ...(veEvidencia ? [["Hallazgos", "/hallazgos"], ["Diagnóstico visual", "/diagnostico"]] : []), ["Preguntas guía", "/preguntas"], ["Áreas 360°", "/areas"], ...(veEvidencia ? [["Alertas de cruce", "/alertas"]] : []), ["Unidades", "/unidades"], ["Organigrama", "/organigrama"], ["Escenarios de estructura", "/escenarios"], ["Mesas de trabajo y registro de decisiones", "/mesas"], ["Nueva mesa de trabajo", "/mesas?nueva=1"], ["Cargos", "/cargos"], ["Importar descripciones de cargo", "/cargos/importar"], ["Dotación", "/dotacion"], ["Importar tabla (Excel o CSV)", "/dotacion/importar"], ["Procesos", "/procesos"], ["Importar fuente de procesos", "/procesos/importar"], ["Gobierno y decisiones", "/gobierno"], ["Indicadores", "/indicadores"], ["Cartera y demanda", "/cartera"], ["Capacidad (estudios de carga)", "/capacidad"], ["Normativa del cliente", "/normativa"], ["Referentes y marco normativo", "/referentes"], ["Importar indicadores", "/registros/importar?entidad=indicador"], ["Importar cartera de proyectos", "/registros/importar?entidad=cartera"], ["Importar demanda", "/registros/importar?entidad=demanda"], ["Importar normativa", "/registros/importar?entidad=norma"], ["Importar estudio de carga", "/registros/importar?entidad=carga"], ["Dudas y decisiones pendientes", "/dudas"], ["Registrar una duda", "/dudas?nueva=1#registrar"], ["Informe", "/informe"], ["Ficha del proyecto", "/ficha"], ["Catálogos", "/catalogos"]]
        .map(([l, r]) => ({ grupo: "Ir a", label: `${l} · ${p.codigo}`, href: `${base}${r}` })),
      { grupo: "Acciones", label: "Nueva entrevista", href: `${base}/entrevistas?nuevo=1` },
      ...(veEvidencia ? [{ grupo: "Acciones", label: "Registrar hallazgo", href: `${base}/hallazgos?nuevo=1` }] : []),
      { grupo: "Acciones", label: "Subir documento o pedirlo al cliente", href: `${base}/documentos` },
      ...(porRevisar ? [{ grupo: "Acciones", label: `Revisar minutas pendientes (${porRevisar})`, href: `${base}/entrevistas?estado=minuta_borrador` }] : []),
      ...E.map((e) => ({ grupo: "Entrevistas", label: `${e.codigo} · ${e.area ?? "sin área"}`, pista: ESTADOS_ENTREVISTA[e.estado]?.label, href: `${base}/entrevistas/${e.codigo}` })),
      ...H.map((h) => ({ grupo: "Hallazgos", label: `${h.codigo} · ${h.titulo}`, pista: h.estado, href: `${base}/hallazgos/${h.id}` })),
      ...A.map((a) => ({ grupo: "Áreas", label: `${a.codigo} · ${a.nombre}`, pista: a.codigo, href: `${base}/areas/${a.codigo}` })),
      ...(pgs.data ?? []).map((q) => ({ grupo: "Preguntas guía", label: `${q.codigo} · ${q.texto}`, pista: q.codigo, href: `${base}/preguntas` })),
      ...(guiones.data ?? []).map((g) => ({ grupo: "Guiones", label: `${g.codigo} · ${g.nombre}`, pista: g.codigo, href: `${base}/guiones/${g.id}` })),
    );

    const f = await filtrosDe(p.codigo);
    filtros = (
      <FiltrosGlobales cookie={nombreCookieFiltros(p.codigo)} area={f.area} dim={f.dim}
        areas={A.map((a) => ({ valor: a.id, label: `${a.codigo} · ${a.nombre}` }))}
        dims={dimensionesDe(p).map((d) => ({ valor: d, label: etiquetaDimension(d, p) }))} />
    );
    estado = (
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-mono text-xs text-accent">{p.codigo}</span>
        <span className="font-display text-base font-semibold">{p.cliente?.nombre}</span>
        <span className="hidden truncate text-sm text-muted md:inline">{p.nombre}</span>
        <span className="flex flex-wrap gap-1.5">
          {semana.data && <span className="chip bg-accent-soft text-accent">{semana.data.tipo === "pausa" ? "Pausa" : `Semana ${semana.data.numero} de ${totalSemanas.count}`}</span>}
          {fase.data && <span className="chip bg-surface-2 text-muted">{fase.data.nombre}</span>}
          {entrega.data && dias !== null && <span className={`chip ${dias <= 14 ? "bg-bad-soft text-bad" : "bg-warn-soft text-warn"}`} title={`${entrega.data.titulo} · ${fechaCorta(entrega.data.fecha)}`}>{dias} d a {entrega.data.titulo}</span>}
          {p.estado !== "activo" && <span className="chip bg-warn-soft text-warn">{p.estado}</span>}
        </span>
      </div>
    );
    selector = (
      <details className="selector">
        <summary><span className="font-mono text-accent">{p.codigo}</span><span className="truncate">{p.cliente?.nombre}</span></summary>
        <div className="selector-lista">
          {(proyectos ?? []).map((x) => <Link key={x.id} href={`/p/${x.codigo}`} className={x.codigo === p.codigo ? "on" : ""}><span className="font-mono text-xs text-accent">{x.codigo}</span> {x.nombre}</Link>)}
          <Link href="/proyectos" className="text-muted">Todos los proyectos</Link>
        </div>
      </details>
    );
  }

  if (esSocio) grupos.push({ titulo: "Firma", items: [{ href: "/usuarios", label: "Usuarios" }] });

  const cabecera = (
    <div className="flex flex-col gap-2 pb-2">
      <Link href="/semana" className="px-2 pt-1 font-display text-[15px] font-semibold">Consultores UCAB</Link>
      <BotonBuscar />
      {selector}
    </div>
  );

  return (
    <div className="app-shell">
      <Menu grupos={grupos} cabecera={cabecera} />
      <div className="app-main">
        <header className="topbar">
          <div className="topbar-estado min-w-0 flex-1">{estado}</div>
          {filtros}
          <Link href="/cuenta" className="hidden text-right text-sm leading-tight hover:text-accent lg:block">
            <span className="block">{yo?.nombre}</span>
            <span className="block text-xs text-muted">{yo?.rolFirma ? ROLES_FIRMA[yo.rolFirma] : ""}</span>
          </Link>
          <form action="/auth/salir" method="post"><button className="btn-ghost py-1" type="submit">Salir</button></form>
        </header>
        <main className="app-contenido">{children}</main>
      </div>
      <Paleta entradas={paleta} />
    </div>
  );
}
