/**
 * Fork Converzon: com `antesDaProxima`, a pausa entre bolhas é dele (com o
 * "digitando…" e a espera proporcional à bolha), e o jitter puro não roda.
 * Sem ele, o comportamento de antes fica intacto.
 */
import { describe, expect, it, vi } from "vitest";

import { sendInBubbles } from "@/lib/agent-engine/agent/split-message";

const CORPO = "Primeira parte da resposta.\n\nSegunda parte.\n\nTerceira parte.";

describe("sendInBubbles: pausa entre bolhas", () => {
  it("chama antesDaProxima para cada bolha depois da primeira, no lugar do jitter", async () => {
    const enviadas: string[] = [];
    const antesDaProxima = vi.fn(async () => {});
    const sleep = vi.fn(async () => {});
    await sendInBubbles(CORPO, {
      enabled: true,
      maxChars: 30,
      sleep,
      jitter: () => 1500,
      antesDaProxima,
      send: async (b) => {
        enviadas.push(b);
        return { kind: "sent" } as never;
      },
    });

    expect(enviadas.length).toBe(3);
    expect(antesDaProxima).toHaveBeenCalledTimes(2);
    expect(antesDaProxima).toHaveBeenNthCalledWith(1, enviadas[1]);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("sem antesDaProxima, segue o jitter de antes", async () => {
    const sleep = vi.fn(async () => {});
    await sendInBubbles(CORPO, {
      enabled: true,
      maxChars: 30,
      sleep,
      jitter: () => 1500,
      send: async () => ({ kind: "sent" }) as never,
    });

    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(1500);
  });
});
