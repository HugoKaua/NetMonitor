import { describe, expect, it } from "vitest";
import { toApiError } from "./errors";
import { nearest, segments, ticks } from "./chart";
import { outages } from "./timeline";
import { bps, duration, percent } from "./format";

describe("gráfico", () => {
  it("quebra a linha na queda e na falta de dados", () => {
    const points = [
      { ts: 0, value: 1 }, { ts: 10, value: 2 }, { ts: 20, value: null },
      { ts: 30, value: 3 }, { ts: 100, value: 4 },
    ];
    expect(segments(points, 25).map((s) => s.map((p) => p.ts))).toEqual([[0, 10], [30], [100]]);
  });
  it("usa marcas redondas que cobrem o maior valor", () => {
    expect(ticks(87)).toEqual([0, 50, 100]);
    expect(ticks(0)).toEqual([0, 1]);
  });
  it("acha o ponto mais próximo do cursor", () => {
    expect(nearest([{ ts: 0 }, { ts: 10 }], 7)?.ts).toBe(10);
    expect(nearest([], 7)).toBeUndefined();
  });
});

describe("linha do tempo de quedas", () => {
  const base = { device_name: "AP", cause: "" };
  it("corta na janela, soma por dispositivo e põe o pior primeiro", () => {
    const rows = outages(
      [
        { ...base, id: 1, device_id: 1, started_at: 50, ended_at: 120 }, // começou antes da janela
        { ...base, id: 2, device_id: 2, started_at: 150, ended_at: null }, // ainda aberta
        { ...base, id: 3, device_id: 3, started_at: 10, ended_at: 90 }, // fora da janela
      ],
      100,
      200,
    );
    expect(rows.map((r) => [r.deviceId, r.downtime])).toEqual([[2, 50], [1, 20]]);
    expect(rows[0]!.blocks[0]).toMatchObject({ left: 0.5, width: 0.5 });
  });
});

describe("textos", () => {
  it("não arredonda queda para 100%", () => {
    expect(percent(99.999)).toBe("99,99%");
    expect(percent(100)).toBe("100%");
  });
  it("formata tráfego e duração", () => {
    expect(bps(240_000_000)).toBe("240 Mb/s");
    expect(duration(47 * 60)).toBe("47 min");
    expect(duration(3 * 3600)).toBe("3 h");
  });
  it("leva o erro do servidor para o campo certo", () => {
    const error = toApiError(422, [{ loc: ["body", "host"], msg: "Value error, informe um IP" }]);
    expect(error.fields).toEqual({ host: "informe um IP" });
  });
});
