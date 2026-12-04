-- Fork Converzon — conversa nova sobe o card na coluna "Em contato".
--
-- Fora da primeira coluna (que sai por chegada), o funil segue a ordem manual
-- de `position_in_stage`. Na etapa de quem está em conversa
-- (`agent_stage_hint = 'contacted'`), o consultório quer ver no topo quem falou
-- por último: toda mensagem nova, de entrada ou de saída, leva o card para o
-- topo da coluna (MIN - 1000). O arrasto continua valendo até a próxima
-- mensagem daquele contato.
--
-- Roda depois de `trg_converzon_resposta_tira_do_novo` (ordem alfabética dos
-- gatilhos do mesmo evento), então o card que acabou de sair de "Novo" também
-- chega no topo.
--
-- NUNCA derruba a gravação da mensagem: qualquer erro aqui é engolido e o card
-- fica onde está.
--
-- Idempotente. Aplicar à mão, como os outros arquivos desta pasta.

create or replace function public.converzon_conversa_sobe_o_card()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.contact_id is null then
    return new;
  end if;
  begin
    update public.crm_leads l
       set position_in_stage = topo.minimo - 1000
      from public.crm_stages s,
           lateral (
             select min(o.position_in_stage) as minimo
               from public.crm_leads o
              where o.stage_id = s.id
           ) topo
     where l.organization_id = new.organization_id
       and l.contact_id = new.contact_id
       and l.status = 'open'
       and l.stage_id = s.id
       and s.agent_stage_hint = 'contacted'
       and l.position_in_stage > topo.minimo;
  exception when others then
    null;
  end;
  return new;
end;
$$;

revoke all on function public.converzon_conversa_sobe_o_card() from public, anon, authenticated;

drop trigger if exists trg_converzon_sobe_o_card on public.messages;
create trigger trg_converzon_sobe_o_card
  after insert on public.messages
  for each row
  execute function public.converzon_conversa_sobe_o_card();
