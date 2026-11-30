import { Prisma } from '@prisma/client';

/**
 * Variantes de situação do RM Labore que representam vínculo ativo (não desligado).
 */
export const ACTIVE_SITUACAO_VARIANTS = [
  'ATIVO',
  'A',
  'FÉRIAS',
  'V',
  'AF.PREVIDÊNCIA',
  'P',
  'AFASTADO',
  'AFASTADO INSS',
  'AF.AC.TRABALHO',
  'AVISO PRÉVIO',
  'LICENÇA MATER.',
  'ADMISSÃO PROX.MÊS',
  'CONTRATO DE TRABALHO SUSPENSO',
  'APOS. POR INCAPACIDADE PERMANENTE',
  'PRISÃO / CÁRCERE',
  'E',
];

/**
 * Helper padronizado para interpretar o filtro de situação em todas as APIs.
 */
export function parseSituacaoParam(situacaoParam: string | null): {
  filterActive: boolean;
  situacoes: string[];
  hasAtivo: boolean;
  hasDemitido: boolean;
} {
  if (situacaoParam === null || situacaoParam === undefined) {
    return { filterActive: false, situacoes: [], hasAtivo: false, hasDemitido: false };
  }

  const raw = situacaoParam.trim().toUpperCase();
  if (
    raw === '' ||
    raw === 'TODOS' ||
    raw === 'TODAS' ||
    raw === 'ALL' ||
    raw === 'TODOS_TODAS' ||
    raw.includes('TODOS') ||
    raw.includes('TODAS')
  ) {
    return { filterActive: false, situacoes: [], hasAtivo: false, hasDemitido: false };
  }

  let situacoes = raw.split(',').map(s => s.trim()).filter(Boolean);
  if (situacoes.some(s => ['TODOS', 'TODAS', 'ALL'].includes(s))) {
    return { filterActive: false, situacoes: [], hasAtivo: false, hasDemitido: false };
  }

  const hasAtivo = situacoes.includes('ATIVO');
  const hasDemitido = situacoes.includes('DEMITIDO');

  if (hasAtivo) {
    situacoes = Array.from(new Set([...situacoes, ...ACTIVE_SITUACAO_VARIANTS]));
  }

  return { filterActive: true, situacoes, hasAtivo, hasDemitido };
}

/**
 * Constrói o filtro Prisma unificado de Colaborador (situação + data_demissao + seção)
 * para garantir 100% de paridade numérica entre Dashboard, Análise Gerencial e listagens.
 */
export function buildColaboradorFilter(options: {
  situacaoParam: string | null;
  secao?: string | null;
  secoesMulti?: string[];
  dataInicioPeriodo?: Date;
}): Prisma.ColaboradorWhereInput {
  const { situacaoParam, secao, secoesMulti, dataInicioPeriodo } = options;
  const { filterActive, situacoes, hasAtivo, hasDemitido } = parseSituacaoParam(situacaoParam);

  const andConditions: Prisma.ColaboradorWhereInput[] = [];

  if (filterActive && situacoes.length > 0) {
    andConditions.push({
      situacao: situacoes.length === 1 ? situacoes[0] : { in: situacoes },
    });

    // Se selecionou ATIVO (sem incluir DEMITIDO explicitamente) e há período inicial,
    // garante que desligados antes do início do período não entrem.
    if (hasAtivo && !hasDemitido && dataInicioPeriodo) {
      andConditions.push({
        OR: [
          { data_demissao: null },
          { data_demissao: { gte: dataInicioPeriodo } },
        ],
      });
    }
  }

  const cleanSecao = (secao || '').trim();
  if (cleanSecao) {
    andConditions.push({
      OR: [
        { secao_padrao: { secao_padrao: { contains: cleanSecao, mode: 'insensitive' } } },
        { secao_bruta_atual: { contains: cleanSecao, mode: 'insensitive' } },
      ],
    });
  }

  if (secoesMulti && secoesMulti.length > 0) {
    andConditions.push({
      OR: [
        { secao_padrao: { secao_padrao: { in: secoesMulti } } },
        { secao_bruta_atual: { in: secoesMulti } },
      ],
    });
  }

  if (andConditions.length === 0) return {};
  if (andConditions.length === 1) return andConditions[0];
  return { AND: andConditions };
}
