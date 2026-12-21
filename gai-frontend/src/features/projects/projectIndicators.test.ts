import { describe, expect, it } from "vitest";
import {
  daysBetween,
  fieldDays,
  formatOneDecimal,
  monthsBetween,
} from "./projectIndicators";

describe("cálculos de prazo do Resumo (fórmulas do Netlify)", () => {
  it("dias em campo contam o primeiro e o último dia", () => {
    expect(fieldDays("2026-01-01", "2026-01-01")).toBe(1);
    expect(fieldDays("2026-01-01", "2026-01-31")).toBe(31);
    // Atravessa o horário de verão/ano bissexto sem erro de fuso.
    expect(fieldDays("2028-02-28", "2028-03-01")).toBe(3);
  });

  it("sem uma das datas, ou com fim antes do início, não calcula", () => {
    expect(fieldDays(null, "2026-01-31")).toBeNull();
    expect(fieldDays("2026-02-01", "2026-01-31")).toBeNull();
    expect(monthsBetween("2026-01-01", null)).toBeNull();
    expect(daysBetween("data", "2026-01-01")).toBeNull();
  });

  it("meses = dias ÷ 30,4375, com uma casa; aceita data e hora", () => {
    expect(formatOneDecimal(monthsBetween("2025-12-01", "2026-06-15"))).toBe(
      "6,4",
    );
    expect(
      formatOneDecimal(monthsBetween("2026-01-01", "2026-06-15T23:30:00.000Z")),
    ).toBe("5,4");
    expect(formatOneDecimal("32.00")).toBe("32,0");
    expect(formatOneDecimal(null)).toBeNull();
  });
});
