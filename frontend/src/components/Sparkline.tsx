/** Últimas verificações: barra azul = latência, traço vermelho embaixo = falha. */
export function Sparkline({ values }: { values: (number | null)[] }) {
  const max = Math.max(1, ...values.map((v) => v ?? 0));
  const step = 4;
  const width = 30 * step;
  const offset = 30 - values.length;
  return (
    <svg className="sparkline" width={width} height={22} viewBox={`0 0 ${width} 22`} aria-hidden="true">
      {values.map((value, i) => {
        const x = (offset + i) * step;
        if (value === null) return <rect key={i} x={x} y={19} width={3} height={3} className="spark-fail" />;
        const height = Math.max(2, (value / max) * 20);
        return <rect key={i} x={x} y={22 - height} width={3} height={height} className="spark-ok" />;
      })}
    </svg>
  );
}
