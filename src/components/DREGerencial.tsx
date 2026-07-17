import React, { useState, useMemo } from 'react';
import { PayableAccount, ReceivableAccount, ChartOfAccount } from '../types';

interface DREGerencialProps {
  payables: PayableAccount[];
  receivables: ReceivableAccount[];
  chartOfAccounts: ChartOfAccount[];
}

interface DRELine {
  id: string;
  label: string;
  type: 'group' | 'category' | 'calculated';
  chartGroup?: string;
  accountType?: 'Receita' | 'Despesa';
  isNegative?: boolean; // se true, subtrai da receita
}

interface DREValues {
  [monthKey: string]: number; // 'YYYY-MM': valor
  total: number;
}

interface DREData {
  [lineId: string]: DREValues;
}

const DRE_STRUCTURE: DRELine[] = [
  {
    id: 'receita_bruta',
    label: 'RECEITA BRUTA',
    type: 'group',
    accountType: 'Receita',
    chartGroup: 'RECEITA BRUTA',
    isNegative: false
  },
  {
    id: 'deducoes',
    label: 'DEDUÇÕES DE VENDAS',
    type: 'group',
    accountType: 'Despesa',
    chartGroup: 'DEDUÇÕES DE VENDAS',
    isNegative: true
  },
  {
    id: 'receita_liquida',
    label: 'RECEITA LÍQUIDA',
    type: 'calculated'
  },
  {
    id: 'cpv',
    label: 'CUSTOS DOS PRODUTOS VENDIDOS (CPV)',
    type: 'group',
    accountType: 'Despesa',
    chartGroup: 'CUSTOS DOS PRODUTOS VENDIDOS (CPV)',
    isNegative: true
  },
  {
    id: 'lucro_bruto',
    label: 'LUCRO BRUTO',
    type: 'calculated'
  },
  {
    id: 'desp_comerciais',
    label: 'DESPESAS COMERCIAIS',
    type: 'group',
    accountType: 'Despesa',
    chartGroup: 'DESPESAS OPERACIONAIS - COMERCIAIS',
    isNegative: true
  },
  {
    id: 'desp_admin',
    label: 'DESPESAS ADMINISTRATIVAS',
    type: 'group',
    accountType: 'Despesa',
    chartGroup: 'DESPESAS OPERACIONAIS - ADMINISTRATIVAS',
    isNegative: true
  },
  {
    id: 'lucro_operacional',
    label: 'LUCRO OPERACIONAL (EBITDA)',
    type: 'calculated'
  },
  {
    id: 'receitas_nao_op',
    label: 'RECEITAS NÃO OPERACIONAIS',
    type: 'group',
    accountType: 'Receita',
    chartGroup: 'RECEITAS NÃO OPERACIONAIS',
    isNegative: false
  },
  {
    id: 'desp_nao_op',
    label: 'DESPESAS NÃO OPERACIONAIS',
    type: 'group',
    accountType: 'Despesa',
    chartGroup: 'DESPESAS NÃO OPERACIONAIS',
    isNegative: true
  },
  {
    id: 'outras_receitas',
    label: 'OUTRAS RECEITAS',
    type: 'group',
    accountType: 'Receita',
    chartGroup: 'OUTRAS RECEITAS',
    isNegative: false
  },
  {
    id: 'outras_despesas',
    label: 'OUTRAS DESPESAS',
    type: 'group',
    accountType: 'Despesa',
    chartGroup: 'OUTRAS DESPESAS',
    isNegative: true
  },
  {
    id: 'nao_classificado_receita',
    label: 'NÃO CLASSIFICADO — RECEITAS',
    type: 'group',
    accountType: 'Receita',
    isNegative: false
  },
  {
    id: 'nao_classificado_despesa',
    label: 'NÃO CLASSIFICADO — DESPESAS',
    type: 'group',
    accountType: 'Despesa',
    isNegative: true
  },
  {
    id: 'lucro_liquido',
    label: 'LUCRO LÍQUIDO',
    type: 'calculated'
  }
];

const calcularDRE = (
  payables: PayableAccount[],
  receivables: ReceivableAccount[],
  chartOfAccounts: ChartOfAccount[],
  year: number
): DREData => {

  // Excluir transferências entre contas do DRE
  const receivablesFiltrados = receivables.filter(
    r => r.client !== 'Transferência entre Contas'
  );

  const payablesFiltrados = payables.filter(
    p => p.provider !== 'Transferência entre Contas'
  );

  const data: DREData = {};
  const chartMap = new Map(
    chartOfAccounts.map(c => [c.id, c])
  );

  // Inicializar todas as linhas de grupo com zeros para todos os meses do ano
  const months = Array.from({length: 12},
    (_, i) => `${year}-${String(i+1).padStart(2,'0')}`
  );

  DRE_STRUCTURE.forEach(line => {
    data[line.id] = { total: 0 };
    months.forEach(m => data[line.id][m] = 0);
  });

  // Processar Receivables (Receitas)
  receivablesFiltrados.forEach(r => {
    if (String(r.status) === 'Cancelado') return;
    const dateStr = r.dueDate; // competência
    if (!dateStr) return;
    const monthKey = dateStr.substring(0, 7);
    const yearNum = parseInt(dateStr.substring(0, 4));
    if (yearNum !== year) return;

    const chart = chartMap.get(r.chartOfAccountId);
    const group = chart?.group || 'NÃO CLASSIFICADO';

    // Encontrar linha correspondente
    const line = DRE_STRUCTURE.find(l =>
      l.type === 'group' &&
      l.accountType === 'Receita' &&
      l.chartGroup === group
    ) || DRE_STRUCTURE.find(l =>
      l.id === 'nao_classificado_receita'
    );

    if (!line) return;
    if (!data[line.id]) data[line.id] = {total: 0};
    if (!data[line.id][monthKey])
      data[line.id][monthKey] = 0;

    data[line.id][monthKey] += r.amount;
    data[line.id].total += r.amount;

    // Registrar por categoria também
    const catKey = `cat_${r.chartOfAccountId}`;
    if (!data[catKey]) {
      data[catKey] = { total: 0 };
      months.forEach(m => data[catKey][m] = 0);
    }
    data[catKey][monthKey] += r.amount;
    data[catKey].total += r.amount;
  });

  // Processar Payables (Despesas)
  payablesFiltrados.forEach(p => {
    if (String(p.status) === 'Cancelado') return;
    const dateStr = p.dueDate; // competência
    if (!dateStr) return;
    const monthKey = dateStr.substring(0, 7);
    const yearNum = parseInt(dateStr.substring(0, 4));
    if (yearNum !== year) return;

    const chart = chartMap.get(p.chartOfAccountId);
    const group = chart?.group || 'NÃO CLASSIFICADO';

    const line = DRE_STRUCTURE.find(l =>
      l.type === 'group' &&
      l.accountType === 'Despesa' &&
      l.chartGroup === group
    ) || DRE_STRUCTURE.find(l =>
      l.id === 'nao_classificado_despesa'
    );

    if (!line) return;
    if (!data[line.id]) data[line.id] = {total: 0};
    if (!data[line.id][monthKey])
      data[line.id][monthKey] = 0;

    // Despesas entram como negativo para cálculo de lucro
    data[line.id][monthKey] -= p.amount;
    data[line.id].total -= p.amount;

    const catKey = `cat_${p.chartOfAccountId}`;
    if (!data[catKey]) {
      data[catKey] = { total: 0 };
      months.forEach(m => data[catKey][m] = 0);
    }
    data[catKey][monthKey] -= p.amount;
    data[catKey].total -= p.amount;
  });

  // Calcular linhas derivadas por mês e total
  const calc = (monthKey: string) => {
    const v = (id: string) =>
      data[id]?.[monthKey] || 0;

    data['receita_liquida'] =
      data['receita_liquida'] || {total: 0};
    data['receita_liquida'][monthKey] =
      v('receita_bruta') + v('deducoes');

    data['lucro_bruto'] =
      data['lucro_bruto'] || {total: 0};
    data['lucro_bruto'][monthKey] =
      data['receita_liquida'][monthKey] + v('cpv');

    data['lucro_operacional'] =
      data['lucro_operacional'] || {total: 0};
    data['lucro_operacional'][monthKey] =
      data['lucro_bruto'][monthKey] +
      v('desp_comerciais') +
      v('desp_admin');

    data['lucro_liquido'] =
      data['lucro_liquido'] || {total: 0};
    data['lucro_liquido'][monthKey] =
      data['lucro_operacional'][monthKey] +
      v('receitas_nao_op') +
      v('desp_nao_op') +
      v('outras_receitas') +
      v('outras_despesas') +
      v('nao_classificado_receita') +
      v('nao_classificado_despesa');
  };

  months.forEach(calc);
  calc('total');

  return data;
};

const DREGerencial: React.FC<DREGerencialProps> = ({ payables, receivables, chartOfAccounts }) => {
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  const dreCalculado = useMemo(() =>
    calcularDRE(
      payables, receivables,
      chartOfAccounts, selectedYear
    ),
    [payables, receivables, chartOfAccounts, selectedYear]
  );

  const anosDisponiveis = useMemo(() => {
    const anos = new Set<number>();
    [...payables, ...receivables].forEach(item => {
      const year = parseInt(
        item.dueDate?.substring(0, 4) || '0'
      );
      if (year > 2000) anos.add(year);
    });
    if (anos.size === 0)
      anos.add(new Date().getFullYear());
    return Array.from(anos).sort((a, b) => b - a);
  }, [payables, receivables]);

  const mesesAtivos = useMemo(() => {
    const meses = new Set<string>();

    // Coletar todos os meses com dados nos receivables e payables
    receivables.forEach(r => {
      const date = r.dueDate;
      if (date && date.substring(0, 4) === String(selectedYear)) {
        meses.add(date.substring(0, 7));
      }
    });
    payables.forEach(p => {
      const date = p.dueDate;
      if (date && date.substring(0, 4) === String(selectedYear)) {
        meses.add(date.substring(0, 7));
      }
    });

    // Ordenar cronologicamente
    return Array.from(meses).sort();
  }, [receivables, payables, selectedYear]);

  // Para grupos — sempre mostra valor absoluto
  // com cor indicando o tipo (se positivo ou negativo na DRE)
  const formatBRLAbs = (value: number): string => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: 2
    }).format(Math.abs(value));
  };

  // Para linhas calculadas — mostra sinal real
  const formatBRLSigned = (value: number): string => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: 2
    }).format(value);
  };

  // Formatar percentual AV
  const formatAV = (value: number, base: number): string => {
    if (!base || base === 0) return '—';
    const pct = (value / Math.abs(base)) * 100;
    return pct.toFixed(1) + '%';
  };

  // Nome abreviado do mês
  const MONTH_NAMES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const formatMonth = (key: string): string => {
    const m = parseInt(key.substring(5, 7)) - 1;
    return MONTH_NAMES[m];
  };

  // Receita bruta do período para AV%
  const receitaBrutaTotal = dreCalculado['receita_bruta']?.total || 1;
  const receitaBrutaMes = (m: string) => dreCalculado['receita_bruta']?.[m] || 1;

  const toggleGroup = (id: string) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  if (payables.length === 0 && receivables.length === 0) {
    return (
      <div className="text-center py-16">
        <div className="text-5xl mb-4">📊</div>
        <h3 className="font-bold text-slate-700 text-lg">
          Nenhum lançamento encontrado
        </h3>
        <p className="text-slate-500 text-sm mt-2 max-w-sm mx-auto">
          Lance receitas e despesas nos módulos Contas a Receber e Contas a Pagar para visualizar o DRE Gerencial.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* CABEÇALHO COM SELETOR DE ANO */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-black text-slate-800 uppercase tracking-tight">DRE Gerencial</h2>
          <p className="text-xs text-slate-500 font-medium italic">
            Regime de Competência — NBC TG 26
          </p>
        </div>
        <div className="flex items-center gap-2 bg-white p-1 rounded-xl shadow-sm border border-slate-100">
          <button
            onClick={() => {
              const idx = anosDisponiveis.indexOf(selectedYear);
              if (idx < anosDisponiveis.length - 1) setSelectedYear(anosDisponiveis[idx + 1]);
            }}
            disabled={anosDisponiveis.indexOf(selectedYear) === anosDisponiveis.length - 1}
            className="p-2 rounded-lg bg-slate-50 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
          >‹</button>
          <span className="font-black text-slate-800 text-sm w-12 text-center">
            {selectedYear}
          </span>
          <button
            onClick={() => {
              const idx = anosDisponiveis.indexOf(selectedYear);
              if (idx > 0) setSelectedYear(anosDisponiveis[idx - 1]);
            }}
            disabled={anosDisponiveis.indexOf(selectedYear) === 0}
            className="p-2 rounded-lg bg-slate-50 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
          >›</button>
        </div>
      </div>

      {/* TABELA */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 shadow-sm bg-white">
        <table className="w-full text-sm border-collapse">
          {/* CABEÇALHO */}
          <thead>
            <tr className="bg-slate-800 text-white">
              <th className="text-left px-4 py-3 font-bold text-[10px] uppercase tracking-widest italic sticky left-0 bg-slate-800 min-w-[220px] z-10">
                Descrição
              </th>
              {mesesAtivos.map(m => (
                <th key={m} className="text-right px-3 py-3 font-bold text-[10px] uppercase tracking-widest italic min-w-[110px]">
                  {formatMonth(m)}
                </th>
              ))}
              <th className="text-right px-3 py-3 font-bold text-[10px] uppercase tracking-widest italic min-w-[120px] bg-slate-700">
                TOTAL
              </th>
              <th className="text-right px-3 py-3 font-bold text-[10px] uppercase tracking-widest italic min-w-[70px] bg-slate-700">
                AV%
              </th>
            </tr>
          </thead>

          <tbody>
            {DRE_STRUCTURE.map(line => {
              // LINHA DE GRUPO
              if (line.type === 'group') {
                const isExpanded = expandedGroups.has(line.id);

                // Encontrar categorias deste grupo
                const cats = chartOfAccounts.filter(c => {
                  if (line.id === 'nao_classificado_receita') {
                    return c.type === 'Receita' && !DRE_STRUCTURE.some(l => l.chartGroup === c.group);
                  }
                  if (line.id === 'nao_classificado_despesa') {
                    return c.type === 'Despesa' && !DRE_STRUCTURE.some(l => l.chartGroup === c.group);
                  }
                  return c.group === line.chartGroup;
                });

                return (
                  <React.Fragment key={line.id}>
                    {/* LINHA DO GRUPO */}
                    <tr
                      onClick={() => cats.length > 0 && toggleGroup(line.id)}
                      className={`bg-slate-700 text-white font-bold cursor-pointer hover:bg-slate-600 transition-colors ${cats.length === 0 ? 'cursor-default' : ''}`}
                    >
                      <td className="px-4 py-2.5 sticky left-0 bg-slate-700 flex items-center gap-2 z-10 border-b border-slate-600/50">
                        {cats.length > 0 && (
                          <span className="text-[10px] text-slate-400">
                            {isExpanded ? '▼' : '▶'}
                          </span>
                        )}
                        <span className="truncate">{line.label}</span>
                      </td>
                      {mesesAtivos.map(m => {
                        const val = dreCalculado[line.id]?.[m] || 0;
                        return (
                          <td key={m} className="text-right px-3 py-2.5 tabular-nums border-b border-slate-600/50">
                            <span className={val < 0 ? 'text-red-300' : 'text-emerald-300'}>
                              {val !== 0 ? formatBRLAbs(val) : '—'}
                            </span>
                          </td>
                        );
                      })}
                      <td className="text-right px-3 py-2.5 tabular-nums bg-slate-600 border-b border-slate-500/50">
                        {formatBRLAbs(dreCalculado[line.id]?.total || 0)}
                      </td>
                      <td className="text-right px-3 py-2.5 text-slate-300 bg-slate-600 text-[10px] font-black italic border-b border-slate-500/50">
                        {formatAV(dreCalculado[line.id]?.total || 0, receitaBrutaTotal)}
                      </td>
                    </tr>

                    {/* LINHAS DE CATEGORIA (expandidas) */}
                    {isExpanded && cats.map(cat => {
                      const catKey = `cat_${cat.id}`;
                      return (
                        <tr key={cat.id} className="bg-white hover:bg-slate-50 transition-colors border-b border-slate-100">
                          <td className="pl-10 pr-4 py-2 text-slate-600 text-xs sticky left-0 bg-white font-medium italic z-10">
                            {cat.category}
                          </td>
                          {mesesAtivos.map(m => {
                            const val = dreCalculado[catKey]?.[m] || 0;
                            return (
                              <td key={m} className="text-right px-3 py-2 text-xs tabular-nums text-slate-500 font-medium">
                                {val !== 0 ? formatBRLAbs(val) : '—'}
                              </td>
                            );
                          })}
                          <td className="text-right px-3 py-2 text-xs tabular-nums text-slate-700 font-black bg-slate-50/50 border-x border-slate-100">
                            {formatBRLAbs(dreCalculado[catKey]?.total || 0)}
                          </td>
                          <td className="text-right px-3 py-2 text-[10px] font-black text-slate-400 bg-slate-50/50 italic">
                            {formatAV(dreCalculado[catKey]?.total || 0, receitaBrutaTotal)}
                          </td>
                        </tr>
                      );
                    })}
                    </React.Fragment>
                  );
                }

                // LINHA CALCULADA
                if (line.type === 'calculated') {
                const val = dreCalculado[line.id]?.total || 0;
                const isLucroLiquido = line.id === 'lucro_liquido';
                const isLucroBruto = line.id === 'lucro_bruto';
                const isLucroOp = line.id === 'lucro_operacional';
                const isReceitaLiquida = line.id === 'receita_liquida';

                let rowClass = '';
                if (isLucroLiquido) {
                  rowClass = val >= 0 
                    ? 'bg-emerald-600 text-white shadow-[0_-4px_12px_rgba(16,185,129,0.15)]'
                    : 'bg-red-600 text-white shadow-[0_-4px_12px_rgba(220,38,38,0.15)]';
                } else if (isLucroBruto) {
                  rowClass = val >= 0
                    ? 'bg-emerald-50 text-emerald-900'
                    : 'bg-red-600 text-white';
                } else if (isLucroOp) {
                  rowClass = val >= 0
                    ? 'bg-slate-50 text-emerald-800'
                    : 'bg-red-600 text-white';
                } else if (isReceitaLiquida) {
                  rowClass = val >= 0
                    ? 'bg-blue-50 text-blue-800'
                    : 'bg-red-50 text-red-700';
                } else {
                  rowClass = 'bg-blue-50 text-blue-900';
                }

                return (
                  <tr key={line.id} className={`${rowClass} font-black border-y-2 border-slate-200/60`}>
                    <td className={`px-4 py-3 sticky left-0 ${rowClass.split(' ')[0]} z-10`}>
                      <div className="text-xs uppercase tracking-wider">{line.label}</div>
                      {(isLucroLiquido || isLucroBruto || isLucroOp) && (
                        <div className={`text-[10px] font-black italic mt-0.5 ${isLucroLiquido ? (val >= 0 ? 'text-emerald-200' : 'text-red-200') : (val >= 0 ? 'text-emerald-500' : 'text-red-200')}`}>
                          Margem: {formatAV(val, receitaBrutaTotal)}
                        </div>
                      )}
                    </td>
                    {mesesAtivos.map(m => {
                      const mVal = dreCalculado[line.id]?.[m] || 0;
                      return (
                        <td key={m} className="text-right px-3 py-3 tabular-nums">
                          <div className={isLucroLiquido ? 'text-white' : ''}>{formatBRLSigned(mVal)}</div>
                          {(isLucroLiquido || isLucroBruto || isLucroOp) && (
                            <div className={`text-[10px] font-black italic ${isLucroLiquido ? (mVal >= 0 ? 'text-emerald-200' : 'text-red-200') : (mVal >= 0 ? 'text-emerald-500' : 'text-red-200')}`}>
                              {formatAV(mVal, receitaBrutaMes(m))}
                            </div>
                          )}
                        </td>
                      );
                    })}
                    <td className={`text-right px-3 py-3 tabular-nums ${isLucroLiquido ? (val >= 0 ? 'bg-emerald-700 shadow-inner' : 'bg-red-700 shadow-inner') : (val >= 0 ? 'bg-emerald-100/50' : 'bg-red-700/20')}`}>
                      {formatBRLSigned(val)}
                    </td>
                    <td className={`text-right px-3 py-3 text-[10px] font-black italic ${isLucroLiquido ? (val >= 0 ? 'bg-emerald-700 text-emerald-200' : 'bg-red-700 text-red-100') : (val >= 0 ? 'bg-emerald-100/50 text-emerald-600' : 'bg-red-700/20 text-red-200')}`}>
                      {formatAV(val, receitaBrutaTotal)}
                    </td>
                  </tr>
                );
              }

              return null;
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default DREGerencial;
