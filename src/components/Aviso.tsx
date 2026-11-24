export function Aviso({ ok, error }: { ok?: string | string[]; error?: string | string[] }) {
  const o = typeof ok === "string" ? ok : null;
  const e = typeof error === "string" ? error : null;
  if (!o && !e) return null;
  return (
    <div role={e ? "alert" : "status"} className={`rounded-lg p-3 text-sm ${e ? "bg-bad-soft text-bad" : "bg-ok-soft text-ok"}`}>
      {e ?? o}
    </div>
  );
}
