/** Contas do gráfico, separadas do desenho para poderem ser testadas. */
export type XY = { ts: number; value: number | null };

/** Separa a linha onde houve queda ou falta de dados, em vez de ligar os pontos por cima do buraco. */
export function segments(points: XY[], maxGap: number): { ts: number; value: number }[][] {
  const result: { ts: number; value: number }[][] = [];
  let current: { ts: number; value: number }[] = [];
  for (const { ts, value } of points) {
    const last = current.at(-1);
    if (value === null || (last && ts - last.ts > maxGap)) {
      if (current.length) result.push(current);
      current = [];
    }
    if (value !== null) current.push({ ts, value });
  }
  if (current.length) result.push(current);
  return result;
}

/** Topo "redondo" do eixo e as marcas: 1, 2 ou 5 vezes uma potência de 10. */
export function ticks(max: number, count = 4): number[] {
  if (max <= 0) return [0, 1];
  const rough = max / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 5, 10].find((m) => m * power >= rough) ?? 10) * power;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

export function nearest<T extends { ts: number }>(points: T[], ts: number): T | undefined {
  return points.reduce<T | undefined>(
    (best, p) => (best === undefined || Math.abs(p.ts - ts) < Math.abs(best.ts - ts) ? p : best),
    undefined,
  );
}
