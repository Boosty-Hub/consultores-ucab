"use client";
export function Imprimir() {
  return <button type="button" onClick={() => window.print()} className="btn py-1 text-xs">Imprimir o guardar PDF</button>;
}
