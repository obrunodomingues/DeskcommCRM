import { describe, expect, it } from "vitest";

import {
  fichaDoCompromisso,
  origemDaMarcacao,
  resumoDoPagamento,
  rotuloDaOrigem,
  telefoneLegivel,
} from "@/lib/converzon/ficha-do-compromisso";
import { horasParaDesmarcar } from "@/lib/converzon/desmarcar-sem-resposta";
import { eventoDaPropriaAgenda } from "@/lib/agenda/protecao-followup";

/**
 * Fork Converzon — a ficha do card da agenda do consultório e as duas travas
 * que andam com ela (desmarcação desligada por padrão; mensagem da própria
 * agenda não espera pela proteção da agenda).
 */
describe("ficha do compromisso", () => {
  it("lê nascimento e pagamento da anotação do site", () => {
    const f = fichaDoCompromisso({
      notes:
        "Marcado pelo site. Procedimento: Lifting Facial Modalidade: Presencial em Brasília Pagamento: Consulta particular (R$ 400,00) Nascimento: 08/03/1970",
      created_by_kind: "system",
      contatoTelefone: "+5561999990000",
    });
    expect(f.nascimento).toBe("08/03/1970");
    expect(f.pagamento).toBe("Particular");
    expect(f.origem).toBe("site");
    expect(f.telefone).toBe("+5561999990000");
  });

  it("a data da ficha do contato vence a da anotação", () => {
    const f = fichaDoCompromisso({ notes: "Nascimento: 01/01/1980", contatoNascimento: "1971-12-10" });
    expect(f.nascimento).toBe("10/12/1971");
  });

  it("convênio com nome, em linhas separadas (formato da Fernanda e do painel)", () => {
    const f = fichaDoCompromisso({ notes: "Nascimento: 10/12/1971\nPagamento: Convênio Cassi", created_by_kind: "ai" });
    expect(f.pagamento).toBe("Convênio Cassi");
    expect(f.nascimento).toBe("10/12/1971");
    expect(f.origem).toBe("ia");
  });

  it("sem dado, sem invenção", () => {
    const f = fichaDoCompromisso({ notes: null });
    expect(f).toMatchObject({ nascimento: null, pagamento: null, telefone: null, origem: null });
  });

  it("resumo do pagamento e rótulo da origem", () => {
    expect(resumoDoPagamento("Convênio")).toBe("Convênio");
    expect(resumoDoPagamento("Plano: Bradesco")).toBe("Convênio Bradesco");
    expect(origemDaMarcacao({ created_by_kind: "user" })).toBe("crm");
    expect(origemDaMarcacao({ created_by_kind: "sync" })).toBeNull();
    expect(rotuloDaOrigem("crm")).toBe("Agendamento CRM");
    expect(rotuloDaOrigem(null)).toBeNull();
  });

  it("telefone legível", () => {
    expect(telefoneLegivel("+5511912345678")).toBe("(11) 91234-5678");
    expect(telefoneLegivel(null)).toBeNull();
  });
});

describe("travas do consultório", () => {
  it("desmarcação sem resposta fica desligada sem a variável", () => {
    expect(horasParaDesmarcar(undefined)).toBeNull();
    expect(horasParaDesmarcar("")).toBeNull();
    expect(horasParaDesmarcar("abc")).toBeNull();
    expect(horasParaDesmarcar("24")).toBe(24);
  });

  it("só evento da agenda passa por cima da proteção da agenda", () => {
    expect(eventoDaPropriaAgenda("appointment.created")).toBe(true);
    expect(eventoDaPropriaAgenda("lead.stage_changed")).toBe(false);
    expect(eventoDaPropriaAgenda(undefined)).toBe(false);
  });
});
