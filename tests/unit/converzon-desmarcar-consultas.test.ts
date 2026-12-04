/**
 * Fork Converzon: `converzon_desmarcar_consultas` desmarca só as consultas
 * futuras ainda de pé do contato do negócio, pelo handler da tela, com
 * `requestId` "rule:" (o anti-laço do motor: o "consulta cancelada" que nasce
 * daqui não dispara a regra que tiraria o card de "Perdido").
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ActionCtx } from "@/lib/automation/types";

const cancelar = vi.fn();
vi.mock("@/app/api/v1/agenda/agendamentos/_handler", () => ({
  cancelarAgendamentoHandler: (...args: unknown[]) => cancelar(...args),
}));

import { desmarcarConsultas } from "@/lib/converzon/acao-desmarcar-consultas";

const ORG = "11111111-1111-4111-8111-111111111111";
const CONTATO = "44444444-4444-4444-8444-444444444444";

function bancoCom(linhas: Array<{ id: string }>) {
  const filtros: Array<[string, unknown]> = [];
  const cadeia: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in", "gt"]) {
    cadeia[m] = (...args: unknown[]) => {
      filtros.push([m, args]);
      return cadeia;
    };
  }
  (cadeia as { then: unknown }).then = (ok: (v: unknown) => unknown) => ok({ data: linhas, error: null });
  return { admin: { from: () => cadeia } as unknown as ActionCtx["admin"], filtros };
}

function ctx(admin: ActionCtx["admin"]): ActionCtx {
  return {
    admin,
    organizationId: ORG,
    ruleId: "regra-1",
    ruleName: "Perdido desmarca",
    event: { id: "evento-1", event_type: "lead.lost" } as ActionCtx["event"],
    requestId: "req-1",
    context: { lead: { id: "lead-1", contact_id: CONTATO } },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  cancelar.mockResolvedValue({ status: "cancelled" });
});

describe("converzon_desmarcar_consultas", () => {
  it("desmarca cada consulta futura de pé, com requestId de regra", async () => {
    const { admin, filtros } = bancoCom([{ id: "c1" }, { id: "c2" }]);
    const r = await desmarcarConsultas(ctx(admin), {});

    expect(r.status).toBe("success");
    expect(cancelar).toHaveBeenCalledTimes(2);
    expect(cancelar.mock.calls[0]?.[1]).toMatchObject({ requestId: "rule:regra-1:c1" });
    expect(cancelar.mock.calls[1]?.[2]).toMatchObject({ id: "c2" });
    expect(filtros).toContainEqual(["eq", ["contact_id", CONTATO]]);
    expect(filtros).toContainEqual(["in", ["status", ["pending", "confirmed"]]]);
  });

  it("sem consulta futura: ignora sem cancelar nada", async () => {
    const { admin } = bancoCom([]);
    const r = await desmarcarConsultas(ctx(admin), {});

    expect(r.status).toBe("skipped");
    expect(cancelar).not.toHaveBeenCalled();
  });
});
