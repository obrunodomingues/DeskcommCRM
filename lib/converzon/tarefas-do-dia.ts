/**
 * Fork Converzon — "Tarefas do dia a dia" na tela Projetos.
 *
 * Tarefa solta ("corrigir o site de um cliente") é a `crm_tasks` do produto, sem
 * negócio nem contato: nenhuma tabela nova. Aqui mora só a regra pura de
 * agrupar por dia, no fuso de Brasília, para a tela e o teste lerem o mesmo.
 *
 * O prazo é gravado ao MEIO-DIA de Brasília do dia escolhido: um `timestamptz`
 * à meia-noite viraria o dia anterior em qualquer leitura com fuso a oeste.
 */

const FUSO = "America/Sao_Paulo";

/** O dia de calendário (AAAA-MM-DD) de um instante, no fuso de Brasília. */
export function diaEmBrasilia(instante: Date | string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: FUSO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(typeof instante === "string" ? new Date(instante) : instante);
}

/** "2026-12-01" + 1 → "2026-12-02". Conta em UTC para não tropeçar em horário de verão. */
export function somarDias(dia: string, n: number): string {
  const [a = 0, m = 1, d = 1] = dia.split("-").map(Number);
  const data = new Date(Date.UTC(a, m - 1, d + n));
  return data.toISOString().slice(0, 10);
}

/** O `due_date` que a tarefa grava para um dia de calendário. */
export function prazoDoDia(dia: string): string {
  return `${dia}T12:00:00-03:00`;
}

export interface TarefaDoDia {
  id: string;
  title: string;
  due_date: string | null;
  created_at: string;
}

export interface TarefasAgrupadas<T extends TarefaDoDia> {
  /** As de hoje, com as atrasadas primeiro. */
  hoje: T[];
  amanha: T[];
  proximas: T[];
  semData: T[];
}

/** Atrasada = prazo num dia anterior a hoje. */
export function estaAtrasada(t: TarefaDoDia, hoje: string): boolean {
  return t.due_date !== null && diaEmBrasilia(t.due_date) < hoje;
}

/** Só tarefas abertas entram aqui: a tela pede `aberto=true` à rota. */
export function agruparTarefas<T extends TarefaDoDia>(
  tarefas: T[],
  hoje: string,
): TarefasAgrupadas<T> {
  const amanha = somarDias(hoje, 1);
  const grupos: TarefasAgrupadas<T> = { hoje: [], amanha: [], proximas: [], semData: [] };
  const porPrazo = (a: T, b: T) =>
    (a.due_date ?? "").localeCompare(b.due_date ?? "") || a.created_at.localeCompare(b.created_at);

  for (const t of [...tarefas].sort(porPrazo)) {
    if (t.due_date === null) grupos.semData.push(t);
    else {
      const dia = diaEmBrasilia(t.due_date);
      if (dia <= hoje) grupos.hoje.push(t);
      else if (dia === amanha) grupos.amanha.push(t);
      else grupos.proximas.push(t);
    }
  }
  return grupos;
}
