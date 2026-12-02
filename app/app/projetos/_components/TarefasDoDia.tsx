"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTasks } from "@/hooks/tasks/useTasks";
import { useT } from "@/hooks/i18n/useT";
import {
  agruparTarefas,
  diaEmBrasilia,
  estaAtrasada,
  prazoDoDia,
  somarDias,
} from "@/lib/converzon/tarefas-do-dia";
import type { Tarefa } from "@/lib/tarefas/tipos";
import { Check, Plus, Trash } from "@/lib/ui/icons";
import { cn } from "@/lib/utils";

const OPCOES_DE_QUANDO = ["hoje", "amanha", "data", "sem_data"] as const;
type Quando = (typeof OPCOES_DE_QUANDO)[number];

/** "2026-12-01" → "01/12". */
function diaMes(dia: string): string {
  const [, m, d] = dia.split("-");
  return `${d}/${m}`;
}

/**
 * Fork Converzon — as tarefas soltas do dia a dia, no topo da tela Projetos.
 * Um título e um dia, nada mais: é a `crm_tasks` do produto sem negócio nem
 * contato, pelas mesmas rotas da tela Tarefas (lib/converzon/tarefas-do-dia.ts).
 */
export function TarefasDoDia({ podeEditar }: { podeEditar: boolean }) {
  const t = useT();
  const {
    tarefas,
    carregando,
    falhou,
    criarTarefa,
    alternarConcluida,
    editarTarefa,
    apagarTarefa,
  } = useTasks({
    aberto: true,
  });
  const [titulo, setTitulo] = useState("");
  const [quando, setQuando] = useState<Quando>("hoje");
  const [data, setData] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // O dia muda enquanto a tela fica aberta; ler a cada render custa um Intl só.
  const hoje = diaEmBrasilia(new Date());
  const amanha = somarDias(hoje, 1);
  const grupos = agruparTarefas(tarefas, hoje);
  const rotuloDeQuando: Record<Quando, string> = {
    hoje: t("Hoje"),
    amanha: t("Amanhã"),
    data: t("Escolher data"),
    sem_data: t("Sem data"),
  };

  async function adicionar(e: React.FormEvent) {
    e.preventDefault();
    const texto = titulo.trim();
    if (!texto || salvando) return;
    const dia =
      quando === "hoje" ? hoje : quando === "amanha" ? amanha : quando === "data" ? data : null;
    if (quando === "data" && !data) {
      setErro(t("Escolha a data da tarefa."));
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      await criarTarefa({ title: texto, due_date: dia ? prazoDoDia(dia) : null });
      setTitulo("");
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : t("Não foi possível criar a tarefa."));
    } finally {
      setSalvando(false);
    }
  }

  const colunas: { chave: keyof typeof grupos; titulo: string }[] = [
    { chave: "hoje", titulo: t("Hoje") },
    { chave: "amanha", titulo: t("Amanhã") },
    { chave: "proximas", titulo: t("Próximos dias") },
    { chave: "semData", titulo: t("Sem data") },
  ];

  return (
    <section
      className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5"
      aria-label={t("Tarefas do dia a dia")}
    >
      <div>
        <h2 className="text-lg font-semibold">{t("Tarefas do dia a dia")}</h2>
        <p className="text-sm text-text-muted">
          {t("Anote o que precisa fazer e marque quando terminar.")}
        </p>
      </div>

      {podeEditar ? (
        <form onSubmit={adicionar} className="flex flex-wrap items-center gap-2">
          <Input
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            placeholder={t("Nova tarefa, por exemplo: revisar o site do cliente")}
            aria-label={t("Nova tarefa")}
            maxLength={255}
            className="min-w-56 flex-1"
          />
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Quando")}>
            {OPCOES_DE_QUANDO.map((valor) => (
              <button
                key={valor}
                type="button"
                aria-pressed={quando === valor}
                onClick={() => setQuando(valor)}
                className={cn(
                  "rounded-full border px-3 py-1 text-sm transition-colors",
                  quando === valor
                    ? "border-accent bg-accent text-accent-foreground"
                    : "border-border bg-card text-text-muted hover:text-text",
                )}
              >
                {rotuloDeQuando[valor]}
              </button>
            ))}
          </div>
          {quando === "data" ? (
            <Input
              type="date"
              value={data}
              min={hoje}
              onChange={(e) => setData(e.target.value)}
              aria-label={t("Data da tarefa")}
              className="w-40"
            />
          ) : null}
          <Button type="submit" disabled={!titulo.trim() || salvando}>
            <Plus aria-hidden />
            {t("Adicionar")}
          </Button>
        </form>
      ) : null}
      {erro ? <p className="text-sm text-error-fg">{erro}</p> : null}

      {carregando ? (
        <p className="text-sm text-text-muted">{t("Carregando...")}</p>
      ) : falhou ? (
        <p className="text-sm text-text-muted">{t("Não foi possível carregar as tarefas.")}</p>
      ) : (
        <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {colunas.map(({ chave, titulo: tituloDaColuna }) => {
            const lista = grupos[chave];
            return (
              <div key={chave} className="flex flex-col gap-2 rounded-xl bg-surface-elevated p-3">
                <h3 className="flex items-center justify-between px-1 text-sm font-semibold">
                  {tituloDaColuna}
                  <span className="text-xs text-text-muted tabular-nums">{lista.length}</span>
                </h3>
                {lista.length === 0 ? (
                  <p className="px-1 pb-1 text-xs text-text-subtle">{t("Nada por aqui.")}</p>
                ) : (
                  lista.map((tarefa) => (
                    <LinhaDaTarefa
                      key={tarefa.id}
                      tarefa={tarefa}
                      hoje={hoje}
                      podeEditar={podeEditar}
                      mostrarData={chave === "proximas"}
                      onConcluir={() => void alternarConcluida(tarefa).catch(() => undefined)}
                      onAmanha={
                        chave === "hoje"
                          ? () =>
                              void editarTarefa(tarefa.id, { due_date: prazoDoDia(amanha) }).catch(
                                () => undefined,
                              )
                          : null
                      }
                      onApagar={() => void apagarTarefa(tarefa.id).catch(() => undefined)}
                    />
                  ))
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function LinhaDaTarefa({
  tarefa,
  hoje,
  podeEditar,
  mostrarData,
  onConcluir,
  onAmanha,
  onApagar,
}: {
  tarefa: Tarefa;
  hoje: string;
  podeEditar: boolean;
  mostrarData: boolean;
  onConcluir: () => void;
  onAmanha: (() => void) | null;
  onApagar: () => void;
}) {
  const t = useT();
  const atrasada = estaAtrasada(tarefa, hoje);
  const dia = tarefa.due_date ? diaEmBrasilia(tarefa.due_date) : null;

  return (
    <div className="group flex items-start gap-2 rounded-lg border border-border bg-card px-3 py-2">
      <button
        type="button"
        onClick={onConcluir}
        disabled={!podeEditar}
        aria-label={t("Concluir a tarefa")}
        className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border border-border text-transparent transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
      >
        <Check aria-hidden className="size-3.5" />
      </button>
      <span className="min-w-0 flex-1">
        <span className="block text-sm break-words">{tarefa.title}</span>
        {atrasada && dia ? (
          <span className="mt-1 inline-block rounded-full bg-error-bg px-2 py-0.5 text-xs text-error-fg">
            {t("Atrasada")} {diaMes(dia)}
          </span>
        ) : mostrarData && dia ? (
          <span className="mt-1 inline-block text-xs text-text-muted tabular-nums">
            {diaMes(dia)}
          </span>
        ) : null}
      </span>
      {podeEditar ? (
        <span className="flex shrink-0 gap-1 opacity-60 transition-opacity group-hover:opacity-100">
          {onAmanha ? (
            <button
              type="button"
              onClick={onAmanha}
              className="rounded-full px-2 py-0.5 text-xs text-text-muted hover:bg-surface-elevated hover:text-text"
            >
              {t("Amanhã")}
            </button>
          ) : null}
          <button
            type="button"
            onClick={onApagar}
            aria-label={t("Apagar a tarefa")}
            className="rounded-full p-1 text-text-muted hover:bg-surface-elevated hover:text-error-fg"
          >
            <Trash aria-hidden className="size-3.5" />
          </button>
        </span>
      ) : null}
    </div>
  );
}
