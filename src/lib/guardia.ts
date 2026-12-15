import type { SupabaseClient } from "@supabase/supabase-js";
import type { BloqueR, EntregableR } from "@/lib/informe-campos";

/**
 * Guardia de publicación: revisa lo que el cliente vería de una versión congelada antes de que salga.
 * Bloquea códigos y marcas de evidencia, ids internos, vocabulario vetado, datos personales, nombres del diccionario
 * del proyecto, dotación bajo el umbral, notas internas y secciones sin validar por el equipo. Los nombres del
 * directorio (equipo y usuarios del cliente) los confirma una persona. Lo demás es aviso.
 */

export type NivelFalla = "bloquea" | "confirmar" | "aviso";
export type Falla = { control: string; nivel: NivelFalla; seccion: string | null; donde: string; fragmento: string; hallado?: string };
export type Guardia = { con_citas: boolean; revisada_en: string; bloquea: number; confirmar: number; avisos: number; fallas: Falla[] };
export type ContextoGuardia = { codigo: string; vetado: string[]; diccionario: string[]; directorio: string[]; umbral: number };

export const CONTROLES: Record<string, string> = {
  codigos: "Códigos y marcas de evidencia",
  vocabulario: "Vocabulario vetado del proyecto",
  datos_personales: "Datos personales",
  nombres: "Nombres de personas entrevistadas",
  directorio: "Nombres del directorio del proyecto",
  dotacion: "Dotación bajo el umbral",
  completitud: "Completitud",
  contenido: "Contenido",
};

/** Lo que ve el cliente: sin notas internas; las citas, si van, con la atribución del proyecto y nunca con código ni minuto. */
export function paraCliente(doc: EntregableR, conCitas: boolean): EntregableR {
  return {
    ...doc,
    secciones: doc.secciones.map((s) => ({
      ...s,
      bloques: s.bloques.filter((b) => b.tipo !== "nota_interna").map((b): BloqueR => b.tipo === "hallazgo"
        ? { ...b, citas: conCitas ? b.citas.map((c) => ({ texto: c.texto, fuente: c.cliente ?? (/[A-Z]{2,6}-E\d/i.test(c.fuente) ? "Persona entrevistada" : c.fuente) })) : [] }
        : b),
    })),
  };
}

const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function extracto(texto: string, i: number, largo: number) {
  const a = Math.max(0, i - 40), b = Math.min(texto.length, i + largo + 40);
  return `${a > 0 ? "…" : ""}${texto.slice(a, b).replace(/\s+/g, " ")}${b < texto.length ? "…" : ""}`;
}

type Texto = { seccion: string | null; donde: string; texto: string };

function textos(doc: EntregableR): Texto[] {
  const out: Texto[] = [{ seccion: null, donde: "Título del entregable", texto: doc.titulo }];
  for (const s of doc.secciones) {
    const sec = `${s.codigo}. ${s.titulo}`;
    out.push({ seccion: sec, donde: "Título de la sección", texto: s.titulo });
    if (s.proposito) out.push({ seccion: sec, donde: "Propósito", texto: s.proposito });
    s.bloques.forEach((b, i) => {
      const d = `Bloque ${i + 1}`;
      if (b.tipo === "texto" || b.tipo === "nota_interna") out.push({ seccion: sec, donde: `${d} (texto)`, texto: b.md });
      if (b.tipo === "texto") b.hallazgos.forEach((h) => out.push({ seccion: sec, donde: `${d} (sustento ${h.codigo})`, texto: h.titulo }));
      if (b.tipo === "hallazgo") {
        out.push({ seccion: sec, donde: `${d} (hallazgo ${b.codigo})`, texto: `${b.titulo}\n${b.enunciado}` });
        b.citas.forEach((c, j) => out.push({ seccion: sec, donde: `${d} (cita ${j + 1} de ${b.codigo})`, texto: `${c.texto}\n${c.fuente}` }));
      }
      if (b.tipo === "dato") {
        const t = b.tabla;
        out.push({ seccion: sec, donde: `${d} (tabla «${t.titulo}»)`, texto: [t.titulo, ...t.columnas, t.nota ?? "", ...t.filas.flat().filter((v) => typeof v === "string"), ...(t.dibujo?.cajas.flatMap((c) => c.lineas) ?? [])].join("\n") });
      }
    });
  }
  return out;
}

type Patron = { control: string; nivel: NivelFalla; re: RegExp; normalizado?: boolean };

function patrones(ctx: ContextoGuardia): Patron[] {
  const ps: Patron[] = [
    { control: "codigos", nivel: "bloquea", re: new RegExp(`\\b(${escapar(ctx.codigo)}|[A-Z]{2,6})-E\\d{1,3}\\b`, "gi") },
    { control: "codigos", nivel: "bloquea", re: /\b\d{1,2}:\d{2}:\d{2}\b/g },
    { control: "codigos", nivel: "bloquea", re: /\[\d{1,3}:\d{2}\]|·\s*\d{1,3}:\d{2}\b|\bmin(?:uto)?\.?\s*\d{1,3}:\d{2}\b/gi },
    { control: "codigos", nivel: "bloquea", re: /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi },
    { control: "codigos", nivel: "bloquea", re: /\b(?:evidencia|audios?|transcripciones|documentos|entrevistas)\/[\w\-./]+/gi },
    { control: "datos_personales", nivel: "bloquea", re: /\b[\w.+-]+@[\w-]+\.[\w.]+\b/g },
    { control: "datos_personales", nivel: "bloquea", re: /\b[VEJPG][-\s.]?\d{1,2}\.?\d{3}\.?\d{3}\b/g },
    { control: "datos_personales", nivel: "bloquea", re: /(?:\+?58[\s-]?)?\(?\b0?(?:412|414|416|422|424|426|212)\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}\b/g },
  ];
  const palabra = (t: string, plural: boolean) => new RegExp(`(?<![a-z0-9])${escapar(norm(t)).replace(/\s+/g, "\\s+")}${plural ? "(?:s|es)?" : ""}(?![a-z0-9])`, "g");
  for (const v of ctx.vetado) if (v.trim().length > 1) ps.push({ control: "vocabulario", nivel: "bloquea", re: palabra(v.trim(), true), normalizado: true });
  for (const n of ctx.diccionario) if (n.trim().length > 2) ps.push({ control: "nombres", nivel: "bloquea", re: palabra(n.trim(), false), normalizado: true });
  for (const n of ctx.directorio) if (n.trim().length > 4) ps.push({ control: "directorio", nivel: "confirmar", re: palabra(n.trim(), false), normalizado: true });
  return ps;
}

/** Revisa la versión tal como la vería el cliente (`paraCliente`). */
export function revisarGuardia(original: EntregableR, conCitas: boolean, ctx: ContextoGuardia): Guardia {
  const doc = paraCliente(original, conCitas);
  const fallas: Falla[] = [];
  const vistos = new Set<string>();
  const agregar = (f: Falla) => { const k = `${f.control}|${f.seccion}|${f.donde}|${f.fragmento}`; if (!vistos.has(k)) { vistos.add(k); fallas.push(f); } };

  const ps = patrones(ctx);
  for (const t of textos(doc)) {
    const n = norm(t.texto);
    // Quitar tildes conserva el largo cuando el texto viene compuesto (NFC): los índices sirven para el extracto original.
    const base = n.length === t.texto.length ? t.texto : n;
    for (const p of ps) {
      p.re.lastIndex = 0;
      const fuente = p.normalizado ? n : t.texto;
      let m: RegExpExecArray | null, k = 0;
      while ((m = p.re.exec(fuente)) && k++ < 5) agregar({ control: p.control, nivel: p.nivel, seccion: t.seccion, donde: t.donde, fragmento: extracto(base, m.index, m[0].length), hallado: base.slice(m.index, m.index + m[0].length) });
    }
  }

  for (const s of original.secciones) {
    const sec = `${s.codigo}. ${s.titulo}`;
    if (s.estado !== "validado") agregar({ control: "completitud", nivel: "bloquea", seccion: sec, donde: "Estado de la sección", fragmento: `La sección estaba en «${s.estado === "revision" ? "en revisión" : "borrador"}» al congelar: valídala en el editor y congela otra versión.` });
    if (s.bloques.some((b) => b.tipo === "nota_interna")) agregar({ control: "contenido", nivel: "bloquea", seccion: sec, donde: "Notas internas", fragmento: "La versión trae notas internas." });
    if (!s.bloques.filter((b) => b.tipo !== "nota_interna").length) agregar({ control: "completitud", nivel: "aviso", seccion: sec, donde: "Sección", fragmento: "La sección está vacía." });
  }
  for (const s of doc.secciones) {
    const sec = `${s.codigo}. ${s.titulo}`;
    s.bloques.forEach((b, i) => {
      if (b.tipo === "dato") {
        const t = b.tabla;
        if (t.columnas.length && !t.filas.length) agregar({ control: "completitud", nivel: "aviso", seccion: sec, donde: `Bloque ${i + 1} (tabla «${t.titulo}»)`, fragmento: "La tabla no tiene datos." });
        const bajo = (t.dotacion ?? []).flatMap((c) => t.filas.filter((f) => typeof f[c] === "number" && (f[c] as number) > 0 && (f[c] as number) < ctx.umbral).map((f) => `${f[0]}: ${t.columnas[c]} ${f[c]}`));
        if (bajo.length) agregar({ control: "dotacion", nivel: "bloquea", seccion: sec, donde: `Bloque ${i + 1} (tabla «${t.titulo}»)`, fragmento: `${bajo.length} celda(s) con menos de ${ctx.umbral} personas, p. ej., ${bajo.slice(0, 3).join("; ")}. Agrega las unidades pequeñas o quita la tabla.` });
      }
      if (b.tipo === "hallazgo" && b.sensible) agregar({ control: "contenido", nivel: "aviso", seccion: sec, donde: `Bloque ${i + 1} (hallazgo ${b.codigo})`, fragmento: "Hallazgo marcado como sensible: sale sin citas. Confirma con el socio que debe ir." });
    });
  }
  if (conCitas) agregar({ control: "contenido", nivel: "aviso", seccion: null, donde: "Citas textuales", fragmento: "Se publican las citas, atribuidas según la regla del proyecto, sin código ni minuto." });

  const orden: Record<NivelFalla, number> = { bloquea: 0, confirmar: 1, aviso: 2 };
  fallas.sort((a, b) => orden[a.nivel] - orden[b.nivel]);
  return {
    con_citas: conCitas, revisada_en: new Date().toISOString(),
    bloquea: fallas.filter((f) => f.nivel === "bloquea").length,
    confirmar: fallas.filter((f) => f.nivel === "confirmar").length,
    avisos: fallas.filter((f) => f.nivel === "aviso").length,
    fallas,
  };
}

/** Reúne lo que la guardia necesita del proyecto, con la sesión de quien publica (RLS). */
export async function contextoGuardia(s: SupabaseClient, pid: string): Promise<ContextoGuardia> {
  const [{ data: p }, { data: dic }, { data: mp }, { data: rc }, { data: mf }] = await Promise.all([
    s.schema("core").from("proyecto").select("codigo, vocabulario_vetado, config, cliente_id").eq("id", pid).single(),
    s.schema("evidencia").from("diccionario_nombre").select("termino").eq("proyecto_id", pid),
    s.schema("core").from("miembro_proyecto").select("perfil:perfil_id(nombre)").eq("proyecto_id", pid),
    s.schema("core").from("rol_cliente_proyecto").select("usuario:usuario_cliente_id(perfil:perfil_id(nombre))").eq("proyecto_id", pid),
    s.schema("core").from("miembro_firma").select("perfil:perfil_id(nombre)"),
  ]);
  const nombres = new Set<string>();
  const sumar = (n: string | null | undefined) => {
    if (!n) return;
    const t = n.trim().split(/\s+/);
    nombres.add(n.trim());
    if (t.length > 2) nombres.add(`${t[0]} ${t[t.length - 2]}`);
    if (t.length >= 2) nombres.add(`${t[0]} ${t[t.length - 1]}`);
  };
  for (const m of [...(mp ?? []), ...(mf ?? [])] as unknown as { perfil: { nombre: string } | null }[]) sumar(m.perfil?.nombre);
  for (const r of (rc ?? []) as unknown as { usuario: { perfil: { nombre: string } | null } | null }[]) sumar(r.usuario?.perfil?.nombre);
  const cfg = (p?.config ?? {}) as Record<string, unknown>;
  const umbral = Number(cfg.umbral_dotacion);
  return {
    codigo: p?.codigo ?? "",
    vetado: (p?.vocabulario_vetado ?? []) as string[],
    diccionario: (dic ?? []).map((d) => d.termino as string),
    directorio: [...nombres],
    umbral: Number.isFinite(umbral) && umbral > 0 ? umbral : 5,
  };
}
