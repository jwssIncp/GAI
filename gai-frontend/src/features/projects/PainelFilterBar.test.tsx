import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PainelFilterBar } from "./PainelFilterBar";
import { commercialFiltersFrom, periodCut } from "./painelFilters";

function renderBar(query = "", commercial = true) {
  const update = vi.fn();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <PainelFilterBar
        params={new URLSearchParams(query)}
        update={update}
        commercial={commercial}
        optionsAvailable={false}
        sortField={<span>ordenação</span>}
      />
    </QueryClientProvider>,
  );
  return update;
}

describe("Filtros do Painel Geral", () => {
  it("calcula os atalhos de período em todos os anos, como no sistema anterior", () => {
    const today = new Date(2026, 11, 15);
    expect(periodCut("prev", today)).toMatchObject({
      to: 1130,
      label: "Até 30/11",
    });
    expect(periodCut("today", today)).toMatchObject({ to: 1215 });
    expect(periodCut("3m", today)).toMatchObject({ from: 901, to: 1130 });
    // Em fevereiro, os 3 meses atravessam a virada do ano.
    expect(periodCut("3m", new Date(2027, 1, 10))).toMatchObject({
      from: 1101,
      to: 131,
    });
    expect(
      commercialFiltersFrom(
        new URLSearchParams(
          "contract_year=2026&contract_month=13&corte=3m&service=CPC 27,Inventário&assets_min=abc&segment= SAUDE &client_sector=public",
        ),
        today,
      ),
    ).toEqual({
      contract_year: "2026",
      contract_md_from: "901",
      contract_md_to: "1130",
      service: "CPC 27,Inventário",
      segment: "SAUDE",
      client_sector: "public",
    });
    expect(
      commercialFiltersFrom(
        new URLSearchParams("client_sector=publico"),
        today,
      ),
    ).toEqual({});
  });

  it("mostra os filtros principais à vista e o resto em Mais filtros", async () => {
    const update = renderBar();
    const bar = screen.getByRole("region", { name: "Filtros do Painel Geral" });
    expect(within(bar).getByLabelText("Ano do contrato")).toBeVisible();
    expect(within(bar).getByLabelText("Mês do contrato")).toBeVisible();
    expect(within(bar).queryByLabelText("Segmento")).toBeNull();
    await userEvent.click(
      within(bar).getByRole("button", { name: /Mais filtros/ }),
    );
    expect(within(bar).getByLabelText("Segmento")).toBeVisible();
    expect(within(bar).getByLabelText("UF")).toBeVisible();
    await userEvent.selectOptions(
      within(bar).getByLabelText("Natureza do cliente"),
      "private",
    );
    expect(update).toHaveBeenLastCalledWith({
      client_sector: "private",
      page: 1,
    });
    await userEvent.click(within(bar).getByLabelText("CPC 27"));
    expect(update).toHaveBeenLastCalledWith({ service: "CPC 27", page: 1 });
    await userEvent.selectOptions(
      within(bar).getByLabelText("Mês do contrato"),
      "3",
    );
    expect(update).toHaveBeenLastCalledWith({ contract_month: "3", page: 1 });
  });

  it("liga e desliga o atalho de período e limpa todos os filtros", async () => {
    const update = renderBar("corte=today&segment=SAUDE&search=alfa");
    const bar = screen.getByRole("region", { name: "Filtros do Painel Geral" });
    // Com filtro de "Mais filtros" em uso, a seção já vem aberta e conta 1.
    expect(
      within(bar).getByRole("button", { name: /Mais filtros \(1\)/ }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(within(bar).getByText("3 em uso")).toBeVisible();
    const today = within(bar).getByRole("button", { name: "Até data atual" });
    expect(today).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(today);
    expect(update).toHaveBeenLastCalledWith({ corte: undefined, page: 1 });
    await userEvent.click(
      within(bar).getByRole("button", { name: "Últimos 3 meses" }),
    );
    expect(update).toHaveBeenLastCalledWith({ corte: "3m", page: 1 });
    await userEvent.click(
      within(bar).getByRole("button", { name: /Limpar filtros/ }),
    );
    expect(update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        search: undefined,
        segment: undefined,
        corte: undefined,
        contract_year: undefined,
        page: 1,
      }),
    );
  });

  it("sem os indicadores comerciais, não mostra os filtros pelo contrato", async () => {
    renderBar("", false);
    const bar = screen.getByRole("region", { name: "Filtros do Painel Geral" });
    expect(within(bar).queryByLabelText("Ano do contrato")).toBeNull();
    expect(within(bar).queryByRole("group", { name: /Período/ })).toBeNull();
    await userEvent.click(
      within(bar).getByRole("button", { name: /Mais filtros/ }),
    );
    expect(within(bar).queryByLabelText("Segmento")).toBeNull();
    expect(within(bar).queryByLabelText("Natureza do cliente")).toBeNull();
    expect(
      within(bar).getByLabelText("Filtrar por tipo de projeto"),
    ).toBeVisible();
  });
});
