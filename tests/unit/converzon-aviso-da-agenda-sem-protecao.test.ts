/**
 * Fork Converzon: o aviso que nasce de um evento da agenda (`appointment.*`)
 * sai mesmo com o compromisso de pé.
 *
 * A proteção da agenda cala follow-up e campanha enquanto há horário marcado.
 * O aviso do próprio horário ("sua consulta está marcada, o endereço é...") é
 * a exceção: o `postponeUntil` já pulava a proteção, mas o envio ainda a
 * conferia de novo (chamada direta + `proactiveContext` no handler) e recusava
 * com `agenda:agendado`. Aqui se prova que, para `appointment.*`, nenhuma das
 * duas roda; e, para os outros eventos, as duas continuam rodando.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ActionCtx, ActionResultDetail } from "@/lib/automation/types";

const sendMessageHandler = vi.fn();
const assertAgendaEffectSupabase = vi.fn();

vi.mock("@/app/api/v1/messages/_handler", () => ({
  sendMessageHandler: (...args: unknown[]) => sendMessageHandler(...args),
}));
vi.mock("@/lib/automation/throttle", () => ({
  espacarEnvio: vi.fn(async () => undefined),
  checkDailyLimit: vi.fn(async () => ({ allowed: true })),
}));
vi.mock("@/lib/atendimento/origem-automacao", () => ({
  serviceForAutomation: vi.fn(async () => ({ conversation_id: "conversa-1" })),
}));
vi.mock("@/lib/agenda/efeito", () => ({
  assertAgendaEffectSupabase: (...args: unknown[]) => assertAgendaEffectSupabase(...args),
}));
vi.mock("@/lib/automation/desfecho-do-envio", () => ({
  reportarEnvio: vi.fn(async (_ctx: unknown, type: string) => ({ type, status: "success" as const })),
}));
vi.mock("@/lib/agent-engine/db/request-pool", () => ({ getRequestPool: () => ({}) }));

import { getAction } from "@/lib/automation/actions";
import "@/lib/automation/actions/send-whatsapp";

const ORG = "11111111-1111-4111-8111-111111111111";
const CONTATO = "44444444-4444-4444-8444-444444444444";

function executar(eventType: string): Promise<ActionResultDetail> {
  const acao = getAction("send_whatsapp_message");
  if (!acao) throw new Error("send_whatsapp_message não está registrada");
  const ctx: ActionCtx = {
    admin: {} as ActionCtx["admin"],
    organizationId: ORG,
    ruleId: "regra-1",
    ruleName: "Endereço da consulta",
    event: { id: "evento-1", event_type: eventType } as ActionCtx["event"],
    requestId: "req-1",
    context: { contact: { id: CONTATO, phone_number: "+551****8888" } },
  };
  return acao.execute(ctx, { channel_session_id: "canal-1", template: "Sua consulta está marcada." });
}

beforeEach(() => {
  vi.clearAllMocks();
  sendMessageHandler.mockResolvedValue({ id: "mensagem-1", status: "sent" });
  assertAgendaEffectSupabase.mockRejectedValue(new Error("agenda:agendado"));
});

describe("send_whatsapp_message e a proteção da agenda", () => {
  it("appointment.created: envia sem conferir a proteção", async () => {
    const r = await executar("appointment.created");

    expect(r.status).toBe("success");
    expect(assertAgendaEffectSupabase).not.toHaveBeenCalled();
    expect(sendMessageHandler).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ proactiveContext: undefined }),
      expect.anything(),
    );
  });

  it("outro evento: a proteção continua valendo", async () => {
    const r = await executar("lead.stage_changed");

    expect(r.status).not.toBe("success");
    expect(assertAgendaEffectSupabase).toHaveBeenCalledWith({}, { organizationId: ORG, contactId: CONTATO });
    expect(sendMessageHandler).not.toHaveBeenCalled();
  });
});
