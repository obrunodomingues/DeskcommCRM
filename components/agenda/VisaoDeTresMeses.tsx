"use client";

import * as React from "react";
import { addDays, addMonths, format, isSameMonth, startOfMonth, startOfWeek } from "date-fns";

import { useAgendamentos } from "@/hooks/agenda/useAgendamentos";
import { useLocaleDeData } from "@/hooks/i18n/useLocaleDeData";
import { useT } from "@/hooks/i18n/useT";
import { diaLocalISO } from "@/lib/agenda/fuso";
import { cn } from "@/lib/utils";

import { FAIXA_DA_COR } from "./GradeDaAgenda";
import type { Agendamento } from "./tipos";

/**
 * Os compromissos dos três meses a partir do mês da âncora. Uma busca por mês: a
 * rota recusa recorte maior que MAXIMO_DE_DIAS (62), e os três meses juntos
 * passam disso. A visão e a lista de agendamentos usam a mesma chave do
 * react-query, então ligar os dois não busca duas vezes.
 */
export function useAgendamentosDeTresMeses(ancora: Date, ativo: boolean): Agendamento[] {
  const inicio = startOfMonth(ancora);
  const recorteDoMes = (n: number) =>
    ativo
      ? {
          de: addMonths(inicio, n).toISOString(),
          ate: startOfMonth(addMonths(inicio, n + 1)).toISOString(),
        }
      : null;
  const primeiroMes = useAgendamentos(recorteDoMes(0)).data;
  const segundoMes = useAgendamentos(recorteDoMes(1)).data;
  const terceiroMes = useAgendamentos(recorteDoMes(2)).data;
  return React.useMemo(
    () => [...(primeiroMes ?? []), ...(segundoMes ?? []), ...(terceiroMes ?? [])],
    [primeiroMes, segundoMes, terceiroMes],
  );
}

/**
 * Fork Converzon — três meses de agenda de uma vez, "como no celular".
 *
 * Visão panorâmica para achar horário vago e remarcar: cada dia mostra só uma
 * marca por compromisso (na cor que o consultório deu ao card, quando deu).
 * Os dados do paciente ficam no `title` da marca e no dia: tocar no dia abre a
 * agenda daquele dia.
 */
export function VisaoDeTresMeses({
  ancora,
  agora,
  fuso,
  onAbrirDia,
  className,
}: {
  ancora: Date;
  agora: Date;
  fuso: string;
  onAbrirDia: (dia: Date) => void;
  className?: string;
}) {
  const t = useT();
  const localeDaData = useLocaleDeData();
  const inicio = startOfMonth(ancora);
  const meses = [inicio, addMonths(inicio, 1), addMonths(inicio, 2)];
  const todos = useAgendamentosDeTresMeses(ancora, true);

  const porDia = React.useMemo(() => {
    const mapa = new Map<string, Agendamento[]>();
    for (const a of todos) {
      if (a.situacao === "cancelled") continue;
      const chave = diaLocalISO(new Date(a.comeca), fuso);
      const lista = mapa.get(chave) ?? [];
      lista.push(a);
      mapa.set(chave, lista);
    }
    return mapa;
  }, [todos, fuso]);

  const hoje = diaLocalISO(agora, fuso);

  return (
    <div
      data-testid="visao-tres-meses"
      className={cn("grid gap-4 overflow-auto md:grid-cols-3", className)}
    >
      {meses.map((mes) => {
        const primeiro = startOfWeek(mes, { weekStartsOn: 0 });
        const dias = Array.from({ length: 42 }, (_, i) => addDays(primeiro, i));
        return (
          <section key={mes.toISOString()} className="rounded-lg border border-border bg-surface p-3">
            <h3 className="mb-2 text-sm font-semibold first-letter:uppercase">
              {format(mes, t("MMMM 'de' yyyy"), { locale: localeDaData })}
            </h3>
            <div className="grid grid-cols-7 gap-0.5 text-center">
              {dias.slice(0, 7).map((d) => (
                <span key={`c-${d.toISOString()}`} className="text-[10px] font-semibold uppercase text-text-muted">
                  {format(d, "EEEEE", { locale: localeDaData })}
                </span>
              ))}
              {dias.map((d) => {
                const chave = format(d, "yyyy-MM-dd");
                const doMes = isSameMonth(d, mes);
                const doDia = doMes ? (porDia.get(chave) ?? []) : [];
                return (
                  <button
                    key={d.toISOString()}
                    type="button"
                    data-testid={`dia-tres-meses-${chave}`}
                    disabled={!doMes}
                    onClick={() => onAbrirDia(d)}
                    title={doDia
                      .map((a) =>
                        [
                          format(new Date(a.comeca), "HH:mm"),
                          a.quemSeraAtendido,
                          a.tipo,
                        ]
                          .filter(Boolean)
                          .join(" · "),
                      )
                      .join("\n")}
                    className={cn(
                      "flex h-11 flex-col items-center justify-start rounded-md pt-1 text-[11px] tabular-nums",
                      doMes ? "hover:bg-surface-elevated" : "invisible",
                      doDia.length > 0 && "bg-accent/10 font-semibold",
                      chave === hoje && "ring-1 ring-accent",
                    )}
                  >
                    <span>{format(d, "d")}</span>
                    <span className="mt-0.5 flex gap-0.5">
                      {doDia.slice(0, 4).map((a) => (
                        <span
                          key={a.id}
                          aria-hidden
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: a.cor ? FAIXA_DA_COR[a.cor] : "var(--color-accent)" }}
                        />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
