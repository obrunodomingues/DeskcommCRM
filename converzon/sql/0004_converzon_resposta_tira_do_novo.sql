-- Fork Converzon — a primeira resposta da clínica tira o card de "Novo".
--
-- Sem isto, só o AGENTE movia o card de "Novo" para "Em contato" (pelo passo
-- `contacted`). Quando quem responde é uma pessoa (pelo CRM ou pelo celular), o
-- card ficava em "Novo" para sempre, parecendo pendência que não existe.
--
-- A regra: mensagem de SAÍDA na conversa de um contato cujo negócio aberto está
-- na etapa com `agent_stage_hint = 'new'` leva o negócio para a etapa
-- `contacted` do mesmo funil. Sem essas duas etapas, não faz nada.
--
-- NUNCA derruba o envio: qualquer erro aqui (campo obrigatório da etapa,
-- trava de outro gatilho) é engolido e o card fica onde está.
--
-- Idempotente. Aplicar à mão, como os outros arquivos desta pasta.

create or replace function public.converzon_resposta_tira_do_novo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.direction <> 'outbound' or new.contact_id is null then
    return new;
  end if;
  begin
    update public.crm_leads l
       set stage_id = c.id
      from public.crm_stages n, public.crm_stages c
     where l.organization_id = new.organization_id
       and l.contact_id = new.contact_id
       and l.status = 'open'
       and l.stage_id = n.id
       and n.agent_stage_hint = 'new'
       and c.pipeline_id = n.pipeline_id
       and c.agent_stage_hint = 'contacted'
       and not c.is_archived;
  exception when others then
    null;
  end;
  return new;
end;
$$;

revoke all on function public.converzon_resposta_tira_do_novo() from public, anon, authenticated;

drop trigger if exists trg_converzon_resposta_tira_do_novo on public.messages;
create trigger trg_converzon_resposta_tira_do_novo
  after insert on public.messages
  for each row
  when (new.direction = 'outbound')
  execute function public.converzon_resposta_tira_do_novo();
