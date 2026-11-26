import { createAdminClient } from "@/lib/supabase/admin";
import { fichaDoCompromisso, type FichaDoCompromisso } from "@/lib/converzon/ficha-do-compromisso";
import { logger } from "@/lib/logger";
import { corValida, type CorDoCard } from "@/lib/converzon/ficha-do-compromisso";

/**
 * Fork Converzon — a cor do card na agenda (`converzon/sql/0005`).
 *
 * Leitura TOLERANTE: sem a tabela (instalação que não aplicou o SQL) ou com
 * erro de leitura, devolve mapa vazio e a agenda segue sem cor. Cor é
 * cortesia; a listagem não pode morrer por ela.
 */
export async function coresDosCompromissos(
  organizationId: string,
  ids: string[],
): Promise<Map<string, CorDoCard>> {
  const cores = new Map<string, CorDoCard>();
  if (ids.length === 0) return cores;
  try {
    const { data, error } = await createAdminClient()
      .from("converzon_cor_do_compromisso" as never)
      .select("appointment_id, cor")
      .eq("organization_id", organizationId)
      .in("appointment_id", ids);
    if (error) {
      logger.warn("[converzon.cor] leitura da cor falhou — agenda sem cor", { erro: error.message });
      return cores;
    }
    for (const linha of (data ?? []) as Array<{ appointment_id: string; cor: unknown }>) {
      if (corValida(linha.cor)) cores.set(linha.appointment_id, linha.cor);
    }
  } catch (erro) {
    logger.warn("[converzon.cor] leitura da cor falhou — agenda sem cor", { erro: String(erro) });
  }
  return cores;
}

/**
 * A FICHA de cada compromisso (nascimento, pagamento, celular, origem) para o
 * card da agenda do consultório.
 *
 * Leitura à parte, e não na listagem compartilhada (`lib/agenda/consulta.ts`):
 * a listagem também responde ao assistente, e a anotação interna não pode
 * chegar a ele por ali. Aqui ela só vira o resumo que a tela mostra. Tolerante
 * como a cor: com erro, a agenda segue sem a ficha.
 */
export async function fichasDosCompromissos(
  organizationId: string,
  ids: string[],
): Promise<Map<string, FichaDoCompromisso>> {
  const fichas = new Map<string, FichaDoCompromisso>();
  if (ids.length === 0) return fichas;
  try {
    const { data, error } = await createAdminClient()
      .from("calendar_appointments")
      .select("id, notes, created_by_kind, created_by_agent_id, conversation_id, contacts(phone_number, birthdate)")
      .eq("organization_id", organizationId)
      .in("id", ids);
    if (error) {
      logger.warn("[converzon.ficha] leitura da ficha falhou — agenda sem ficha", { erro: error.message });
      return fichas;
    }
    for (const linha of (data ?? []) as Array<Record<string, unknown>>) {
      const embed = linha.contacts as
        | { phone_number?: string | null; birthdate?: string | null }
        | Array<{ phone_number?: string | null; birthdate?: string | null }>
        | null;
      const contato = Array.isArray(embed) ? (embed[0] ?? null) : embed;
      fichas.set(
        String(linha.id),
        fichaDoCompromisso({
          notes: (linha.notes as string | null) ?? null,
          created_by_kind: (linha.created_by_kind as string | null) ?? null,
          created_by_agent_id: (linha.created_by_agent_id as string | null) ?? null,
          conversation_id: (linha.conversation_id as string | null) ?? null,
          contatoTelefone: contato?.phone_number ?? null,
          contatoNascimento: contato?.birthdate ?? null,
        }),
      );
    }
  } catch (erro) {
    logger.warn("[converzon.ficha] leitura da ficha falhou — agenda sem ficha", { erro: String(erro) });
  }
  return fichas;
}
