import type { SupabaseClient } from "@supabase/supabase-js";

import { cancelarAgendamentoHandler } from "@/app/api/v1/agenda/agendamentos/_handler";
import { sendMessageHandler } from "@/app/api/v1/messages/_handler";
import { adiarAteAJanelaAbrir } from "@/lib/automation/janela-do-canal";
import { ensureConversation } from "@/lib/automation/start-conversation";
import { nomeDoContato } from "@/lib/contacts/rotulo-do-contato";
import { normalizarIdioma } from "@/lib/i18n/idiomas";
import { logger } from "@/lib/logger";

/**
 * Fork Converzon — desmarca a consulta de quem não respondeu ao pedido de
 * confirmação.
 *
 * O consultório pede a confirmação 48 horas antes (o lembrete do tipo). Quem
 * não responder NADA em `CONVERZON_DESMARCAR_SEM_RESPOSTA_HORAS` horas depois
 * do pedido tem a consulta desmarcada, e recebe uma mensagem educada dizendo
 * isso — fica registrado na conversa.
 *
 * DESLIGADO por padrão: sem a variável de ambiente (ou com valor inválido),
 * não faz nada. É decisão do consultório, não do produto.
 *
 * As travas, todas a favor de NÃO desmarcar na dúvida:
 * - só compromisso confirmado, com paciente, que ainda não começou;
 * - o pedido de confirmação SAIU de fato (há mensagem nossa na conversa depois
 *   do carimbo do lembrete) — carimbo sem envio não conta;
 * - qualquer mensagem do paciente depois do pedido conta como resposta (quem
 *   disse "não posso" é atendido pela conversa, não por esta rotina);
 * - fora da janela de envio do número, espera a próxima rodada: desmarcar sem
 *   poder avisar na mesma hora deixaria o paciente sem saber.
 */
const MOLDE_DO_AVISO =
  "Olá, {{primeiro_nome}}. Como não recebemos a confirmação da sua consulta de {{dia}}, às {{hora}}, ela foi desmarcada. Se ainda tiver interesse, é só responder esta mensagem que verificamos um novo horário.";

const MOTIVO = "Desmarcada automaticamente: o paciente não respondeu ao pedido de confirmação.";

export function horasParaDesmarcar(valor: string | undefined = process.env.CONVERZON_DESMARCAR_SEM_RESPOSTA_HORAS): number | null {
  const horas = Number(valor);
  return Number.isFinite(horas) && horas >= 1 && horas <= 168 ? horas : null;
}

/** A mesma montagem de texto do lembrete, recebida de quem chama (sem import circular com a rota). */
type MontarTexto = (entrada: {
  nomeDoContato: string | null;
  titulo: string;
  quando: Date;
  timezone: string;
  local: string | null;
  idioma?: ReturnType<typeof normalizarIdioma>;
  molde?: string | null;
  tipoNome?: string | null;
}) => string;

export async function desmarcarSemResposta(
  admin: SupabaseClient,
  agora: Date,
  requestId: string,
  montarLembrete: MontarTexto,
): Promise<{ desmarcados: number; motivos: Record<string, number> }> {
  const motivos: Record<string, number> = {};
  const pular = (m: string) => {
    motivos[m] = (motivos[m] ?? 0) + 1;
  };
  const horas = horasParaDesmarcar();
  if (horas === null) return { desmarcados: 0, motivos };

  const limite = new Date(agora.getTime() - horas * 3_600_000).toISOString();
  const { data, error } = await admin
    .from("calendar_appointments")
    .select("id, organization_id, contact_id, conversation_id, title, starts_at, reminder_sent_at, calendar_event_types(name)")
    .eq("status", "confirmed")
    .not("contact_id", "is", null)
    .not("reminder_sent_at", "is", null)
    .lte("reminder_sent_at", limite)
    .gt("starts_at", agora.toISOString())
    .order("starts_at", { ascending: true })
    .limit(50);
  if (error) {
    logger.error("[converzon.desmarcar] consulta falhou", { error: error.message, requestId });
    return { desmarcados: 0, motivos };
  }

  let desmarcados = 0;
  for (const linha of (data ?? []) as Array<{
    id: string;
    organization_id: string;
    contact_id: string;
    conversation_id: string | null;
    title: string;
    starts_at: string;
    reminder_sent_at: string;
    calendar_event_types: { name?: string } | Array<{ name?: string }> | null;
  }>) {
    const org = linha.organization_id;

    // O paciente respondeu qualquer coisa depois do pedido? Então não é com esta rotina.
    const { data: resposta } = await admin
      .from("messages")
      .select("id")
      .eq("organization_id", org)
      .eq("contact_id", linha.contact_id)
      .eq("direction", "inbound")
      .gt("sent_at", linha.reminder_sent_at)
      .limit(1);
    if ((resposta ?? []).length > 0) {
      pular("respondeu");
      continue;
    }

    // O pedido saiu de fato? (o carimbo vem ANTES do envio; 10 min de folga)
    const desde = new Date(new Date(linha.reminder_sent_at).getTime() - 10 * 60_000).toISOString();
    const { data: pedido } = await admin
      .from("messages")
      .select("conversation_id, conversations(channel_session_id)")
      .eq("organization_id", org)
      .eq("contact_id", linha.contact_id)
      .eq("direction", "outbound")
      .gte("sent_at", desde)
      .order("sent_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    const conversaDoPedido = pedido as
      | { conversation_id: string; conversations: { channel_session_id?: string } | Array<{ channel_session_id?: string }> | null }
      | null;
    const embed = conversaDoPedido?.conversations;
    const canal = (Array.isArray(embed) ? embed[0] : embed)?.channel_session_id ?? null;
    if (!conversaDoPedido || !canal) {
      pular("pedido_nao_saiu");
      continue;
    }

    if (await adiarAteAJanelaAbrir(admin, org, canal)) {
      pular("fora_da_janela");
      continue;
    }

    const [{ data: contato }, { data: organizacao }] = await Promise.all([
      admin.from("contacts").select("id, name, display_name, is_blocked").eq("id", linha.contact_id).eq("organization_id", org).maybeSingle(),
      admin.from("organizations").select("timezone, locale").eq("id", org).maybeSingle(),
    ]);
    if (!contato) {
      pular("sem_contato");
      continue;
    }

    try {
      await cancelarAgendamentoHandler(
        admin as never,
        { organization_id: org, actor: { type: "webhook_source", id: linha.id }, requestId: `converzon-desmarcar:${linha.id}` },
        { id: linha.id, reason: MOTIVO },
      );
    } catch (err) {
      logger.error("[converzon.desmarcar] cancelamento falhou", {
        appointmentId: linha.id,
        error: err instanceof Error ? err.message : String(err),
        requestId,
      });
      pular("cancelamento_falhou");
      continue;
    }
    desmarcados += 1;

    if ((contato as { is_blocked?: boolean }).is_blocked) {
      pular("contato_bloqueado_sem_aviso");
      continue;
    }
    const tipo = Array.isArray(linha.calendar_event_types) ? linha.calendar_event_types[0] : linha.calendar_event_types;
    const corpo = montarLembrete({
      nomeDoContato: nomeDoContato(contato as never),
      titulo: linha.title,
      quando: new Date(linha.starts_at),
      timezone: (organizacao as { timezone?: string } | null)?.timezone ?? "America/Sao_Paulo",
      local: null,
      idioma: normalizarIdioma((organizacao as { locale?: string } | null)?.locale),
      molde: MOLDE_DO_AVISO,
      tipoNome: tipo?.name ?? null,
    });
    try {
      const conversaId = await ensureConversation(admin, org, linha.contact_id, canal);
      await sendMessageHandler(
        admin as never,
        { organization_id: org, actor: { type: "webhook_source", id: linha.id }, requestId: `converzon-desmarcar:${linha.id}` },
        { conversation_id: conversaId, type: "text", body: corpo } as Parameters<typeof sendMessageHandler>[2],
      );
    } catch (err) {
      logger.error("[converzon.desmarcar] aviso de desmarcação falhou", {
        appointmentId: linha.id,
        error: err instanceof Error ? err.message : String(err),
        requestId,
      });
      pular("aviso_falhou");
    }
  }

  if (desmarcados > 0 || Object.keys(motivos).length > 0) {
    logger.info("[converzon.desmarcar] rodada", { desmarcados, motivos, requestId });
  }
  return { desmarcados, motivos };
}
