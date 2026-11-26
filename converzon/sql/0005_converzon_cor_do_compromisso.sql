-- Fork Converzon — a cor do card na agenda (marcação livre do consultório,
-- ex.: "tem pendência").
--
-- Tabela própria, e não coluna nova em `calendar_appointments`: a listagem da
-- agenda lê esta tabela à parte e tolera a ausência dela. Instalação sem este
-- arquivo aplicado só fica sem cor — a agenda continua de pé.
--
-- Só o servidor lê e grava (rotas do fork com o cliente de serviço): RLS ligado
-- e nenhuma policy. Apagar o compromisso apaga a cor (FK em cascata).
--
-- Idempotente. Aplicar à mão, como os outros arquivos desta pasta.

create table if not exists public.converzon_cor_do_compromisso (
  appointment_id uuid primary key references public.calendar_appointments(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  cor text not null check (cor in ('vermelho', 'laranja', 'amarelo', 'verde', 'azul', 'roxo')),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create index if not exists converzon_cor_do_compromisso_org
  on public.converzon_cor_do_compromisso (organization_id);

alter table public.converzon_cor_do_compromisso enable row level security;
revoke all on public.converzon_cor_do_compromisso from anon, authenticated;
