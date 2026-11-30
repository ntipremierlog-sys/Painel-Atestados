import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuth } from '@/lib/auth';
import { Prisma } from '@prisma/client';
import { buildColaboradorFilter } from '@/lib/situacaoHelper';
import { formatDisplayDate } from '@/lib/dateUtils';
import { getGrupoOmsFromCidCode } from '@/lib/cidUtils';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const session = await getAuth();
  if (!session) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  try {
    const { searchParams } = new URL(request.url);
    const dataInicioParam = searchParams.get('dataInicio') || '';
    const dataFimParam = searchParams.get('dataFim') || '';
    const secaoSearch = searchParams.get('secao') || '';
    const situacaoParam = searchParams.get('situacao');
    const diasMinimos = parseFloat(searchParams.get('diasMinimos') || '1');
    const secoesParam = searchParams.get('secoes') || '';
    const secoesFiltro = secoesParam ? secoesParam.split(',').filter(Boolean) : [];

    // Se datas não vieram na URL, consulta competências antes; caso contrário roda tudo em paralelo
    let competenciasPre: string[] | null = null;
    if (!dataInicioParam || !dataFimParam) {
      const competenciasGroup = await prisma.atestado.groupBy({
        by: ['mes_competencia'],
        orderBy: { mes_competencia: 'desc' },
      });
      competenciasPre = competenciasGroup.map(c => c.mes_competencia);
    }

    const ultimaCompetencia = competenciasPre?.[0] || new Date().toISOString().slice(0, 7);
    const primeiraCompetencia =
      competenciasPre?.[competenciasPre.length - 1] || `${new Date().getFullYear()}-01`;

    const resolvedDataInicio = dataInicioParam || `${primeiraCompetencia}-01`;
    const resolvedDataFim =
      dataFimParam ||
      (() => {
        const [y, m] = ultimaCompetencia.split('-');
        const lastDay = new Date(Date.UTC(parseInt(y), parseInt(m), 0));
        return lastDay.toISOString().slice(0, 10);
      })();

    const mesInicio = resolvedDataInicio.slice(0, 7);
    const mesFim = resolvedDataFim.slice(0, 7);

    const [sy, sm, sd] = resolvedDataInicio.split('-');
    const dataInicioPeriodo = new Date(Date.UTC(parseInt(sy), parseInt(sm) - 1, parseInt(sd), 0, 0, 0, 0));

    const [ey, em, ed] = resolvedDataFim.split('-');
    const dataFimPeriodo = new Date(Date.UTC(parseInt(ey), parseInt(em) - 1, parseInt(ed), 23, 59, 59, 999));

    // Filtro unificado idêntico ao Dashboard (aplicado diretamente no banco de dados)
    const whereColaborador = buildColaboradorFilter({
      situacaoParam,
      secao: secaoSearch,
      secoesMulti: secoesFiltro,
      dataInicioPeriodo,
    });

    const whereAtestado: Prisma.AtestadoWhereInput = {
      data_inicio: { gte: dataInicioPeriodo, lte: dataFimPeriodo },
      ...(Object.keys(whereColaborador).length > 0 ? { colaborador: whereColaborador } : {}),
    };

    // Onda 1 em paralelo
    const [competenciasGroup, secoesDisponiveisRaw, atestados] = await Promise.all([
      competenciasPre
        ? Promise.resolve(null)
        : prisma.atestado.groupBy({
            by: ['mes_competencia'],
            orderBy: { mes_competencia: 'desc' },
          }),
      prisma.secaoDePara.findMany({
        select: { secao_padrao: true },
        distinct: ['secao_padrao'],
        orderBy: { secao_padrao: 'asc' },
      }),
      prisma.atestado.findMany({
        where: whereAtestado,
        include: {
          colaborador: {
            include: {
              secao_padrao: true,
            },
          },
        },
        orderBy: [{ data_inicio: 'asc' }],
      }),
    ]);

    const competenciasDisponiveis =
      competenciasPre || (competenciasGroup || []).map(c => c.mes_competencia);
    const secoesDisponiveis = secoesDisponiveisRaw.map(d => d.secao_padrao).filter(Boolean);

    // Coletar apenas os códigos CID efetivamente presentes nos atestados filtrados (+ base 3 chars)
    const neededCidCodesSet = new Set<string>();
    for (const a of atestados) {
      const rawCid = (a.cid || '').trim().toUpperCase();
      if (rawCid && !['-', '0', 'NAO INFORMADO', 'N/A'].includes(rawCid)) {
        neededCidCodesSet.add(rawCid);
        const base = rawCid.split('.')[0];
        if (base) neededCidCodesSet.add(base);
      }
    }

    const neededCidCodes = Array.from(neededCidCodesSet);
    const cidReferencias =
      neededCidCodes.length > 0
        ? await prisma.cid10Referencia.findMany({
            where: { codigo: { in: neededCidCodes } },
          })
        : [];

    const cidMap = new Map<string, { descricao: string; grupo: string }>();
    cidReferencias.forEach(r =>
      cidMap.set(r.codigo.toUpperCase(), { descricao: r.descricao, grupo: r.grupo })
    );

    // Agrupar Atestados por (Colaborador + Mês de Competência)
    type GroupKey = string;
    const colabMesGroups = new Map<
      GroupKey,
      {
        colaborador: NonNullable<(typeof atestados)[number]['colaborador']>;
        mes_competencia: string;
        atestados: typeof atestados;
        total_dias: number;
        qtd_atestados: number;
        cids: Set<string>;
      }
    >();

    for (const a of atestados) {
      const colab = a.colaborador;
      if (!colab) continue;

      const key: GroupKey = `${colab.id}_${a.mes_competencia}`;
      if (!colabMesGroups.has(key)) {
        colabMesGroups.set(key, {
          colaborador: colab,
          mes_competencia: a.mes_competencia,
          atestados: [],
          total_dias: 0,
          qtd_atestados: 0,
          cids: new Set<string>(),
        });
      }

      const group = colabMesGroups.get(key)!;
      group.atestados.push(a);
      group.total_dias += a.dias_afastado;
      group.qtd_atestados += 1;

      const rawCid = (a.cid || '').trim().toUpperCase();
      if (rawCid && rawCid !== '-' && rawCid !== '0' && rawCid !== 'NAO INFORMADO' && rawCid !== 'N/A') {
        group.cids.add(rawCid);
      }
    }

    const gruposValidos = Array.from(colabMesGroups.values()).filter(g => g.total_dias >= diasMinimos);

    interface ResumoItem {
      colaborador_id: number;
      secao: string;
      nome: string;
      cpf: string;
      situacao: string;
      data_admissao: string;
      mes_competencia: string;
      qtd_atestados: number;
      total_dias: number;
      cids_concatenados: string;
    }

    interface DetalhamentoItem {
      id: number;
      colaboradorId: number;
      secao: string;
      nome: string;
      cpf: string;
      situacao: string;
      data_admissao: string;
      mes_competencia: string;
      data_inicio: string;
      data_fim: string;
      dias_afastado: number;
      cid: string;
      tipo_atestado: string;
    }

    const resumoPorSecao = new Map<string, ResumoItem[]>();
    const detalhamentoAtestados: DetalhamentoItem[] = [];
    const cidCounts = new Map<string, number>();

    let totalGeralAtestados = 0;
    let totalGeralDias = 0;
    let totalOcorrenciasCid = 0;

    for (const g of gruposValidos) {
      const colab = g.colaborador;
      const secaoNome = colab.secao_padrao?.secao_padrao || colab.secao_bruta_atual || 'Sem Seção';
      const arrayCids = Array.from(g.cids);
      const cidsConcatenados = arrayCids.length > 0 ? arrayCids.join(', ') : 'Não informado';

      const itemResumo: ResumoItem = {
        colaborador_id: colab.id,
        secao: secaoNome,
        nome: colab.nome,
        cpf: colab.cpf,
        situacao: colab.situacao || 'ATIVO',
        data_admissao: colab.data_admissao ? formatDisplayDate(colab.data_admissao) : '—',
        mes_competencia: g.mes_competencia,
        qtd_atestados: g.qtd_atestados,
        total_dias: g.total_dias,
        cids_concatenados: cidsConcatenados,
      };

      if (!resumoPorSecao.has(secaoNome)) {
        resumoPorSecao.set(secaoNome, []);
      }
      resumoPorSecao.get(secaoNome)!.push(itemResumo);

      totalGeralAtestados += g.qtd_atestados;
      totalGeralDias += g.total_dias;

      for (const atest of g.atestados) {
        const rawCid = (atest.cid || '').trim().toUpperCase();
        const cidValido =
          rawCid && rawCid !== '-' && rawCid !== '0' && rawCid !== 'NAO INFORMADO' && rawCid !== 'N/A'
            ? rawCid
            : null;

        detalhamentoAtestados.push({
          id: atest.id,
          colaboradorId: colab.id,
          secao: secaoNome,
          nome: colab.nome,
          cpf: colab.cpf,
          situacao: colab.situacao || 'ATIVO',
          data_admissao: colab.data_admissao ? formatDisplayDate(colab.data_admissao) : '—',
          mes_competencia: atest.mes_competencia,
          data_inicio: formatDisplayDate(atest.data_inicio),
          data_fim: formatDisplayDate(atest.data_fim),
          dias_afastado: atest.dias_afastado,
          cid: cidValido || 'Não informado',
          tipo_atestado: atest.tipo_atestado || 'Médico',
        });

        if (cidValido) {
          cidCounts.set(cidValido, (cidCounts.get(cidValido) || 0) + 1);
          totalOcorrenciasCid += 1;
        }
      }
    }

    const resumoFormatado: {
      secao: string;
      colaboradores: ResumoItem[];
      totalDiasSecao: number;
      totalAtestadosSecao: number;
    }[] = [];
    const secoesOrdenadas = Array.from(resumoPorSecao.keys()).sort();

    for (const sec of secoesOrdenadas) {
      const items = resumoPorSecao.get(sec)!;
      items.sort((a, b) => a.nome.localeCompare(b.nome));

      const totalDiasSecao = items.reduce((acc, curr) => acc + curr.total_dias, 0);
      const totalAtestadosSecao = items.reduce((acc, curr) => acc + curr.qtd_atestados, 0);

      resumoFormatado.push({
        secao: sec,
        colaboradores: items,
        totalDiasSecao,
        totalAtestadosSecao,
      });
    }

    detalhamentoAtestados.sort(
      (a, b) => a.secao.localeCompare(b.secao) || a.nome.localeCompare(b.nome)
    );

    const cidStatsMap = new Map<
      string,
      {
        codigo: string;
        descricao: string;
        grupo: string;
        ocorrencias: number;
        totalDias: number;
        secoesMap: Map<
          string,
          { secao: string; ocorrencias: number; totalDias: number; colaboradoresMap: Map<string, unknown> }
        >;
        colabsMap: Map<
          string | number,
          { id: number; nome: string; secao: string; ocorrencias: number; totalDias: number }
        >;
      }
    >();

    let totalDiasCid = 0;

    for (const item of detalhamentoAtestados) {
      const cidCode = item.cid;
      if (!cidCode || cidCode === 'Não informado') continue;

      const baseCode = cidCode.split('.')[0];
      const ref = cidMap.get(cidCode) || cidMap.get(baseCode) || {
        descricao: `CID-10 Código ${cidCode}`,
        grupo: getGrupoOmsFromCidCode(cidCode),
      };

      if (!cidStatsMap.has(cidCode)) {
        cidStatsMap.set(cidCode, {
          codigo: cidCode,
          descricao: ref.descricao,
          grupo: ref.grupo,
          ocorrencias: 0,
          totalDias: 0,
          secoesMap: new Map(),
          colabsMap: new Map(),
        });
      }

      const entry = cidStatsMap.get(cidCode)!;
      entry.ocorrencias += 1;
      entry.totalDias += item.dias_afastado;
      totalDiasCid += item.dias_afastado;

      if (!entry.secoesMap.has(item.secao)) {
        entry.secoesMap.set(item.secao, {
          secao: item.secao,
          ocorrencias: 0,
          totalDias: 0,
          colaboradoresMap: new Map(),
        });
      }
      const sEntry = entry.secoesMap.get(item.secao)!;
      sEntry.ocorrencias += 1;
      sEntry.totalDias += item.dias_afastado;

      const subColabKey = `${item.nome}_${item.data_inicio}_${item.data_fim}`;
      if (!sEntry.colaboradoresMap.has(subColabKey)) {
        sEntry.colaboradoresMap.set(subColabKey, {
          id: item.colaboradorId,
          nome: item.nome,
          cpf: item.cpf,
          situacao: item.situacao,
          dias_afastado: item.dias_afastado,
          data_inicio: item.data_inicio,
          data_fim: item.data_fim,
          mes_competencia: item.mes_competencia,
        });
      }

      const colabKey = item.cpf || item.nome;
      if (!entry.colabsMap.has(colabKey)) {
        entry.colabsMap.set(colabKey, {
          id: item.colaboradorId,
          nome: item.nome,
          secao: item.secao,
          ocorrencias: 0,
          totalDias: 0,
        });
      }
      const cEntry = entry.colabsMap.get(colabKey)!;
      cEntry.ocorrencias += 1;
      cEntry.totalDias += item.dias_afastado;
    }

    const cidsDetalhados: {
      codigo: string;
      descricao: string;
      grupo: string;
      ocorrencias: number;
      totalDias: number;
      percentual: number;
      percentualDias: number;
      secoes: unknown[];
      colaboradores: unknown[];
    }[] = [];
    const gruposMap = new Map<
      string,
      { grupo: string; ocorrenciasGrupo: number; totalDiasGrupo: number; cids: typeof cidsDetalhados }
    >();

    for (const [cidCode, entry] of cidStatsMap.entries()) {
      const percentualAtestados =
        totalOcorrenciasCid > 0
          ? parseFloat(((entry.ocorrencias / totalOcorrenciasCid) * 100).toFixed(1))
          : 0;
      const percentualDias =
        totalDiasCid > 0 ? parseFloat(((entry.totalDias / totalDiasCid) * 100).toFixed(1)) : 0;

      const topSecoes = Array.from(entry.secoesMap.values())
        .sort((a, b) => b.totalDias - a.totalDias)
        .slice(0, 10)
        .map(s => ({
          secao: s.secao,
          ocorrencias: s.ocorrencias,
          totalDias: s.totalDias,
          colaboradores: Array.from(s.colaboradoresMap.values()),
        }));

      const topColabs = Array.from(entry.colabsMap.values())
        .sort((a, b) => b.totalDias - a.totalDias)
        .slice(0, 10);

      const itemCid = {
        codigo: cidCode,
        descricao: entry.descricao,
        grupo: entry.grupo,
        ocorrencias: entry.ocorrencias,
        totalDias: entry.totalDias,
        percentual: percentualAtestados,
        percentualDias,
        secoes: topSecoes,
        colaboradores: topColabs,
      };

      cidsDetalhados.push(itemCid);

      if (!gruposMap.has(entry.grupo)) {
        gruposMap.set(entry.grupo, {
          grupo: entry.grupo,
          ocorrenciasGrupo: 0,
          totalDiasGrupo: 0,
          cids: [],
        });
      }

      const gRef = gruposMap.get(entry.grupo)!;
      gRef.ocorrenciasGrupo += entry.ocorrencias;
      gRef.totalDiasGrupo += entry.totalDias;
      gRef.cids.push(itemCid);
    }

    const gruposFormatados = Array.from(gruposMap.values())
      .sort((a, b) => b.totalDiasGrupo - a.totalDiasGrupo)
      .map(g => {
        g.cids.sort((a, b) => b.totalDias - a.totalDias);
        const percentualGrupo =
          totalOcorrenciasCid > 0
            ? parseFloat(((g.ocorrenciasGrupo / totalOcorrenciasCid) * 100).toFixed(1))
            : 0;
        const percentualDiasGrupo =
          totalDiasCid > 0 ? parseFloat(((g.totalDiasGrupo / totalDiasCid) * 100).toFixed(1)) : 0;
        return {
          ...g,
          percentualGrupo,
          percentualDiasGrupo,
        };
      });

    cidsDetalhados.sort((a, b) => b.ocorrencias - a.ocorrencias);
    const top10Cids = cidsDetalhados.slice(0, 10);

    const cidsPorDias = [...cidsDetalhados].sort((a, b) => b.totalDias - a.totalDias);
    const top10DiasCids = cidsPorDias.slice(0, 10);

    const graficoGrupos = gruposFormatados.map(g => ({
      grupo: g.grupo,
      ocorrencias: g.ocorrenciasGrupo,
      dias: g.totalDiasGrupo,
      percentual: g.percentualGrupo,
    }));

    const cidCatalogObj: Record<string, { codigo: string; descricao: string; grupo: string }> = {};
    cidReferencias.forEach(r => {
      cidCatalogObj[r.codigo.toUpperCase()] = {
        codigo: r.codigo.toUpperCase(),
        descricao: r.descricao,
        grupo: r.grupo,
      };
    });

    const UF_LIST = [
      'AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT',
      'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO',
    ];

    return NextResponse.json({
      filtrosAplicados: {
        dataInicio: resolvedDataInicio,
        dataFim: resolvedDataFim,
        mesInicio,
        mesFim,
        situacao: situacaoParam || 'TODOS',
        secao: secaoSearch,
        diasMinimos,
      },
      competenciasDisponiveis,
      secoesDisponiveis,
      estadosDisponiveis: UF_LIST,
      totais: {
        colaboradoresAfetados: gruposValidos.length,
        totalGeralAtestados,
        totalGeralDias,
        totalOcorrenciasCid,
        totalDiasCid,
      },
      cidCatalog: cidCatalogObj,
      resumo: resumoFormatado,
      detalhamento: detalhamentoAtestados,
      detalhamentoCids: {
        top10: top10Cids,
        top10Dias: top10DiasCids,
        todosCids: cidsDetalhados,
        grupos: gruposFormatados,
        grafico: graficoGrupos,
        totalOcorrencias: totalOcorrenciasCid,
        totalDias: totalDiasCid,
      },
    });
  } catch (error) {
    console.error('Erro na API analise-gerencial:', error);
    return NextResponse.json(
      { error: 'Erro ao gerar análise gerencial: ' + String(error) },
      { status: 500 }
    );
  }
}
