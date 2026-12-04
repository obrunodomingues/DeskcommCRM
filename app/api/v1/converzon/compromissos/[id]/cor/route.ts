import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { fail, ok } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { CORES_DO_CARD } from "@/lib/converzon/ficha-do-compromisso";
import { traduzir } from "@/lib/i18n/dicionario";
import { requireSupportWrite } from "@/lib/impersonate/support";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

const corpoSchema = z.object({ cor: z.enum(CORES_DO_CARD).nullable() });

/**
 * Fork Converzon — a cor do card na agenda (converzon/sql/0005).
 *
 * Marcação livre do consultório (ex.: "tem pendência"). Não mexe no
 * compromisso, não avisa ninguém e não sobe para o Google: é só a cor do card
 * na tela. `cor: null` tira a cor.
 */
export async function POST(req: NextRequest, ctx: Context): Promise<Response> {
  const supportDenied = await requireSupportWrite();
  if (supportDenied) return supportDenied;

  const requestId = randomUUID();
  const { id } = await ctx.params;
  const authz = await requireRole("agent", { requestId, resource: "agenda" });
  if (!authz.ok) return authz.response;
  const t = (texto: string) => traduzir(texto, authz.user.idioma);

  if (!z.uuid().safeParse(id).success) {
    return fail("validation_failed", t("Compromisso inválido."), 422, { requestId });
  }
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) {
    return fail("validation_failed", t("Cor inválida."), 422, { requestId });
  }

  const orgId = authz.org.orgId;
  const admin = createAdminClient();
  const { data: compromisso, error: leituraErro } = await admin
    .from("calendar_appointments")
    .select("id")
    .eq("organization_id", orgId)
    .eq("id", id)
    .maybeSingle();
  if (leituraErro) {
    return fail("internal_error", t("Não foi possível mudar a cor."), 500, { requestId });
  }
  if (!compromisso) return fail("not_found", t("Compromisso não encontrado."), 404, { requestId });

  const tabela = admin.from("converzon_cor_do_compromisso" as never);
  const { error } = corpo.data.cor
    ? await tabela.upsert({
        appointment_id: id,
        organization_id: orgId,
        cor: corpo.data.cor,
        updated_at: new Date().toISOString(),
        updated_by: authz.user.id,
      } as never)
    : await tabela.delete().eq("organization_id", orgId).eq("appointment_id", id);
  if (error) {
    return fail("internal_error", t("Não foi possível mudar a cor."), 500, { requestId });
  }

  return ok({ data: { id, cor: corpo.data.cor } }, { requestId });
}
