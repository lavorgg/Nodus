/** Arquivo próprio de propósito: importá-lo não arrasta o Recharts para o bundle da página. */
export function PainelSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Carregando painel">
      <div className="card h-[320px] animate-pulse opacity-60" />
      <div className="card h-[140px] animate-pulse opacity-50" />
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="card h-[380px] animate-pulse opacity-40 lg:col-span-7" />
        <div className="card h-[380px] animate-pulse opacity-40 lg:col-span-5" />
      </div>
    </div>
  );
}
