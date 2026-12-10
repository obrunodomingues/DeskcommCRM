/**
 * Fork Converzon: o `message.ack` do WAHA só faz o ack da mensagem SUBIR.
 *
 * O WhatsApp entrega os acks fora de ordem: o "servidor" (1) pode chegar
 * depois do "entregue" (2) ou do "lido" (3). Gravar o último que chegou fazia a
 * mensagem voltar a um tique na tela. A escrita leva o filtro
 * `ack.is.null,ack.lt.<novo>`, e é o banco que decide: ack menor não casa linha.
 */
import { describe, expect, it } from "vitest";

import { dispatchWahaEvent } from "@/lib/waha/ingest";

const SESSION = { id: "sessao-1", organization_id: "org-1" };

function bancoDeMentira() {
  const chamadas: Array<{ update: Record<string, unknown>; filtros: Array<[string, unknown[]]> }> = [];
  const admin = {
    from: () => ({
      update: (update: Record<string, unknown>) => {
        const filtros: Array<[string, unknown[]]> = [];
        chamadas.push({ update, filtros });
        const cadeia: Record<string, unknown> = {};
        for (const m of ["eq", "in", "or"]) {
          cadeia[m] = (...args: unknown[]) => {
            filtros.push([m, args]);
            return cadeia;
          };
        }
        (cadeia as { then: unknown }).then = (ok: (v: unknown) => unknown) => ok({ data: null, error: null });
        return cadeia;
      },
    }),
  };
  return { admin, chamadas };
}

describe("message.ack: o ack só sobe", () => {
  it("grava com o filtro que impede o ack de descer", async () => {
    const { admin, chamadas } = bancoDeMentira();
    await dispatchWahaEvent(
      admin as never,
      SESSION as never,
      { event: "message.ack", session: "default", payload: { id: "true_5561999@c.us_3EB0AAAABBBBCCCCDDDD", ack: 1 } },
      "req-1",
    );

    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]?.update).toMatchObject({ ack: 1, status: "sent" });
    expect(chamadas[0]?.filtros).toContainEqual(["or", ["ack.is.null,ack.lt.1"]]);
  });

  it("o lido grava data de entrega e de leitura, com o mesmo filtro", async () => {
    const { admin, chamadas } = bancoDeMentira();
    await dispatchWahaEvent(
      admin as never,
      SESSION as never,
      { event: "message.ack", session: "default", payload: { id: "3EB0AAAABBBBCCCCDDDD", ack: 3 } },
      "req-1",
    );

    expect(chamadas[0]?.update).toMatchObject({ ack: 3, status: "read" });
    expect(chamadas[0]?.update.delivered_at).toBeTruthy();
    expect(chamadas[0]?.filtros).toContainEqual(["or", ["ack.is.null,ack.lt.3"]]);
  });
});
