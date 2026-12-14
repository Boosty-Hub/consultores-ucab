import { inflateRawSync } from "node:zlib";

/**
 * Lector de ZIP sin dependencias. Trabaja sobre un archivo remoto por rangos (HTTP Range): lee solo el
 * directorio central y, después, cada entrada que se pide. Así un zip de 30 MB no se descarga entero
 * en cada lote del importador.
 */
export type EntradaZip = { nombre: string; metodo: number; comprimido: number; tamano: number; local: number };

// Mitad alta de la página de códigos 437 (nombres de archivo de ZIP creados en Windows sin la marca UTF-8).
const CP437 = "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ";
function nombreDe(b: Buffer, utf8: boolean) {
  if (utf8) return b.toString("utf8");
  let s = "";
  for (const c of b) s += c < 128 ? String.fromCharCode(c) : CP437[c - 128];
  return s;
}

type LeerRango = (desde: number, hasta: number) => Promise<Buffer>; // hasta inclusivo

export function rangoRemoto(url: string): { leer: LeerRango; tamano: () => Promise<number> } {
  let total: number | null = null;
  const leer: LeerRango = async (desde, hasta) => {
    const r = await fetch(url, { headers: { Range: `bytes=${desde}-${hasta}` }, cache: "no-store" });
    if (!r.ok) throw new Error(`No se pudo leer el archivo (${r.status}).`);
    const b = Buffer.from(await r.arrayBuffer());
    // Un servidor sin soporte de rangos devuelve el archivo entero (200): se recorta.
    return r.status === 200 ? b.subarray(desde, hasta + 1) : b;
  };
  return {
    leer,
    tamano: async () => {
      if (total !== null) return total;
      // Se lee el cuerpo (un byte) en vez de cancelarlo: cancelar una respuesta de fetch dentro de Next.js puede quedar colgado.
      const r = await fetch(url, { headers: { Range: "bytes=0-0" }, cache: "no-store" });
      const cr = r.headers.get("content-range");
      total = cr ? Number(cr.split("/")[1]) : Number(r.headers.get("content-length"));
      await r.arrayBuffer();
      if (!total) throw new Error("No se pudo conocer el tamaño del archivo.");
      return total;
    },
  };
}

/** Lista las entradas del ZIP (sin carpetas). */
export async function entradasZip(fuente: { leer: LeerRango; tamano: () => Promise<number> }): Promise<EntradaZip[]> {
  const total = await fuente.tamano();
  const cola = await fuente.leer(Math.max(0, total - 65_557), total - 1);
  const fin = cola.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (fin < 0) throw new Error("No es un ZIP válido.");
  const n = cola.readUInt16LE(fin + 10);
  const largo = cola.readUInt32LE(fin + 12);
  const inicio = cola.readUInt32LE(fin + 16);
  if (inicio === 0xffffffff) throw new Error("ZIP64 no soportado: vuelve a comprimir el archivo.");
  const cd = await fuente.leer(inicio, inicio + largo - 1);
  const out: EntradaZip[] = [];
  let p = 0;
  for (let i = 0; i < n && p + 46 <= cd.length; i++) {
    if (cd.readUInt32LE(p) !== 0x02014b50) break;
    const flags = cd.readUInt16LE(p + 8);
    const ln = cd.readUInt16LE(p + 28), le = cd.readUInt16LE(p + 30), lc = cd.readUInt16LE(p + 32);
    const nombre = nombreDe(cd.subarray(p + 46, p + 46 + ln), (flags & 0x800) !== 0);
    if (!nombre.endsWith("/")) {
      out.push({ nombre, metodo: cd.readUInt16LE(p + 10), comprimido: cd.readUInt32LE(p + 20), tamano: cd.readUInt32LE(p + 24), local: cd.readUInt32LE(p + 42) });
    }
    p += 46 + ln + le + lc;
  }
  return out;
}

/** Contenido descomprimido de una entrada. */
export async function leerEntrada(fuente: { leer: LeerRango }, e: EntradaZip): Promise<Buffer> {
  const cab = await fuente.leer(e.local, e.local + 29);
  if (cab.readUInt32LE(0) !== 0x04034b50) throw new Error(`Entrada dañada: ${e.nombre}`);
  const inicio = e.local + 30 + cab.readUInt16LE(26) + cab.readUInt16LE(28);
  const datos = e.comprimido ? await fuente.leer(inicio, inicio + e.comprimido - 1) : Buffer.alloc(0);
  if (e.metodo === 0) return datos;
  if (e.metodo === 8) return inflateRawSync(datos);
  throw new Error(`Compresión no soportada (${e.metodo}) en ${e.nombre}`);
}

/** Fuente en memoria (un archivo ya descargado, como un .xlsx, que por dentro también es un ZIP). */
export function fuenteBuffer(buf: Buffer): { leer: LeerRango; tamano: () => Promise<number> } {
  return { leer: async (desde, hasta) => buf.subarray(desde, hasta + 1), tamano: async () => buf.length };
}
