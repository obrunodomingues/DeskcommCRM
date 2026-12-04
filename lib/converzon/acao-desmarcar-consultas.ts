/**
 * Fork Converzon — ação `converzon_desmarcar_consultas`.
 *
 * O consultório move o card para "Perdido" quando o paciente desiste, e o
 * horário continuava ocupado na agenda: eram duas tarefas para o mesmo fato.
 * Ligada a uma regra (`lead.lost`, por exemplo), esta ação desmarca os
 * compromissos FUTUROS ainda de pé do contato do negócio, pelo mesmo
 * `cancelarAgendamentoHandler` da tela (histórico, Google e gatilhos iguais).
 *
 * Não avisa o paciente: quem perde o negócio já conversou com ele.
 * `config.motivo` vira o motivo do cancelamento (padrão abaixo).
 */
import { cancelarAgendamentoHandler } from "@/app/api/v1/agenda/agendamentos/_handler";
import { registerAction } from "@/lib/automation/actions";
import { mensagemDeErro } from "@/lib/automation/actions/erro-legivel";
import type { ActionCtx, ActionResultDetail } from "@/lib/automation/types";

const TIPO = "converzon_desmarcar_consultas";
const MOTIVO_PADRAO = "Negócio marcado como perdido no funil.";

async function contatoDoNegocio(ctx: ActionCtx): Promise<string | null> {
  const lead = ctx.context.lead as { id?: string; contact_id?: string | null } | undefined;
  if (lead?.contact_id) return lead.contact_id;
  const contato = ctx.context.contact as { id?: string } | undefined;
  if (contato?.id) return contato.id;
  if (!lead?.id) return null;
  const { data } = await ctx.admin
    .from("crm_leads")
    .select("contact_id")
    .eq("organization_id", ctx.organizationId)
    .eq("id", lead.id)
    .maybeSingle();
  return (data as { contact_id?: string | null } | null)?.contact_id ?? null;
}

export async function desmarcarConsultas(
  ctx: ActionCtx,
  config: Record<string, unknown>,
): Promise<ActionResultDetail> {
  const motivo =
    typeof config.motivo === "string" && config.motivo.trim().length >= 3 ? config.motivo.trim() : MOTIVO_PADRAO;
  try {
    const contactId = await contatoDoNegocio(ctx);
    if (!contactId) return { type: TIPO, status: "skipped", detail: { reason: "no_contact" } };

    const { data, error } = await ctx.admin
      .from("calendar_appointments")
      .select("id")
      .eq("organization_id", ctx.organizationId)
      .eq("contact_id", contactId)
      .in("status", ["pending", "confirmed"])
      .gt("starts_at", new Date().toISOString());
    if (error) throw new Error(error.message);
    const ids = ((data ?? []) as Array<{ id: string }>).map((l) => l.id);
    if (ids.length === 0) return { type: TIPO, status: "skipped", detail: { reason: "sem_consulta_futura" } };

    for (const id of ids) {
      await cancelarAgendamentoHandler(
        ctx.admin as never,
        {
          organization_id: ctx.organizationId,
          actor: { type: "webhook_source", id: ctx.ruleId },
          requestId: `rule:${ctx.ruleId}:${id}`,
        },
        { id, reason: motivo },
      );
    }
    return { type: TIPO, status: "success", detail: { desmarcadas: ids } };
  } catch (err) {
    return { type: TIPO, status: "failed", error: mensagemDeErro(err) };
  }
}

registerAction({ type: TIPO, execute: desmarcarConsultas });
