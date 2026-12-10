-- Fork Converzon — o ack de uma mensagem só sobe.
--
-- O WAHA entrega os `message.ack` fora de ordem: o "servidor" (1) pode chegar
-- depois do "entregue" (2) ou do "lido" (3). O handler gravava o último que
-- chegou, e a mensagem entregue ou lida voltava a um tique na tela. Medido em
-- produção: 234 de 235 mensagens com ack 1 já tinham `delivered_at`.
--
-- O conserto no código está em `handleAck` (lib/waha/ingest.ts). Esta trava no
-- banco vale para qualquer escritor: quando uma atualização tenta baixar o ack,
-- a linha mantém o ack, o status e as datas que já tinha. O resto da
-- atualização segue normal.
--
-- No fim, o acerto das linhas que já regrediram, pelas datas gravadas.
--
-- Idempotente. Aplicar à mão, como os outros arquivos desta pasta.

create or replace function public.converzon_ack_so_sobe()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.ack is not null and new.ack is not null and new.ack >= 0 and new.ack < old.ack then
    new.ack := old.ack;
    new.status := old.status;
    new.delivered_at := coalesce(old.delivered_at, new.delivered_at);
    new.read_at := coalesce(old.read_at, new.read_at);
  end if;
  return new;
end;
$$;

revoke all on function public.converzon_ack_so_sobe() from public, anon, authenticated;

drop trigger if exists trg_converzon_ack_so_sobe on public.messages;
create trigger trg_converzon_ack_so_sobe
  before update of ack on public.messages
  for each row
  execute function public.converzon_ack_so_sobe();

-- Acerto das mensagens que já regrediram: a data gravada diz até onde o ack foi.
update public.messages
   set ack = 3, status = 'read'
 where direction = 'outbound' and read_at is not null and coalesce(ack, 0) between 0 and 2;

update public.messages
   set ack = 2, status = 'delivered'
 where direction = 'outbound' and read_at is null and delivered_at is not null and coalesce(ack, 0) between 0 and 1;
