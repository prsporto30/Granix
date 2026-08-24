import React, { useState, useEffect, useMemo } from 'react';
import { DataService, STORAGE_KEYS } from '../services/dataService';
import { Quote, QuoteStatus, User, UserRole, Client, Architect, Material, isCopyQuote } from '../types';
import { formatCurrency } from '../utils/currency';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell
} from 'recharts';

const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

const SHORT_MONTH_NAMES = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'
];

const STATUS_COLORS: Record<string, string> = {
  [QuoteStatus.CLOSED]: '#10b981',    // Emerald Green
  [QuoteStatus.ARCHIVED]: '#059669',  // Dark Emerald
  [QuoteStatus.APPROVED]: '#3b82f6',  // Blue
  [QuoteStatus.PENDING]: '#f59e0b',   // Amber
  [QuoteStatus.DRAFT]: '#94a3b8',     // Slate
  [QuoteStatus.REJECTED]: '#ef4444'   // Red
};

const STATUS_LABELS: Record<string, string> = {
  [QuoteStatus.CLOSED]: 'Fechado',
  [QuoteStatus.ARCHIVED]: 'Entregue/Arquivado',
  [QuoteStatus.APPROVED]: 'Aprovado',
  [QuoteStatus.PENDING]: 'Pendente',
  [QuoteStatus.DRAFT]: 'Rascunho',
  [QuoteStatus.REJECTED]: 'Rejeitado'
};

const DashboardComercial: React.FC = () => {
  const currentDate = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(currentDate.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number | 'ALL'>(currentDate.getMonth());
  const [selectedSeller, setSelectedSeller] = useState<string>('ALL');

  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [sellers, setSellers] = useState<User[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [architects, setArchitects] = useState<Architect[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const [activeAnalysisTab, setActiveAnalysisTab] = useState<'sellers' | 'materials' | 'architects' | 'recent_quotes'>('sellers');

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [fetchedQuotes, fetchedUsers, fetchedClients, fetchedArchitects, fetchedMaterials] = await Promise.all([
        DataService.getCollection<Quote>(STORAGE_KEYS.QUOTES),
        DataService.getCollection<User>(STORAGE_KEYS.USERS),
        DataService.getCollection<Client>(STORAGE_KEYS.CLIENTS),
        DataService.getCollection<Architect>(STORAGE_KEYS.ARCHITECTS),
        DataService.getCollection<Material>(STORAGE_KEYS.MATERIALS)
      ]);

      setQuotes(fetchedQuotes || []);
      setUsers(fetchedUsers || []);
      // Carrega exclusivamente a equipe de vendedores cadastrados e ativos (exclui Administração e Financeiro)
      const salesTeam = (fetchedUsers || []).filter(u => {
        const isSeller = u.role === UserRole.SELLER || (!u.role && u.role !== UserRole.ADMIN && u.role !== UserRole.FINANCE);
        return isSeller && u.status !== 'inactive';
      });
      setSellers(salesTeam);
      setClients(fetchedClients || []);
      setArchitects(fetchedArchitects || []);
      setMaterials(fetchedMaterials || []);
    } catch (error) {
      console.error("Erro ao carregar dados do Dashboard Comercial:", error);
    } finally {
      setIsLoading(false);
    }
  };

  // Anos disponíveis nos orçamentos
  const availableYears = useMemo(() => {
    const years = new Set<number>();
    years.add(currentDate.getFullYear());
    quotes.forEach(q => {
      if (q.createdAt) {
        const d = new Date(q.createdAt);
        if (!isNaN(d.getFullYear())) {
          years.add(d.getFullYear());
        }
      }
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [quotes, currentDate]);

  // Auxiliar para saber se o orçamento é "Fechado"
  const isClosedQuote = (q: Quote) => q.status === QuoteStatus.CLOSED || q.status === QuoteStatus.ARCHIVED;

  // Filtragem dos orçamentos com base nos filtros selecionados
  const filteredQuotesYear = useMemo(() => {
    return quotes.filter(q => {
      if (!q.createdAt) return false;
      const d = new Date(q.createdAt);
      if (d.getFullYear() !== selectedYear) return false;
      if (selectedSeller !== 'ALL' && q.sellerId !== selectedSeller) return false;
      return true;
    });
  }, [quotes, selectedYear, selectedSeller]);

  const filteredQuotesMonth = useMemo(() => {
    return filteredQuotesYear.filter(q => {
      if (selectedMonth === 'ALL') return true;
      const d = new Date(q.createdAt);
      return d.getMonth() === selectedMonth;
    });
  }, [filteredQuotesYear, selectedMonth]);

  // Métricas do Mês Selecionado (ou Período Selecionado)
  const monthKpis = useMemo(() => {
    // Cópias não contam no volume total de orçamentos gerados do mês para não inflar as métricas
    const nonCopyQuotesMonth = filteredQuotesMonth.filter(q => !isCopyQuote(q));
    const totalQuotesCount = nonCopyQuotesMonth.length;
    const totalQuotesValue = nonCopyQuotesMonth.reduce((acc, q) => acc + (q.totalValue || 0), 0);

    // No entanto, se uma cópia for fechada, ela DEVE ser contabilizada como venda
    const closedQuotes = filteredQuotesMonth.filter(isClosedQuote);
    const closedCount = closedQuotes.length;
    const closedValue = closedQuotes.reduce((acc, q) => acc + (q.totalValue || 0), 0);

    const pendingQuotes = filteredQuotesMonth.filter(q => 
      !isCopyQuote(q) && (
        q.status === QuoteStatus.DRAFT || 
        q.status === QuoteStatus.PENDING || 
        q.status === QuoteStatus.APPROVED
      )
    );
    const pendingCount = pendingQuotes.length;
    const pendingValue = pendingQuotes.reduce((acc, q) => acc + (q.totalValue || 0), 0);

    const rejectedQuotes = filteredQuotesMonth.filter(q => !isCopyQuote(q) && q.status === QuoteStatus.REJECTED);
    const rejectedCount = rejectedQuotes.length;
    const rejectedValue = rejectedQuotes.reduce((acc, q) => acc + (q.totalValue || 0), 0);

    const conversionRate = totalQuotesCount > 0 ? (closedCount / totalQuotesCount) * 100 : 0;
    const averageTicket = closedCount > 0 ? closedValue / closedCount : 0;

    const totalYearClosedValue = filteredQuotesYear.filter(isClosedQuote).reduce((acc, q) => acc + (q.totalValue || 0), 0);
    const shareOfTotalYear = totalYearClosedValue > 0 ? (closedValue / totalYearClosedValue) * 100 : 0;

    return {
      totalQuotesCount,
      totalQuotesValue,
      closedCount,
      closedValue,
      pendingCount,
      pendingValue,
      rejectedCount,
      rejectedValue,
      conversionRate,
      averageTicket,
      shareOfTotalYear
    };
  }, [filteredQuotesMonth, filteredQuotesYear]);

  // Métricas Acumuladas do Ano Selecionado
  const yearKpis = useMemo(() => {
    const nonCopyQuotesYear = filteredQuotesYear.filter(q => !isCopyQuote(q));
    const totalYearQuotes = nonCopyQuotesYear.length;
    const totalYearOrçado = nonCopyQuotesYear.reduce((acc, q) => acc + (q.totalValue || 0), 0);

    const closedYearQuotes = filteredQuotesYear.filter(isClosedQuote);
    const closedYearCount = closedYearQuotes.length;
    const closedYearValue = closedYearQuotes.reduce((acc, q) => acc + (q.totalValue || 0), 0);

    const conversionRateYear = totalYearQuotes > 0 ? (closedYearCount / totalYearQuotes) * 100 : 0;
    const averageTicketYear = closedYearCount > 0 ? closedYearValue / closedYearCount : 0;

    // Descobrir o melhor mês do ano
    const monthSales = Array(12).fill(0);
    closedYearQuotes.forEach(q => {
      const d = new Date(q.createdAt);
      monthSales[d.getMonth()] += (q.totalValue || 0);
    });

    let bestMonthIndex = 0;
    let maxSales = 0;
    monthSales.forEach((val, index) => {
      if (val > maxSales) {
        maxSales = val;
        bestMonthIndex = index;
      }
    });

    return {
      totalYearQuotes,
      totalYearOrçado,
      closedYearCount,
      closedYearValue,
      conversionRateYear,
      averageTicketYear,
      bestMonthName: MONTH_NAMES[bestMonthIndex],
      bestMonthValue: maxSales
    };
  }, [filteredQuotesYear]);

  // Evolução Mensal no Ano Selecionado (para o Gráfico)
  const monthlyChartData = useMemo(() => {
    const data = SHORT_MONTH_NAMES.map((name, index) => ({
      monthIndex: index,
      name,
      faturamento: 0,
      orcado: 0,
      vendasQtd: 0,
      orcamentosQtd: 0
    }));

    filteredQuotesYear.forEach(q => {
      if (!q.createdAt) return;
      const d = new Date(q.createdAt);
      const m = d.getMonth();
      const val = q.totalValue || 0;

      if (!isCopyQuote(q)) {
        data[m].orcado += val;
        data[m].orcamentosQtd += 1;
      }

      if (isClosedQuote(q)) {
        data[m].faturamento += val;
        data[m].vendasQtd += 1;
      }
    });

    return data;
  }, [filteredQuotesYear]);

  // Distribuição por Status no Período Selecionado (para o Gráfico de Pizza)
  const statusPieData = useMemo(() => {
    const counts: Record<string, { count: number; totalValue: number }> = {};

    filteredQuotesMonth.filter(q => !isCopyQuote(q) || isClosedQuote(q)).forEach(q => {
      const st = q.status || QuoteStatus.DRAFT;
      if (!counts[st]) {
        counts[st] = { count: 0, totalValue: 0 };
      }
      counts[st].count += 1;
      counts[st].totalValue += (q.totalValue || 0);
    });

    return Object.entries(counts).map(([statusKey, val]) => ({
      name: STATUS_LABELS[statusKey] || statusKey,
      statusKey,
      count: val.count,
      totalValue: val.totalValue,
      color: STATUS_COLORS[statusKey] || '#64748b'
    }));
  }, [filteredQuotesMonth]);

  // Ranking de Desempenho por Vendedor
  const sellerPerformance = useMemo(() => {
    const map: Record<string, {
      id: string;
      name: string;
      email: string;
      quotesCount: number;
      quotesTotalValue: number;
      closedCount: number;
      closedTotalValue: number;
    }> = {};

    // Inicializa exclusivamente os vendedores cadastrados para o ranking
    sellers.forEach(s => {
      map[s.id] = {
        id: s.id,
        name: s.name,
        email: s.email,
        quotesCount: 0,
        quotesTotalValue: 0,
        closedCount: 0,
        closedTotalValue: 0
      };
    });

    filteredQuotesMonth.forEach(q => {
      const sId = q.sellerId;
      if (map[sId]) {
        if (!isCopyQuote(q)) {
          map[sId].quotesCount += 1;
          map[sId].quotesTotalValue += (q.totalValue || 0);
        }

        if (isClosedQuote(q)) {
          map[sId].closedCount += 1;
          map[sId].closedTotalValue += (q.totalValue || 0);
        }
      }
    });

    const result = Object.values(map).map(s => {
      const conversion = s.quotesCount > 0 ? (s.closedCount / s.quotesCount) * 100 : 0;
      const ticket = s.closedCount > 0 ? s.closedTotalValue / s.closedCount : 0;
      const share = monthKpis.closedValue > 0 ? (s.closedTotalValue / monthKpis.closedValue) * 100 : 0;
      return {
        ...s,
        conversion,
        ticket,
        share
      };
    });

    // Ordena por Faturamento Fechado decrescente
    return result.sort((a, b) => b.closedTotalValue - a.closedTotalValue);
  }, [sellers, filteredQuotesMonth, monthKpis.closedValue]);

  // Ranking de Materiais em Vendas Fechadas
  const materialPerformance = useMemo(() => {
    const counts: Record<string, {
      id: string;
      name: string;
      type: string;
      salesCount: number;
      totalValue: number;
    }> = {};

    const closedQuotes = filteredQuotesMonth.filter(isClosedQuote);

    closedQuotes.forEach(q => {
      q.environments?.forEach(env => {
        env.items?.forEach(item => {
          if (item.materialId) {
            const mat = materials.find(m => m.id === item.materialId);
            const matId = item.materialId;
            const matName = mat ? mat.name : 'Material Padrão/Customizado';
            const matType = mat ? mat.type : 'Outro';

            if (!counts[matId]) {
              counts[matId] = {
                id: matId,
                name: matName,
                type: matType,
                salesCount: 0,
                totalValue: 0
              };
            }
            counts[matId].salesCount += 1;
            counts[matId].totalValue += (item.finalPrice || 0);
          }
        });
      });
    });

    const list = Object.values(counts);
    const grandTotal = list.reduce((acc, m) => acc + m.totalValue, 0);

    return list.map(m => ({
      ...m,
      share: grandTotal > 0 ? (m.totalValue / grandTotal) * 100 : 0
    })).sort((a, b) => b.totalValue - a.totalValue);
  }, [filteredQuotesMonth, materials]);

  // Ranking de Arquitetos / Parceiros
  const architectPerformance = useMemo(() => {
    const map: Record<string, {
      id: string;
      name: string;
      quotesCount: number;
      closedCount: number;
      closedTotalValue: number;
      commissionRate: number;
    }> = {};

    filteredQuotesMonth.forEach(q => {
      if (!q.architectId) return;
      const arch = architects.find(a => a.id === q.architectId);
      const aId = q.architectId;
      const aName = arch ? arch.name : 'Arquiteto Parcial';
      const aCommission = arch ? arch.commissionRate : 0;

      if (!map[aId]) {
        map[aId] = {
          id: aId,
          name: aName,
          quotesCount: 0,
          closedCount: 0,
          closedTotalValue: 0,
          commissionRate: aCommission
        };
      }

      if (!isCopyQuote(q)) {
        map[aId].quotesCount += 1;
      }
      if (isClosedQuote(q)) {
        map[aId].closedCount += 1;
        map[aId].closedTotalValue += (q.totalValue || 0);
      }
    });

    return Object.values(map)
      .map(a => ({
        ...a,
        estimatedCommission: (a.closedTotalValue * (a.commissionRate || 0)) / 100
      }))
      .sort((a, b) => b.closedTotalValue - a.closedTotalValue);
  }, [filteredQuotesMonth, architects]);

  // Helper para nome do cliente
  const getClientName = (clientId: string) => {
    const client = clients.find(c => c.id === clientId);
    return client ? client.name : 'Cliente Padrão';
  };

  // Helper para nome do vendedor
  const getSellerName = (sellerId: string) => {
    const user = users.find(u => u.id === sellerId) || sellers.find(s => s.id === sellerId);
    return user ? user.name : 'Vendedor Indefinido';
  };

  const formatDate = (isoString?: string) => {
    if (!isoString) return '-';
    return new Date(isoString).toLocaleDateString('pt-BR', {
      day: '2-digit', month: '2-digit', year: 'numeric'
    });
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-96 space-y-4">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600"></div>
        <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">
          Carregando dados do Dashboard Comercial...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-500 pb-20">
      
      {/* topo: título e controles de filtro */}
      <div className="bg-slate-900 rounded-3xl p-6 text-white shadow-xl flex flex-col xl:flex-row items-start xl:items-center justify-between gap-6 border border-slate-800">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <span className="text-3xl">📊</span>
            <div>
              <h2 className="text-2xl font-black uppercase tracking-tight italic text-white">
                Dashboard Comercial
              </h2>
              <p className="text-xs text-slate-400 font-medium">
                Desempenho de vendas, faturamento e análise de conversão do setor comercial
              </p>
            </div>
          </div>
        </div>

        {/* Filtros em Pílulas / Selects */}
        <div className="flex flex-wrap items-center gap-3 bg-slate-800/90 p-2.5 rounded-2xl border border-slate-700/80 w-full xl:w-auto">
          {/* Seletor de Ano */}
          <div className="flex items-center gap-1.5 bg-slate-900 px-3 py-1.5 rounded-xl border border-slate-700">
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Ano:</span>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="bg-transparent text-white text-xs font-black uppercase tracking-wider focus:outline-none cursor-pointer"
            >
              {availableYears.map(yr => (
                <option key={yr} value={yr} className="bg-slate-900 text-white">
                  {yr}
                </option>
              ))}
            </select>
          </div>

          {/* Seletor de Mês */}
          <div className="flex items-center gap-1.5 bg-slate-900 px-3 py-1.5 rounded-xl border border-slate-700">
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Mês:</span>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
              className="bg-transparent text-white text-xs font-black uppercase tracking-wider focus:outline-none cursor-pointer"
            >
              <option value="ALL" className="bg-slate-900 text-white">📅 Ano Todo ({selectedYear})</option>
              {MONTH_NAMES.map((mName, idx) => (
                <option key={idx} value={idx} className="bg-slate-900 text-white">
                  {mName}
                </option>
              ))}
            </select>
          </div>

          {/* Seletor de Vendedor */}
          <div className="flex items-center gap-1.5 bg-slate-900 px-3 py-1.5 rounded-xl border border-slate-700">
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Vendedor:</span>
            <select
              value={selectedSeller}
              onChange={(e) => setSelectedSeller(e.target.value)}
              className="bg-transparent text-white text-xs font-black uppercase tracking-wider focus:outline-none cursor-pointer max-w-[150px] truncate"
            >
              <option value="ALL" className="bg-slate-900 text-white">👥 Todos os Vendedores</option>
              {sellers.map(s => (
                <option key={s.id} value={s.id} className="bg-slate-900 text-white">
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          {/* Botão de Atalho para Mês Atual */}
          <button
            onClick={() => {
              setSelectedYear(currentDate.getFullYear());
              setSelectedMonth(currentDate.getMonth());
              setSelectedSeller('ALL');
            }}
            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-black uppercase tracking-widest rounded-xl transition-all shadow-sm active:scale-95"
            title="Resetar para mês e ano atuais"
          >
            ⚡ Hoje / Mês Atual
          </button>
        </div>
      </div>

      {/* BLOCO 1: CARDS KPIS DO MÊS / PERÍODO SELECIONADO */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-black uppercase tracking-widest text-slate-500 flex items-center gap-2">
            <span>🎯 Desempenho do Período</span>
            <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full text-[10px]">
              {selectedMonth === 'ALL' ? `Ano ${selectedYear}` : `${MONTH_NAMES[selectedMonth]} / ${selectedYear}`}
            </span>
          </h3>
          {selectedSeller !== 'ALL' && (
            <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
              Filtrado por: {getSellerName(selectedSeller)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          
          {/* KPI 1: Faturamento Fechado */}
          <div className="bg-gradient-to-br from-emerald-900 to-slate-900 text-white rounded-3xl p-6 shadow-md border border-emerald-800/50 space-y-2 relative overflow-hidden group">
            <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity text-5xl">
              💰
            </div>
            <p className="text-[10px] font-black text-emerald-400 uppercase tracking-widest italic">
              Vendas Fechadas
            </p>
            <p className="text-2xl font-black text-white tracking-tight">
              {formatCurrency(monthKpis.closedValue)}
            </p>
            <div className="pt-2 border-t border-emerald-800/60 flex items-center justify-between text-xs text-emerald-200">
              <span className="font-bold">{monthKpis.closedCount} venda(s) realizada(s)</span>
              <span className="bg-emerald-500/20 px-2 py-0.5 rounded-full text-[10px] font-extrabold text-emerald-300">
                {monthKpis.shareOfTotalYear ? `${monthKpis.shareOfTotalYear.toFixed(1)}%` : 'Fechado'}
              </span>
            </div>
          </div>

          {/* KPI 2: Total Orçado */}
          <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200 space-y-2 relative overflow-hidden group">
            <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity text-5xl">
              📋
            </div>
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">
              Propostas Geradas
            </p>
            <p className="text-2xl font-black text-slate-900 tracking-tight">
              {formatCurrency(monthKpis.totalQuotesValue)}
            </p>
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span className="font-bold">{monthKpis.totalQuotesCount} orçamento(s) criado(s)</span>
            </div>
          </div>

          {/* KPI 3: Taxa de Conversão */}
          <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200 space-y-2 relative overflow-hidden group">
            <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity text-5xl">
              📈
            </div>
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">
              Taxa de Conversão (Win Rate)
            </p>
            <p className="text-2xl font-black text-slate-900 tracking-tight">
              {monthKpis.conversionRate.toFixed(1)}%
            </p>
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span>{monthKpis.closedCount} de {monthKpis.totalQuotesCount} fechados</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                monthKpis.conversionRate >= 30 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
              }`}>
                {monthKpis.conversionRate >= 30 ? 'Boa Taxa' : 'Acompanhar'}
              </span>
            </div>
          </div>

          {/* KPI 4: Ticket Médio */}
          <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200 space-y-2 relative overflow-hidden group">
            <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity text-5xl">
              🏷️
            </div>
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">
              Ticket Médio por Venda
            </p>
            <p className="text-2xl font-black text-slate-900 tracking-tight">
              {formatCurrency(monthKpis.averageTicket)}
            </p>
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span>Média por pedido fechado</span>
            </div>
          </div>

        </div>
      </div>

      {/* CARDS AUXILIARES DO MÊS: EM NEGOCIAÇÃO vs REJEITADOS */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-amber-50/60 border border-amber-200 rounded-3xl p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-amber-100 text-amber-700 rounded-2xl flex items-center justify-center font-bold text-xl">
              ⏳
            </div>
            <div>
              <p className="text-[10px] font-black text-amber-800 uppercase tracking-widest">
                Em Negociação / Abertos no Período
              </p>
              <p className="text-lg font-black text-amber-950">
                {formatCurrency(monthKpis.pendingValue)}
              </p>
            </div>
          </div>
          <div className="text-right">
            <span className="px-3 py-1 bg-amber-100 text-amber-800 font-bold text-xs rounded-xl">
              {monthKpis.pendingCount} proposta(s)
            </span>
          </div>
        </div>

        <div className="bg-red-50/60 border border-red-200 rounded-3xl p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-red-100 text-red-700 rounded-2xl flex items-center justify-center font-bold text-xl">
              ❌
            </div>
            <div>
              <p className="text-[10px] font-black text-red-800 uppercase tracking-widest">
                Orçamentos Perdidos / Rejeitados
              </p>
              <p className="text-lg font-black text-red-950">
                {formatCurrency(monthKpis.rejectedValue)}
              </p>
            </div>
          </div>
          <div className="text-right">
            <span className="px-3 py-1 bg-red-100 text-red-800 font-bold text-xs rounded-xl">
              {monthKpis.rejectedCount} proposta(s)
            </span>
          </div>
        </div>
      </div>

      {/* BLOCO 2: GRÁFICOS VISUAIS (EVOLUÇÃO MENSAL E FUNIL COMERCIAL) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Gráfico de Barras: Evolução Mensal no Ano */}
        <div className="lg:col-span-2 bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight italic">
                Evolução Mensal do Faturamento ({selectedYear})
              </h3>
              <p className="text-xs text-slate-400 font-medium">
                Comparativo de Faturamento Fechado vs Total Orçado mês a mês
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs font-bold">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 bg-emerald-500 rounded-sm"></span>
                <span className="text-slate-600">Fechado</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 bg-slate-300 rounded-sm"></span>
                <span className="text-slate-600">Total Orçado</span>
              </div>
            </div>
          </div>

          <div className="h-72 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyChartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#64748b', fontWeight: 600 }} />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  tickFormatter={(val) => `R$ ${(val / 1000).toFixed(0)}k`}
                />
                <Tooltip
                  formatter={(value: any) => [formatCurrency(Number(value)), '']}
                  labelFormatter={(label) => `Mês: ${label}`}
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#1e293b', borderRadius: '16px', color: '#fff', fontSize: '12px' }}
                  itemStyle={{ color: '#38bdf8' }}
                />
                <Bar dataKey="faturamento" name="Fechado" fill="#10b981" radius={[6, 6, 0, 0]} barSize={16} />
                <Bar dataKey="orcado" name="Total Orçado" fill="#cbd5e1" radius={[6, 6, 0, 0]} barSize={16} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Gráfico de Rosca: Funil por Status do Orçamento */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight italic">
              Status das Propostas
            </h3>
            <p className="text-xs text-slate-400 font-medium">
              Distribuição por estágio comercial do período
            </p>
          </div>

          <div className="h-56 w-full relative">
            {statusPieData.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-slate-400 text-xs italic">
                Nenhum orçamento no período
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusPieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={80}
                    paddingAngle={3}
                    dataKey="count"
                  >
                    {statusPieData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: any, _name: any, props: any) => [
                      `${value} proposta(s) (${formatCurrency(props.payload.totalValue)})`,
                      props.payload.name
                    ]}
                    contentStyle={{ backgroundColor: '#0f172a', borderRadius: '12px', color: '#fff', fontSize: '11px' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Legenda de Status */}
          <div className="space-y-1.5 pt-2 border-t border-slate-100">
            {statusPieData.map((st, idx) => (
              <div key={idx} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: st.color }}></span>
                  <span className="font-medium text-slate-700">{st.name}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900">{st.count}</span>
                  <span className="text-[10px] text-slate-400">({formatCurrency(st.totalValue)})</span>
                </div>
              </div>
            ))}
          </div>
        </div>

      </div>

      {/* BLOCO 3: RESUMO ANUAL ACUMULADO */}
      <div className="bg-slate-100/80 rounded-3xl p-6 border border-slate-200/80 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xl">📅</span>
            <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight italic">
              Visão Acumulada do Ano ({selectedYear})
            </h3>
          </div>
          <span className="text-xs font-bold text-slate-500">
            Acumulado de Jan a Dez
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Faturamento Anual</p>
            <p className="text-xl font-black text-emerald-600 mt-1">{formatCurrency(yearKpis.closedYearValue)}</p>
            <p className="text-[10px] font-bold text-slate-400 mt-0.5">{yearKpis.closedYearCount} vendas no ano</p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Total Orçado no Ano</p>
            <p className="text-xl font-black text-slate-900 mt-1">{formatCurrency(yearKpis.totalYearOrçado)}</p>
            <p className="text-[10px] font-bold text-slate-400 mt-0.5">{yearKpis.totalYearQuotes} propostas no ano</p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Taxa de Conversão Anual</p>
            <p className="text-xl font-black text-slate-900 mt-1">{yearKpis.conversionRateYear.toFixed(1)}%</p>
            <p className="text-[10px] font-bold text-slate-400 mt-0.5">Ticket médio: {formatCurrency(yearKpis.averageTicketYear)}</p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Melhor Mês do Ano</p>
            <p className="text-xl font-black text-indigo-600 mt-1">{yearKpis.bestMonthName}</p>
            <p className="text-[10px] font-bold text-slate-400 mt-0.5">{formatCurrency(yearKpis.bestMonthValue)} em vendas</p>
          </div>
        </div>
      </div>

      {/* BLOCO 4: TABELAS DETALHADAS E RANKINGS */}
      <div className="space-y-4">
        {/* Abas das Tabelas */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-3">
          <div className="flex bg-slate-100 p-1 rounded-2xl border border-slate-200">
            <button
              onClick={() => setActiveAnalysisTab('sellers')}
              className={`px-5 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${
                activeAnalysisTab === 'sellers' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              👥 Vendedores ({sellerPerformance.length})
            </button>
            <button
              onClick={() => setActiveAnalysisTab('materials')}
              className={`px-5 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${
                activeAnalysisTab === 'materials' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              💎 Materiais Mais Vendidos ({materialPerformance.length})
            </button>
            <button
              onClick={() => setActiveAnalysisTab('architects')}
              className={`px-5 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${
                activeAnalysisTab === 'architects' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              📐 Parcerias Arquitetos ({architectPerformance.length})
            </button>
            <button
              onClick={() => setActiveAnalysisTab('recent_quotes')}
              className={`px-5 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${
                activeAnalysisTab === 'recent_quotes' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              📋 Orçamentos do Período ({filteredQuotesMonth.length})
            </button>
          </div>
        </div>

        {/* TABELA 1: DESEMPENHO DOS VENDEDORES */}
        {activeAnalysisTab === 'sellers' && (
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-900 text-slate-200 text-[10px] uppercase tracking-widest font-black">
                    <th className="p-4">Vendedor</th>
                    <th className="p-4 text-center">Propostas Criadas</th>
                    <th className="p-4 text-center">Vendas Fechadas</th>
                    <th className="p-4 text-right">Faturamento Total</th>
                    <th className="p-4 text-center">Taxa Conversão</th>
                    <th className="p-4 text-right">Ticket Médio</th>
                    <th className="p-4 min-w-[140px]">Participação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sellerPerformance.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-12 text-center text-slate-400 font-medium text-sm">
                        Nenhum vendedor registrado no sistema.
                      </td>
                    </tr>
                  ) : (
                    sellerPerformance.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                        <td className="p-4">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 bg-slate-900 text-emerald-400 font-black rounded-full flex items-center justify-center text-xs shadow-xs">
                              {s.name.slice(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <p className="font-bold text-slate-900 text-sm">{s.name}</p>
                              <p className="text-[10px] text-slate-400">{s.email || 'Sem e-mail'}</p>
                            </div>
                          </div>
                        </td>
                        <td className="p-4 text-center font-bold text-slate-700 text-xs">
                          {s.quotesCount} prop. ({formatCurrency(s.quotesTotalValue)})
                        </td>
                        <td className="p-4 text-center font-bold text-emerald-700 text-xs">
                          {s.closedCount} venda(s)
                        </td>
                        <td className="p-4 text-right font-black text-slate-900 text-sm">
                          {formatCurrency(s.closedTotalValue)}
                        </td>
                        <td className="p-4 text-center">
                          <span className={`px-2.5 py-1 rounded-full text-[10px] font-black ${
                            s.conversion >= 30 ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'
                          }`}>
                            {s.conversion.toFixed(1)}%
                          </span>
                        </td>
                        <td className="p-4 text-right font-bold text-slate-800 text-xs">
                          {formatCurrency(s.ticket)}
                        </td>
                        <td className="p-4">
                          <div className="space-y-1">
                            <div className="flex justify-between text-[10px] font-bold text-slate-500">
                              <span>{s.share.toFixed(1)}%</span>
                            </div>
                            <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                              <div
                                className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                                style={{ width: `${Math.min(s.share, 100)}%` }}
                              ></div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TABELA 2: MATERIAIS MAIS VENDIDOS */}
        {activeAnalysisTab === 'materials' && (
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-900 text-slate-200 text-[10px] uppercase tracking-widest font-black">
                    <th className="p-4">Material</th>
                    <th className="p-4">Tipo</th>
                    <th className="p-4 text-center">Qtd. Itens Vendidos</th>
                    <th className="p-4 text-right">Faturamento Total</th>
                    <th className="p-4 min-w-[140px]">Participação nos Materiais</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {materialPerformance.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-12 text-center text-slate-400 font-medium text-sm">
                        Nenhum item de material registrado em vendas fechadas do período.
                      </td>
                    </tr>
                  ) : (
                    materialPerformance.map((m, idx) => (
                      <tr key={m.id || idx} className="hover:bg-slate-50 transition-colors">
                        <td className="p-4 font-bold text-slate-900 text-sm">
                          <span className="text-slate-400 text-xs mr-2">#{idx + 1}</span>
                          {m.name}
                        </td>
                        <td className="p-4 text-xs font-semibold text-slate-600">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px]">
                            {m.type}
                          </span>
                        </td>
                        <td className="p-4 text-center font-bold text-slate-700 text-xs">
                          {m.salesCount} item(ns)
                        </td>
                        <td className="p-4 text-right font-black text-slate-900 text-sm">
                          {formatCurrency(m.totalValue)}
                        </td>
                        <td className="p-4">
                          <div className="space-y-1">
                            <div className="flex justify-between text-[10px] font-bold text-slate-500">
                              <span>{m.share.toFixed(1)}%</span>
                            </div>
                            <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                              <div
                                className="bg-indigo-500 h-full rounded-full transition-all duration-500"
                                style={{ width: `${Math.min(m.share, 100)}%` }}
                              ></div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TABELA 3: PARCERIAS COM ARQUITETOS */}
        {activeAnalysisTab === 'architects' && (
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-900 text-slate-200 text-[10px] uppercase tracking-widest font-black">
                    <th className="p-4">Arquiteto / Parceiro</th>
                    <th className="p-4 text-center">Propostas com Arquiteto</th>
                    <th className="p-4 text-center">Projetos Fechados</th>
                    <th className="p-4 text-right">Faturamento Gerado</th>
                    <th className="p-4 text-right">Comissão Estimada</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {architectPerformance.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-12 text-center text-slate-400 font-medium text-sm">
                        Nenhum projeto vinculado a arquitetos no período selecionado.
                      </td>
                    </tr>
                  ) : (
                    architectPerformance.map(a => (
                      <tr key={a.id} className="hover:bg-slate-50 transition-colors">
                        <td className="p-4 font-bold text-slate-900 text-sm">
                          📐 {a.name}
                        </td>
                        <td className="p-4 text-center font-bold text-slate-600 text-xs">
                          {a.quotesCount}
                        </td>
                        <td className="p-4 text-center font-bold text-emerald-700 text-xs">
                          {a.closedCount} fechado(s)
                        </td>
                        <td className="p-4 text-right font-black text-slate-900 text-sm">
                          {formatCurrency(a.closedTotalValue)}
                        </td>
                        <td className="p-4 text-right font-bold text-amber-700 text-xs">
                          {formatCurrency(a.estimatedCommission)} ({a.commissionRate}%)
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TABELA 4: LISTA DE ORÇAMENTOS DO PERÍODO */}
        {activeAnalysisTab === 'recent_quotes' && (
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-900 text-slate-200 text-[10px] uppercase tracking-widest font-black">
                    <th className="p-4">ID Orçamento</th>
                    <th className="p-4">Cliente</th>
                    <th className="p-4">Vendedor</th>
                    <th className="p-4">Data</th>
                    <th className="p-4 text-center">Status</th>
                    <th className="p-4 text-right">Valor Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredQuotesMonth.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-12 text-center text-slate-400 font-medium text-sm">
                        Nenhum orçamento encontrado no período selecionado.
                      </td>
                    </tr>
                  ) : (
                    filteredQuotesMonth.map(q => (
                      <tr key={q.id} className="hover:bg-slate-50 transition-colors">
                        <td className="p-4 font-mono font-bold text-xs text-slate-700">
                          #{q.id.slice(-6)}
                        </td>
                        <td className="p-4 font-bold text-slate-900 text-sm">
                          {getClientName(q.clientId)}
                        </td>
                        <td className="p-4 text-xs font-semibold text-slate-600">
                          {getSellerName(q.sellerId)}
                        </td>
                        <td className="p-4 text-xs text-slate-500">
                          {formatDate(q.createdAt)}
                        </td>
                        <td className="p-4 text-center">
                          <span
                            className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider text-white"
                            style={{ backgroundColor: STATUS_COLORS[q.status] || '#64748b' }}
                          >
                            {STATUS_LABELS[q.status] || q.status}
                          </span>
                        </td>
                        <td className="p-4 text-right font-black text-slate-900 text-sm">
                          {formatCurrency(q.totalValue)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

      </div>

    </div>
  );
};

export default DashboardComercial;
