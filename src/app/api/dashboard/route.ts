import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuth } from '@/lib/auth';
import { format } from 'date-fns';
import { Prisma } from '@prisma/client';
import { buildColaboradorFilter } from '@/lib/situacaoHelper';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const session = await getAuth();
  if (!session) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  let dataInicioStr = searchParams.get('dataInicio');
  let dataFimStr = searchParams.get('dataFim');

  // Só aguarda competências antes se as datas não vieram na URL; caso contrário roda tudo em paralelo
  let mesesDisponiveisPre: string[] | null = null;
  if (!dataInicioStr || !dataFimStr) {
    const competenciasBanco = await prisma.atestado.groupBy({
      by: ['mes_competencia'],
      _count: { id: true },
      orderBy: { mes_competencia: 'desc' },
    });
    mesesDisponiveisPre = competenciasBanco.map(c => c.mes_competencia).filter(Boolean);

    const minMes = mesesDisponiveisPre[mesesDisponiveisPre.length - 1] || `${new Date().getFullYear()}-01`;
    const maxMes = mesesDisponiveisPre[0] || format(new Date(), 'yyyy-MM');
    const [y, m] = maxMes.split('-');

    if (!dataInicioStr) dataInicioStr = `${minMes}-01`;
    if (!dataFimStr) {
      const end = new Date(Date.UTC(parseInt(y), parseInt(m), 0));
      dataFimStr = end.toISOString().slice(0, 10);
    }
  }

  const secao = searchParams.get('secao') || '';
  const situacaoParam = searchParams.get('situacao');

  const [sy, sm, sd] = dataInicioStr.split('-');
  const dataInicioPeriodo = new Date(Date.UTC(parseInt(sy), parseInt(sm) - 1, parseInt(sd), 0, 0, 0, 0));

  const [ey, em, ed] = dataFimStr.split('-');
  const dataFimPeriodo = new Date(Date.UTC(parseInt(ey), parseInt(em) - 1, parseInt(ed), 23, 59, 59, 999));

  const whereColaborador = buildColaboradorFilter({
    situacaoParam,
    secao,
    dataInicioPeriodo,
  });

  const whereAtestado: Prisma.AtestadoWhereInput = {
    data_inicio: { gte: dataInicioPeriodo, lte: dataFimPeriodo },
    ...(Object.keys(whereColaborador).length > 0 ? { colaborador: whereColaborador } : {}),
  };

  // Calcular lista de meses abrangidos no período
  const startYear = parseInt(dataInicioStr.slice(0, 4));
  const startMonth = parseInt(dataInicioStr.slice(5, 7));
  const endYear = parseInt(dataFimStr.slice(0, 4));
  const endMonth = parseInt(dataFimStr.slice(5, 7));

  const mesesPeriodo: string[] = [];
  let currY = startYear;
  let currM = startMonth;
  while (currY < endYear || (currY === endYear && currM <= endMonth)) {
    mesesPeriodo.push(`${currY}-${String(currM).padStart(2, '0')}`);
    currM++;
    if (currM > 12) {
      currM = 1;
      currY++;
    }
  }

  // Onda 1: Executa todas as consultas independentes em paralelo (reduz ~9 round-trips para 1)
  const [
    competenciasBanco,
    kpiAggregate,
    colabsGroupRaw,
    rankingCidRaw,
    atestadosPeriodo,
    allSecoesDePara,
    situacoesBanco,
  ] = await Promise.all([
    mesesDisponiveisPre
      ? Promise.resolve(null)
      : prisma.atestado.groupBy({
          by: ['mes_competencia'],
          _count: { id: true },
          orderBy: { mes_competencia: 'desc' },
        }),
    prisma.atestado.aggregate({
      where: whereAtestado,
      _count: { id: true },
      _sum: { dias_afastado: true },
    }),
    prisma.atestado.groupBy({
      by: ['colaborador_id'],
      where: whereAtestado,
      _count: { id: true },
      _sum: { dias_afastado: true },
      orderBy: { _count: { id: 'desc' } },
    }),
    prisma.atestado.groupBy({
      by: ['cid'],
      where: whereAtestado,
      _count: { id: true },
      _sum: { dias_afastado: true },
      orderBy: { _count: { id: 'desc' } },
      take: 10,
    }),
    prisma.atestado.findMany({
      where: whereAtestado,
      select: {
        dias_afastado: true,
        data_inicio: true,
        colaborador: {
          select: {
            secao_padrao_id: true,
            secao_bruta_atual: true,
          },
        },
      },
    }),
    prisma.secaoDePara.findMany({
      select: { id: true, secao_padrao: true },
    }),
    prisma.colaborador.groupBy({
      by: ['situacao'],
      _count: { id: true },
    }),
  ]);

  const mesesDisponiveis =
    mesesDisponiveisPre ||
    (competenciasBanco || []).map(c => c.mes_competencia).filter(Boolean);

  const secaoPadraoById = new Map<number, string>();
  const distinctSecoesSet = new Set<string>();
  allSecoesDePara.forEach(s => {
    secaoPadraoById.set(s.id, s.secao_padrao);
    if (s.secao_padrao) distinctSecoesSet.add(s.secao_padrao);
  });
  const secoesList = Array.from(distinctSecoesSet).sort((a, b) => a.localeCompare(b));

  const totalAtestados = kpiAggregate._count.id;
  const totalDiasAfastado = kpiAggregate._sum.dias_afastado ?? 0;
  const mediaDiasPorAtestado = totalAtestados > 0 ? (totalDiasAfastado / totalAtestados).toFixed(1) : '0';
  const totalColabsAfastados = colabsGroupRaw.length;
  const totalHorasAfastadas = totalDiasAfastado * 8;

  const rankingColabTop10 = colabsGroupRaw.slice(0, 10);

  // Agregações 100% consistentes com whereAtestado (sem divergência de filtros e sem dupla contagem entre meses)
  const secaoStats = new Map<string, { total: number; dias: number }>();
  const incidenciaPorDiaMap = new Map<number, number>();
  const tendenciaMap = new Map<string, { atestados: number; dias: number }>();

  for (const a of atestadosPeriodo) {
    const secName =
      (a.colaborador.secao_padrao_id ? secaoPadraoById.get(a.colaborador.secao_padrao_id) : null) ||
      a.colaborador.secao_bruta_atual ||
      'Sem Seção';
    const curSec = secaoStats.get(secName) || { total: 0, dias: 0 };
    curSec.total += 1;
    curSec.dias += a.dias_afastado;
    secaoStats.set(secName, curSec);

    const dow = a.data_inicio.getUTCDay();
    incidenciaPorDiaMap.set(dow, (incidenciaPorDiaMap.get(dow) || 0) + 1);

    const mStr = a.data_inicio.toISOString().slice(0, 7);
    const curMes = tendenciaMap.get(mStr) || { atestados: 0, dias: 0 };
    curMes.atestados += 1;
    curMes.dias += a.dias_afastado;
    tendenciaMap.set(mStr, curMes);
  }

  const topSecoes = Array.from(secaoStats.entries())
    .map(([sec, st]) => ({ secao: sec, total: st.total, dias: st.dias }))
    .sort((a, b) => b.total - a.total || b.dias - a.dias)
    .slice(0, 8);

  const rankingCID = rankingCidRaw.map(r => ({
    cid: r.cid || 'Sem CID',
    total: r._count.id,
    dias: r._sum.dias_afastado ?? 0,
  }));

  // Onda 2: Detalhes dos Top 10 colaboradores e catálogo dos Top 10 CIDs em paralelo
  const colabIds = rankingColabTop10.map(r => r.colaborador_id);
  const cidsNoRanking = rankingCID.map(c => c.cid).filter(c => c !== 'Sem CID');

  const [colabsDetalhes, cidsRef] = await Promise.all([
    colabIds.length > 0
      ? prisma.colaborador.findMany({
          where: { id: { in: colabIds } },
          select: {
            id: true,
            nome: true,
            secao_padrao: { select: { secao_padrao: true } },
            secao_bruta_atual: true,
          },
        })
      : Promise.resolve([]),
    cidsNoRanking.length > 0
      ? prisma.cid10Referencia.findMany({
          where: { codigo: { in: cidsNoRanking } },
        })
      : Promise.resolve([]),
  ]);

  const colabsMap = new Map(colabsDetalhes.map(c => [c.id, c]));
  const rankingColaboradores = rankingColabTop10.map(r => {
    const c = colabsMap.get(r.colaborador_id);
    return {
      id: r.colaborador_id,
      nome: c?.nome || `Colaborador #${r.colaborador_id}`,
      secao: c?.secao_padrao?.secao_padrao || c?.secao_bruta_atual || 'Sem Seção',
      totalAtestados: r._count.id,
      diasAfastado: r._sum.dias_afastado ?? 0,
    };
  });

  const diasSemanaNomes = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const incidenciaPorDia = diasSemanaNomes.map((dia, i) => ({
    dia,
    total: incidenciaPorDiaMap.get(i) ?? 0,
  }));

  const MESES_PTBR = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  function formatMesPtBR(mStr: string): string {
    const [y, m] = mStr.split('-');
    const mIndex = parseInt(m, 10) - 1;
    const mesNome = MESES_PTBR[mIndex] || m;
    const anoShort = y ? y.slice(2) : '';
    return `${mesNome}/${anoShort}`;
  }

  const tendencia = mesesPeriodo.map(m => {
    const st = tendenciaMap.get(m);
    return {
      mes: m,
      label: formatMesPtBR(m),
      atestados: st?.atestados ?? 0,
      dias: st?.dias ?? 0,
    };
  });

  const situacoes = situacoesBanco.map(s => s.situacao).filter(Boolean).sort();

  const cidCatalog: Record<string, { codigo: string; descricao: string; grupo: string }> = {};
  cidsRef.forEach(c => {
    cidCatalog[c.codigo] = { codigo: c.codigo, descricao: c.descricao, grupo: c.grupo };
  });

  return NextResponse.json({
    dataInicioSelecionada: dataInicioStr,
    dataFimSelecionada: dataFimStr,
    rankingTruncado: false,
    rankingLimite: null,
    cards: {
      totalAtestados,
      totalDiasAfastado,
      mediaDiasPorAtestado,
      totalColabsAfastados,
      totalHorasAfastadas,
      secaoMaiorIncidencia: topSecoes[0]?.secao || '—',
      secaoMaiorQtd: topSecoes[0]?.total || 0,
      cidMaisRecorrente: rankingCID[0]?.cid || '—',
      cidMaisQtd: rankingCID[0]?.total || 0,
    },
    tendencia,
    topSecoes,
    incidenciaPorDia,
    rankingCID,
    rankingColaboradores,
    cidCatalog,
    filtros: {
      dataInicio: dataInicioStr,
      dataFim: dataFimStr,
      secoes: secoesList,
      mesesDisponiveis,
      situacoes,
    },
  });
}
