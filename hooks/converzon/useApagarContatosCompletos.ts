"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";

/**
 * Fork Converzon — excluir no FUNIL apaga o contato inteiro, como o "Excluir
 * contato" da conversa: contato, conversas, mensagens, cards e compromissos
 * passados (`converzon_apagar_contato_completo`, converzon/sql/0003).
 *
 * No consultório, "excluir" no funil é tirar spam e oferta comercial do CRM.
 * Apagar só o card deixava a conversa no WhatsApp e o mesmo contato voltava a
 * aparecer — o que o Dr. relatou como "não sincroniza".
 *
 * Um por vez, e o que falhar (ex.: paciente com consulta futura) é contado e
 * avisado sem interromper os outros.
 */
export function useApagarContatosCompletos() {
  const t = useT();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (contactIds: string[]) => {
      const unicos = [...new Set(contactIds.filter(Boolean))];
      let falhas = 0;
      for (const id of unicos) {
        try {
          await apiClient.post(`/api/v1/converzon/contatos/${id}/apagar`, {});
        } catch {
          falhas += 1;
        }
      }
      return { apagados: unicos.length - falhas, falhas };
    },
    onSuccess: ({ apagados, falhas }) => {
      for (const chave of ["board", "kanban", "conversations", "conversation-counts", "contacts"]) {
        void qc.invalidateQueries({ queryKey: [chave] });
      }
      if (falhas > 0) {
        toast.error(
          t("{n} contato(s) não foram apagados. Quem tem consulta marcada precisa ter a consulta cancelada antes.").replace(
            "{n}",
            String(falhas),
          ),
        );
      } else if (apagados > 0) {
        toast.success(t("Contato e conversas apagados."));
      }
    },
  });
}
