"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { CORES_DO_CARD, type CorDoCard } from "@/lib/converzon/ficha-do-compromisso";
import { cn } from "@/lib/utils";

import { FAIXA_DA_COR } from "./GradeDaAgenda";
import type { Agendamento } from "./tipos";

/**
 * Fork Converzon — o que o consultório faz direto do compromisso, sem sair da
 * agenda: abrir a conversa com o paciente, entrar na teleconsulta e dar uma
 * cor ao card (ex.: "tem pendência").
 */
export function AcoesDoCompromissoConverzon({
  id,
  contactId,
  conversationId,
  linkDaReuniao,
}: {
  id: string;
  contactId: string | null;
  conversationId: string | null;
  linkDaReuniao: string | null;
}) {
  const t = useT();
  const qc = useQueryClient();
  const [abrindo, setAbrindo] = React.useState(false);

  // A cor atual mora na lista da grade (a rota da lista a entrega); o detalhe não a busca de novo.
  const corAtual = React.useMemo(() => {
    for (const [, lista] of qc.getQueriesData<Agendamento[]>({ queryKey: ["agenda", "agendamentos"] })) {
      const achado = lista?.find((a) => a.id === id);
      if (achado) return achado.cor ?? null;
    }
    return null;
  }, [qc, id]);
  const [cor, setCor] = React.useState<CorDoCard | null>(corAtual);

  async function abrirConversa() {
    if (conversationId) {
      window.location.assign(`/app/inbox?id=${conversationId}`);
      return;
    }
    if (!contactId || abrindo) return;
    setAbrindo(true);
    try {
      const r = await apiClient.post<{ data?: { conversation_id: string } }>(
        "/api/v1/conversations/open-with-contact",
        { contact_id: contactId },
      );
      const conversa =
        (r as unknown as { data?: { conversation_id?: string } }).data?.conversation_id ??
        (r as unknown as { conversation_id?: string }).conversation_id;
      if (!conversa) throw new Error("sem_conversa");
      window.location.assign(`/app/inbox?id=${conversa}`);
    } catch {
      toast.error(t("Não foi possível abrir a conversa."));
    } finally {
      setAbrindo(false);
    }
  }

  const rotuloDaCor: Record<CorDoCard, string> = {
    vermelho: t("vermelho"),
    laranja: t("laranja"),
    amarelo: t("amarelo"),
    verde: t("verde"),
    azul: t("azul"),
    roxo: t("roxo"),
  };

  async function mudarCor(nova: CorDoCard | null) {
    const anterior = cor;
    setCor(nova);
    try {
      await apiClient.post(`/api/v1/converzon/compromissos/${id}/cor`, { cor: nova });
      await qc.invalidateQueries({ queryKey: ["agenda", "agendamentos"] });
    } catch {
      setCor(anterior);
      toast.error(t("Não foi possível mudar a cor."));
    }
  }

  return (
    <div className="space-y-3" data-testid="acoes-do-compromisso-converzon">
      <div className="flex flex-wrap gap-2">
        {(conversationId || contactId) && (
          <Button size="sm" onClick={() => void abrirConversa()} disabled={abrindo}>
            {t("Abrir conversa")}
          </Button>
        )}
        {linkDaReuniao && (
          <Button size="sm" variant="outline" asChild>
            <a href={linkDaReuniao} target="_blank" rel="noopener noreferrer">
              {t("Entrar na teleconsulta")}
            </a>
          </Button>
        )}
      </div>
      <div>
        <p className="mb-1 text-sm text-text-muted">{t("Cor do card")}</p>
        <div className="flex flex-wrap items-center gap-2">
          {CORES_DO_CARD.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={rotuloDaCor[c]}
              aria-pressed={cor === c}
              title={rotuloDaCor[c]}
              onClick={() => void mudarCor(c)}
              className={cn(
                "h-6 w-6 rounded-full border border-border",
                cor === c && "ring-2 ring-offset-2 ring-text",
              )}
              style={{ backgroundColor: FAIXA_DA_COR[c] }}
            />
          ))}
          {cor && (
            <button
              type="button"
              onClick={() => void mudarCor(null)}
              className="text-xs text-text-muted underline"
            >
              {t("Tirar a cor")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
