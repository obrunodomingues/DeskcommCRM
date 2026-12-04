/**
 * Fork Converzon — a FICHA do compromisso no card da agenda do consultório.
 *
 * O consultório quer ler no próprio card, sem abrir nada: horário, tipo,
 * particular ou convênio, nome, data de nascimento e celular. E quer saber de
 * onde a marcação veio (CRM, IA ou site).
 *
 * Os dados não moram num lugar só, e esta função é a régua única que junta:
 *
 * - nascimento: `contacts.birthdate` quando a ficha do contato tem; senão a
 *   linha "Nascimento: dd/mm/aaaa" da anotação do compromisso — o formato que
 *   o site grava e que a Fernanda e o painel de marcação passaram a gravar;
 * - pagamento: a linha "Pagamento: …" da anotação ("Plano: …" também vale),
 *   resumida para "Particular" ou "Convênio <nome>";
 * - origem: quem criou a linha (`created_by_kind`, `created_by_agent_id`).
 *
 * Função pura: a rota, a página e o teste passam a linha que já leram.
 */

export type OrigemDaMarcacao = "crm" | "ia" | "site";

export interface FichaDoCompromisso {
  telefone: string | null;
  /** `dd/mm/aaaa`. */
  nascimento: string | null;
  /** "Particular", "Convênio" ou "Convênio <nome>". */
  pagamento: string | null;
  origem: OrigemDaMarcacao | null;
  conversaId: string | null;
  /** A anotação interna inteira, para abrir ao passar o mouse no card. */
  anotacao?: string | null;
}

export interface LinhaParaFicha {
  notes?: string | null;
  created_by_kind?: string | null;
  created_by_agent_id?: string | null;
  conversation_id?: string | null;
  contatoTelefone?: string | null;
  contatoNascimento?: string | null;
}

const CHAVES = "Nascimento|Pagamento|Plano|Conv[eê]nio|Procedimento|Modalidade|Mensagem|Telefone|Observa[cç][aã]o";

function campoDaAnotacao(notas: string, chave: string): string | null {
  const re = new RegExp(`(?:^|\\s)(?:${chave})\\s*:\\s*(.+?)(?=\\s+(?:${CHAVES})\\s*:|\\n|$)`, "i");
  const achado = notas.match(re);
  const valor = achado?.[1]?.trim().replace(/[.;,]+$/, "");
  return valor ? valor : null;
}

function nascimentoDaFicha(iso: string | null | undefined): string | null {
  const m = typeof iso === "string" ? iso.match(/^(\d{4})-(\d{2})-(\d{2})/) : null;
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
}

/** "Consulta particular (R$ 400,00)" → "Particular"; "Convênio Cassi" fica. */
export function resumoDoPagamento(bruto: string | null): string | null {
  if (!bruto) return null;
  const texto = bruto.trim();
  if (/particular/i.test(texto)) return "Particular";
  const convenio = texto.match(/^(?:conv[eê]nio|plano(?:\s+de\s+sa[uú]de)?)\s*[:\-]?\s*(.*)$/i);
  if (convenio) {
    const nome = convenio[1]?.trim();
    return nome ? `Convênio ${nome}` : "Convênio";
  }
  return texto;
}

export function origemDaMarcacao(linha: Pick<LinhaParaFicha, "created_by_kind" | "created_by_agent_id">): OrigemDaMarcacao | null {
  // Vocabulário do banco (0177): user | ai | system | contact | sync. O site
  // marca pelo MCP com token de serviço, e a linha nasce `system`.
  if (linha.created_by_agent_id || linha.created_by_kind === "ai") return "ia";
  if (linha.created_by_kind === "user") return "crm";
  if (linha.created_by_kind === "system" || linha.created_by_kind === "contact") return "site";
  return null;
}

export function fichaDoCompromisso(linha: LinhaParaFicha): FichaDoCompromisso {
  const notas = linha.notes ?? "";
  const nascimentoDaNota = campoDaAnotacao(notas, "Nascimento")?.match(/\d{2}\/\d{2}\/\d{4}/)?.[0] ?? null;
  const pagamento =
    campoDaAnotacao(notas, "Pagamento") ??
    campoDaAnotacao(notas, "Plano") ??
    campoDaAnotacao(notas, "Conv[eê]nio");
  return {
    telefone: linha.contatoTelefone?.trim() || null,
    nascimento: nascimentoDaFicha(linha.contatoNascimento) ?? nascimentoDaNota,
    pagamento: resumoDoPagamento(pagamento),
    origem: origemDaMarcacao(linha),
    conversaId: linha.conversation_id ?? null,
    anotacao: notas.trim() || null,
  };
}

/** "Agendamento CRM", "Agendamento IA", "Agendamento site". */
export function rotuloDaOrigem(origem: OrigemDaMarcacao | null | undefined): string | null {
  if (origem === "crm") return "Agendamento CRM";
  if (origem === "ia") return "Agendamento IA";
  if (origem === "site") return "Agendamento site";
  return null;
}

/** Telefone para ler no card: "+5511912345678" → "(11) 91234-5678". */
export function telefoneLegivel(telefone: string | null | undefined): string | null {
  const d = (telefone ?? "").replace(/\D/g, "");
  const local = d.startsWith("55") && d.length >= 12 ? d.slice(2) : d;
  if (local.length === 11) return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  if (local.length === 10) return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  return telefone?.trim() || null;
}

/** As cores que o consultório pode dar a um card (marcação livre, ex.: pendência). */
export const CORES_DO_CARD = ["vermelho", "laranja", "amarelo", "verde", "azul", "roxo"] as const;
export type CorDoCard = (typeof CORES_DO_CARD)[number];

export function corValida(v: unknown): v is CorDoCard {
  return typeof v === "string" && (CORES_DO_CARD as readonly string[]).includes(v);
}
