import { describe, expect, it } from "vitest";

import {
  agruparTarefas,
  diaEmBrasilia,
  estaAtrasada,
  prazoDoDia,
  somarDias,
} from "@/lib/converzon/tarefas-do-dia";

/**
 * Fork Converzon — as tarefas soltas da tela Projetos agrupam por dia de
 * Brasília: atrasadas e de hoje juntas, amanhã, próximos dias e sem data.
 */

const tarefa = (id: string, due_date: string | null, created_at = "2026-12-01T10:00:00Z") => ({
  id,
  title: id,
  due_date,
  created_at,
});

describe("tarefas do dia a dia (fork Converzon)", () => {
  it("o prazo do dia cai no mesmo dia em Brasília", () => {
    expect(diaEmBrasilia(prazoDoDia("2026-12-01"))).toBe("2026-12-01");
  });

  it("23h de Brasília ainda é o mesmo dia, mesmo já sendo o dia seguinte em UTC", () => {
    expect(diaEmBrasilia("2026-12-02T02:30:00Z")).toBe("2026-12-01");
  });

  it("soma dias atravessando o mês e o ano", () => {
    expect(somarDias("2026-11-30", 1)).toBe("2026-12-01");
    expect(somarDias("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("agrupa em hoje (com as atrasadas primeiro), amanhã, próximos dias e sem data", () => {
    const g = agruparTarefas(
      [
        tarefa("sem-data", null),
        tarefa("depois", prazoDoDia("2026-12-05")),
        tarefa("amanha", prazoDoDia("2026-12-02")),
        tarefa("hoje", prazoDoDia("2026-12-01")),
        tarefa("atrasada", prazoDoDia("2026-11-28")),
      ],
      "2026-12-01",
    );
    expect(g.hoje.map((t) => t.id)).toEqual(["atrasada", "hoje"]);
    expect(g.amanha.map((t) => t.id)).toEqual(["amanha"]);
    expect(g.proximas.map((t) => t.id)).toEqual(["depois"]);
    expect(g.semData.map((t) => t.id)).toEqual(["sem-data"]);
  });

  it("atrasada é só o que venceu antes de hoje", () => {
    expect(estaAtrasada(tarefa("a", prazoDoDia("2026-11-30")), "2026-12-01")).toBe(true);
    expect(estaAtrasada(tarefa("b", prazoDoDia("2026-12-01")), "2026-12-01")).toBe(false);
    expect(estaAtrasada(tarefa("c", null), "2026-12-01")).toBe(false);
  });
});
