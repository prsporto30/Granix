import React, { useState, useEffect, useMemo } from 'react';
import { DataService, STORAGE_KEYS } from '../services/dataService';
import { ProductionTask, ProductionStatus, Quote, User, Material } from '../types';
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

const STATUS_CONFIG: Record<string, { label: string; color: string; badgeBg: string; text: string }> = {
  [ProductionStatus.CLOSED_SALE]: { label: 'Venda Fechada', color: '#64748b', badgeBg: 'bg-slate-100 text-slate-700 border-slate-300', text: 'Venda Fechada' },
  [ProductionStatus.CUTTING]: { label: 'Em Corte', color: '#3b82f6', badgeBg: 'bg-blue-100 text-blue-800 border-blue-300', text: 'Em Corte' },
  [ProductionStatus.PRODUCTION]: { label: 'Em Acabamento', color: '#f59e0b', badgeBg: 'bg-amber-100 text-amber-800 border-amber-300', text: 'Em Acabamento' },
  [ProductionStatus.FINISHED]: { label: 'Pronto p/ Entrega', color: '#10b981', badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-300', text: 'Pronto' },
  [ProductionStatus.PENDING]: { label: 'Pendente', color: '#ef4444', badgeBg: 'bg-red-100 text-red-800 border-red-300', text: 'Pendente' },
  [ProductionStatus.DELIVERY]: { label: 'Em Entrega', color: '#6366f1', badgeBg: 'bg-indigo-100 text-indigo-800 border-indigo-300', text: 'Em Entrega' },
  [ProductionStatus.DELIVERED]: { label: 'Entregue', color: '#059669', badgeBg: 'bg-green-100 text-green-800 border-green-300', text: 'Entregue' },
  [ProductionStatus.ARCHIVED]: { label: 'Arquivado', color: '#475569', badgeBg: 'bg-slate-200 text-slate-800 border-slate-400', text: 'Arquivado' },
};

const DashboardProducao: React.FC = () => {
  const currentDate = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(currentDate.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number | 'ALL'>(currentDate.getMonth());
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [selectedSeller, setSelectedSeller] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [tasks, setTasks] = useState<ProductionTask[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [sellers, setSellers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const [activeTab, setActiveTab] = useState<'active_tasks' | 'materials' | 'sellers' | 'completed'>('active_tasks');

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [fetchedTasks, fetchedQuotes, fetchedMaterials, fetchedUsers] = await Promise.all([
        DataService.getCollection<ProductionTask>(STORAGE_KEYS.PRODUCTION),
        DataService.getCollection<Quote>(STORAGE_KEYS.QUOTES),
        DataService.getCollection<Material>(STORAGE_KEYS.MATERIALS),
        DataService.getCollection<User>(STORAGE_KEYS.USERS)
      ]);

      setTasks(fetchedTasks || []);
      setQuotes(fetchedQuotes || []);
      setMaterials(fetchedMaterials || []);
      setSellers((fetchedUsers || []).filter(u => u.status !== 'inactive'));
    } catch (error) {
      console.error("Erro ao carregar dados do Dashboard de Produção:", error);
    } finally {
      setIsLoading(false);
    }
  };

  // Mapeamento id de orçamento => objeto de orçamento
  const quotesMap = useMemo(() => {
    const map = new Map<string, Quote>();
    quotes.forEach(q => map.set(q.id, q));
    return map;
  }, [quotes]);

  // Função para calcular m² total de um orçamento
  const calculateQuoteArea = (quote?: Quote): number => {
    if (!quote || !quote.environments) return 0;
    let totalArea = 0;
    quote.environments.forEach(env => {
      if (env.items) {
        env.items.forEach(item => {
          totalArea += item.area || 0;
        });
      }
    });
    return totalArea;
  };

  // Obter data de referência do pedido
  const getTaskRefDate = (task: ProductionTask): Date => {
    if (task.updatedAt) {
      const d = new Date(task.updatedAt);
      if (!isNaN(d.getTime())) return d;
    }
    const q = quotesMap.get(task.quoteId);
    if (q && q.createdAt) {
      const d = new Date(q.createdAt);
      if (!isNaN(d.getTime())) return d;
    }
    return new Date();
  };

  // Anos disponíveis
  const availableYears = useMemo(() => {
    const years = new Set<number>();
    years.add(currentDate.getFullYear());
    tasks.forEach(t => {
      const d = getTaskRefDate(t);
      years.add(d.getFullYear());
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [tasks, quotesMap, currentDate]);

  // Filtragem dos pedidos por ano
  const filteredTasksYear = useMemo(() => {
    return tasks.filter(task => {
      const d = getTaskRefDate(task);
      if (d.getFullYear() !== selectedYear) return false;
      if (selectedSeller !== 'ALL' && task.sellerName !== selectedSeller) return false;
      if (selectedStatus !== 'ALL' && task.status !== selectedStatus) return false;
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const clientMatch = task.clientName?.toLowerCase().includes(query);
        const quoteMatch = task.quoteId?.toLowerCase().includes(query);
        const sellerMatch = task.sellerName?.toLowerCase().includes(query);
        if (!clientMatch && !quoteMatch && !sellerMatch) return false;
      }
      return true;
    });
  }, [tasks, selectedYear, selectedSeller, selectedStatus, searchQuery, quotesMap]);

  // Filtragem dos pedidos por mês
  const filteredTasksMonth = useMemo(() => {
    return filteredTasksYear.filter(task => {
      if (selectedMonth === 'ALL') return true;
      const d = getTaskRefDate(task);
      return d.getMonth() === selectedMonth;
    });
  }, [filteredTasksYear, selectedMonth]);

  // Cálculo das Métricas do Mês / Período Selecionado
  const monthKpis = useMemo(() => {
    const totalCount = filteredTasksMonth.length;
    const totalValue = filteredTasksMonth.reduce((acc, t) => acc + (t.totalValue || 0), 0);

    let totalM2 = 0;
    filteredTasksMonth.forEach(t => {
      const q = quotesMap.get(t.quoteId);
      totalM2 += calculateQuoteArea(q);
    });

    // Tarefas ativas (não entregues e não arquivadas)
    const activeTasks = filteredTasksMonth.filter(t => 
      t.status !== ProductionStatus.DELIVERED && t.status !== ProductionStatus.ARCHIVED
    );

    const activeCount = activeTasks.length;
    const activeValue = activeTasks.reduce((acc, t) => acc + (t.totalValue || 0), 0);

    let activeM2 = 0;
    activeTasks.forEach(t => {
      const q = quotesMap.get(t.quoteId);
      activeM2 += calculateQuoteArea(q);
    });

    // Concluídos / Entregues no período
    const completedTasks = filteredTasksMonth.filter(t => 
      t.status === ProductionStatus.FINISHED || 
      t.status === ProductionStatus.DELIVERED || 
      t.status === ProductionStatus.ARCHIVED
    );
    const completedValue = completedTasks.reduce((acc, t) => acc + (t.totalValue || 0), 0);

    // Verificação de Atrasos (Data de Entrega expirada e não entregue)
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const delayedTasks = activeTasks.filter(t => {
      if (!t.deliveryDate) return false;
      const delDate = new Date(t.deliveryDate);
      return !isNaN(delDate.getTime()) && delDate < today;
    });

    const onTimeRate = activeCount > 0 ? ((activeCount - delayedTasks.length) / activeCount) * 100 : 100;

    // Cálculo do Lead Time médio (em dias) para pedidos finalizados
    let totalDays = 0;
    let finishedCountWithDate = 0;
    completedTasks.forEach(t => {
      const start = getTaskRefDate(t);
      const endDateStr = t.dataFinalizacao || t.dataArquivamento || t.updatedAt;
      if (endDateStr) {
        const end = new Date(endDateStr);
        if (!isNaN(start.getTime()) && !isNaN(end.getTime()) && end >= start) {
          const diffDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / (1000 * 3600 * 24)));
          totalDays += diffDays;
          finishedCountWithDate++;
        }
      }
    });

    const averageLeadTimeDays = finishedCountWithDate > 0 ? Math.round(totalDays / finishedCountWithDate) : 0;

    // Taxa de Emissão de OS
    const inFactoryTasks = activeTasks.filter(t => 
      t.status === ProductionStatus.CUTTING || t.status === ProductionStatus.PRODUCTION
    );
    const osEmittedCount = inFactoryTasks.filter(t => t.osCorteEmitidaAt || t.osAcabamentoEmitidaAt).length;
    const osEmittedRate = inFactoryTasks.length > 0 ? (osEmittedCount / inFactoryTasks.length) * 100 : 0;

    return {
      totalCount,
      totalValue,
      totalM2,
      activeCount,
      activeValue,
      activeM2,
      completedValue,
      delayedCount: delayedTasks.length,
      onTimeRate,
      averageLeadTimeDays,
      osEmittedRate
    };
  }, [filteredTasksMonth, quotesMap]);

  // Métricas do Ano Inteiro (Acumulado)
  const yearKpis = useMemo(() => {
    const totalCount = filteredTasksYear.length;
    const totalValue = filteredTasksYear.reduce((acc, t) => acc + (t.totalValue || 0), 0);

    let totalM2 = 0;
    filteredTasksYear.forEach(t => {
      const q = quotesMap.get(t.quoteId);
      totalM2 += calculateQuoteArea(q);
    });

    return { totalCount, totalValue, totalM2 };
  }, [filteredTasksYear, quotesMap]);

  // Evolução Mensal no Ano Selecionado (Gráfico de Barras)
  const monthlyEvolution = useMemo(() => {
    const monthsData = Array.from({ length: 12 }, (_, index) => ({
      monthName: SHORT_MONTH_NAMES[index],
      fullName: MONTH_NAMES[index],
      totalM2: 0,
      totalValue: 0,
      completedCount: 0,
      activeCount: 0
    }));

    filteredTasksYear.forEach(task => {
      const d = getTaskRefDate(task);
      const m = d.getMonth();
      if (m >= 0 && m < 12) {
        const q = quotesMap.get(task.quoteId);
        const m2 = calculateQuoteArea(q);
        monthsData[m].totalM2 += m2;
        monthsData[m].totalValue += (task.totalValue || 0);

        if (task.status === ProductionStatus.FINISHED || task.status === ProductionStatus.DELIVERED || task.status === ProductionStatus.ARCHIVED) {
          monthsData[m].completedCount += 1;
        } else {
          monthsData[m].activeCount += 1;
        }
      }
    });

    return monthsData;
  }, [filteredTasksYear, quotesMap]);

  // Distribuição por Estágio de Produção (Gráfico de Rosca)
  const statusDistribution = useMemo(() => {
    const counts: Record<string, { count: number; value: number; m2: number }> = {};

    Object.keys(STATUS_CONFIG).forEach(statusKey => {
      counts[statusKey] = { count: 0, value: 0, m2: 0 };
    });

    filteredTasksMonth.forEach(t => {
      if (!counts[t.status]) {
        counts[t.status] = { count: 0, value: 0, m2: 0 };
      }
      counts[t.status].count += 1;
      counts[t.status].value += (t.totalValue || 0);
      const q = quotesMap.get(t.quoteId);
      counts[t.status].m2 += calculateQuoteArea(q);
    });

    return Object.entries(counts)
      .map(([statusKey, data]) => ({
        statusKey,
        name: STATUS_CONFIG[statusKey]?.label || statusKey,
        count: data.count,
        value: data.value,
        m2: data.m2,
        color: STATUS_CONFIG[statusKey]?.color || '#94a3b8'
      }))
      .filter(item => item.count > 0);
  }, [filteredTasksMonth, quotesMap]);

  // Análise de Produção por Material (Rocha / Tipo)
  const materialBreakdown = useMemo(() => {
    const matMap = new Map<string, { name: string; type: string; totalM2: number; totalValue: number; count: number }>();

    filteredTasksMonth.forEach(task => {
      const q = quotesMap.get(task.quoteId);
      if (q && q.environments) {
        q.environments.forEach(env => {
          if (env.items) {
            env.items.forEach(item => {
              if (item.materialId && item.area) {
                const mat = materials.find(m => m.id === item.materialId);
                const matName = mat ? mat.name : 'Material Geral / Outros';
                const matType = mat ? mat.type : 'Rocha';

                const existing = matMap.get(matName) || {
                  name: matName,
                  type: matType,
                  totalM2: 0,
                  totalValue: 0,
                  count: 0
                };

                existing.totalM2 += item.area;
                existing.totalValue += (item.finalPrice || (item.area * (mat?.costPerM2 || 0)));
                existing.count += 1;

                matMap.set(matName, existing);
              }
            });
          }
        });
      }
    });

    return Array.from(matMap.values()).sort((a, b) => b.totalM2 - a.totalM2);
  }, [filteredTasksMonth, quotesMap, materials]);

  // Análise por Vendedor
  const sellerBreakdown = useMemo(() => {
    const sellerMap = new Map<string, { sellerName: string; totalM2: number; totalValue: number; activeTasks: number; completedTasks: number }>();

    filteredTasksMonth.forEach(task => {
      const name = task.sellerName || 'Não Identificado';
      const q = quotesMap.get(task.quoteId);
      const m2 = calculateQuoteArea(q);

      const existing = sellerMap.get(name) || {
        sellerName: name,
        totalM2: 0,
        totalValue: 0,
        activeTasks: 0,
        completedTasks: 0
      };

      existing.totalM2 += m2;
      existing.totalValue += (task.totalValue || 0);

      if (task.status === ProductionStatus.FINISHED || task.status === ProductionStatus.DELIVERED || task.status === ProductionStatus.ARCHIVED) {
        existing.completedTasks += 1;
      } else {
        existing.activeTasks += 1;
      }

      sellerMap.set(name, existing);
    });

    return Array.from(sellerMap.values()).sort((a, b) => b.totalM2 - a.totalM2);
  }, [filteredTasksMonth, quotesMap]);

  // Lista de Pedidos Ativos na Fábrica para a Tabela Detalhada
  const activeTasksList = useMemo(() => {
    return filteredTasksMonth.filter(t => 
      t.status !== ProductionStatus.DELIVERED && t.status !== ProductionStatus.ARCHIVED
    );
  }, [filteredTasksMonth]);

  // Lista de Pedidos Concluídos no Período
  const completedTasksList = useMemo(() => {
    return filteredTasksMonth.filter(t => 
      t.status === ProductionStatus.FINISHED || 
      t.status === ProductionStatus.DELIVERED || 
      t.status === ProductionStatus.ARCHIVED
    );
  }, [filteredTasksMonth]);

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <div className="w-12 h-12 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mb-4"></div>
        <p className="text-slate-500 font-bold uppercase tracking-widest text-xs">Carregando Indicadores de Produção...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-12">
      {/* SEÇÃO SUPERIOR: TÍTULO E FILTROS TÁTICOS */}
      <div className="bg-slate-900 text-white rounded-2xl p-6 shadow-xl border border-slate-800">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6">
          <div>
            <div className="flex items-center space-x-3">
              <span className="p-2 bg-emerald-500/20 text-emerald-400 rounded-xl border border-emerald-500/30">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                </svg>
              </span>
              <div>
                <h2 className="text-2xl font-black tracking-tight uppercase italic text-white">
                  Dashboard de Produção
                </h2>
                <p className="text-xs text-slate-400 font-semibold uppercase tracking-widest mt-0.5">
                  Monitoramento de Chão de Fábrica, Capacidade e Prazos Granix
                </p>
              </div>
            </div>
          </div>

          {/* CONTROLES DE FILTRO (ANO, MÊS, VENDEDOR, STATUS) */}
          <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
            {/* Filtro de Ano */}
            <div>
              <label className="block text-[9px] font-extrabold uppercase tracking-widest text-slate-400 mb-1">Ano</label>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="bg-slate-800 text-white text-xs font-bold rounded-xl px-3 py-2 border border-slate-700 focus:outline-none focus:border-emerald-500 cursor-pointer"
              >
                {availableYears.map(year => (
                  <option key={year} value={year}>{year}</option>
                ))}
              </select>
            </div>

            {/* Filtro de Mês */}
            <div>
              <label className="block text-[9px] font-extrabold uppercase tracking-widest text-slate-400 mb-1">Período</label>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
                className="bg-slate-800 text-white text-xs font-bold rounded-xl px-3 py-2 border border-slate-700 focus:outline-none focus:border-emerald-500 cursor-pointer"
              >
                <option value="ALL">Ano Inteiro (Acumulado)</option>
                {MONTH_NAMES.map((month, idx) => (
                  <option key={idx} value={idx}>{month}</option>
                ))}
              </select>
            </div>

            {/* Filtro por Estágio */}
            <div>
              <label className="block text-[9px] font-extrabold uppercase tracking-widest text-slate-400 mb-1">Estágio</label>
              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="bg-slate-800 text-white text-xs font-bold rounded-xl px-3 py-2 border border-slate-700 focus:outline-none focus:border-emerald-500 cursor-pointer max-w-[140px]"
              >
                <option value="ALL">Todos os Estágios</option>
                {Object.entries(STATUS_CONFIG).map(([key, config]) => (
                  <option key={key} value={key}>{config.label}</option>
                ))}
              </select>
            </div>

            {/* Filtro de Vendedor */}
            <div>
              <label className="block text-[9px] font-extrabold uppercase tracking-widest text-slate-400 mb-1">Vendedor</label>
              <select
                value={selectedSeller}
                onChange={(e) => setSelectedSeller(e.target.value)}
                className="bg-slate-800 text-white text-xs font-bold rounded-xl px-3 py-2 border border-slate-700 focus:outline-none focus:border-emerald-500 cursor-pointer max-w-[140px]"
              >
                <option value="ALL">Todos Vendedores</option>
                {sellers.map(s => (
                  <option key={s.id} value={s.name}>{s.name}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* BUSCA RÁPIDA POR TEXTO */}
        <div className="mt-4 pt-4 border-t border-slate-800/80 flex items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <svg className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              placeholder="Buscar por Cliente, Nº Orçamento ou Vendedor..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-950/80 text-white text-xs rounded-xl pl-9 pr-3 py-2 border border-slate-800 focus:outline-none focus:border-emerald-500"
            />
          </div>
          <div className="text-[11px] text-slate-400 font-semibold">
            Exibindo <span className="text-emerald-400 font-bold">{filteredTasksMonth.length}</span> pedidos no período selecionado
          </div>
        </div>
      </div>

      {/* PAINEL DE CARDS KPI (VISÃO DO MÊS x ACUMULADO) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-5">
        {/* CARD 1: VOLUME DE PRODUÇÃO (M²) */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm relative overflow-hidden group hover:shadow-md transition-all">
          <div className="absolute top-0 right-0 w-2 h-full bg-blue-500"></div>
          <div className="flex justify-between items-start">
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Volume em M²</span>
            <span className="p-2 bg-blue-50 text-blue-600 rounded-xl">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s-8-1.79-8-4" />
              </svg>
            </span>
          </div>
          <div className="mt-3">
            <div className="text-3xl font-black text-slate-900 tracking-tight">
              {monthKpis.totalM2.toFixed(1)} <span className="text-sm font-semibold text-slate-500">m²</span>
            </div>
            <p className="text-xs text-slate-500 font-medium mt-1">
              Ativo na fábrica: <strong className="text-blue-700 font-bold">{monthKpis.activeM2.toFixed(1)} m²</strong>
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-500 font-semibold">
            <span>Acumulado no Ano:</span>
            <span className="font-bold text-slate-800">{yearKpis.totalM2.toFixed(1)} m²</span>
          </div>
        </div>

        {/* CARD 2: VALOR TOTAL EM PRODUÇÃO (R$) */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm relative overflow-hidden group hover:shadow-md transition-all">
          <div className="absolute top-0 right-0 w-2 h-full bg-emerald-500"></div>
          <div className="flex justify-between items-start">
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Valor em Produção</span>
            <span className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </span>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-slate-900 tracking-tight">
              {formatCurrency(monthKpis.totalValue)}
            </div>
            <p className="text-xs text-slate-500 font-medium mt-1">
              Fila Ativa: <strong className="text-emerald-700 font-bold">{formatCurrency(monthKpis.activeValue)}</strong>
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-500 font-semibold">
            <span>Acumulado no Ano:</span>
            <span className="font-bold text-slate-800">{formatCurrency(yearKpis.totalValue)}</span>
          </div>
        </div>

        {/* CARD 3: FILA DE PRODUÇÃO ATIVA */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm relative overflow-hidden group hover:shadow-md transition-all">
          <div className="absolute top-0 right-0 w-2 h-full bg-amber-500"></div>
          <div className="flex justify-between items-start">
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Fila na Fábrica</span>
            <span className="p-2 bg-amber-50 text-amber-600 rounded-xl">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
            </span>
          </div>
          <div className="mt-3">
            <div className="text-3xl font-black text-slate-900 tracking-tight">
              {monthKpis.activeCount} <span className="text-sm font-semibold text-slate-500">pedidos</span>
            </div>
            <p className="text-xs text-slate-500 font-medium mt-1">
              Total processados no mês: <strong className="text-slate-800 font-bold">{monthKpis.totalCount}</strong>
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-500 font-semibold">
            <span>OS Embaladas/Emissões:</span>
            <span className="font-bold text-slate-800">{monthKpis.osEmittedRate.toFixed(0)}% com OS</span>
          </div>
        </div>

        {/* CARD 4: PONTUALIDADE & ATRASOS (SLA) */}
        <div className={`bg-white rounded-2xl p-5 border shadow-sm relative overflow-hidden group hover:shadow-md transition-all ${
          monthKpis.delayedCount > 0 ? 'border-red-300' : 'border-slate-200'
        }`}>
          <div className={`absolute top-0 right-0 w-2 h-full ${
            monthKpis.delayedCount > 0 ? 'bg-red-500' : 'bg-emerald-500'
          }`}></div>
          <div className="flex justify-between items-start">
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Pontualidade SLA</span>
            <span className={`p-2 rounded-xl ${
              monthKpis.delayedCount > 0 ? 'bg-red-50 text-red-600' : 'bg-emerald-50 text-emerald-600'
            }`}>
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </span>
          </div>
          <div className="mt-3">
            <div className="text-3xl font-black text-slate-900 tracking-tight">
              {monthKpis.onTimeRate.toFixed(0)}%
            </div>
            <p className="text-xs text-slate-500 font-medium mt-1">
              {monthKpis.delayedCount > 0 ? (
                <span className="text-red-600 font-bold flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse"></span>
                  {monthKpis.delayedCount} pedido(s) em atraso
                </span>
              ) : (
                <span className="text-emerald-600 font-bold">100% dos pedidos no prazo</span>
              )}
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-500 font-semibold">
            <span>Status da Operação:</span>
            <span className={`font-bold ${monthKpis.delayedCount > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
              {monthKpis.delayedCount > 0 ? 'Requer Atenção' : 'Operação Normal'}
            </span>
          </div>
        </div>

        {/* CARD 5: TEMPO MÉDIO DE CICLO (LEAD TIME) */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm relative overflow-hidden group hover:shadow-md transition-all">
          <div className="absolute top-0 right-0 w-2 h-full bg-indigo-500"></div>
          <div className="flex justify-between items-start">
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Tempo Médio Ciclo</span>
            <span className="p-2 bg-indigo-50 text-indigo-600 rounded-xl">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </span>
          </div>
          <div className="mt-3">
            <div className="text-3xl font-black text-slate-900 tracking-tight">
              {monthKpis.averageLeadTimeDays} <span className="text-sm font-semibold text-slate-500">dias</span>
            </div>
            <p className="text-xs text-slate-500 font-medium mt-1">
              Média do pedido à entrega
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-500 font-semibold">
            <span>Concluídos no período:</span>
            <span className="font-bold text-slate-800">{formatCurrency(monthKpis.completedValue)}</span>
          </div>
        </div>
      </div>

      {/* SEÇÃO DE GRÁFICOS VISUAIS E ANÁLISE COMPARATIVA */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* GRÁFICO 1: EVOLUÇÃO MENSAL DA PRODUÇÃO (M² E VALOR) */}
        <div className="lg:col-span-8 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
            <div>
              <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight">
                Evolução Mensal de Produção - {selectedYear}
              </h3>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                Volume processado em M² e valor total das ordens por mês
              </p>
            </div>
            <div className="flex items-center space-x-4 text-xs font-bold">
              <div className="flex items-center space-x-1.5">
                <div className="w-3 h-3 bg-blue-500 rounded-sm"></div>
                <span className="text-slate-600">Volume (m²)</span>
              </div>
              <div className="flex items-center space-x-1.5">
                <div className="w-3 h-3 bg-emerald-500 rounded-sm"></div>
                <span className="text-slate-600">Valor (R$)</span>
              </div>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyEvolution} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="monthName" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis yAxisId="left" orientation="left" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#3b82f6' }} />
                <YAxis yAxisId="right" orientation="right" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#10b981' }} tickFormatter={(val) => `R$ ${(val / 1000).toFixed(0)}k`} />
                <Tooltip
                  formatter={(value: any, name: any) => [
                    name === 'totalM2' ? `${Number(value).toFixed(1)} m²` : formatCurrency(Number(value)),
                    name === 'totalM2' ? 'Volume em M²' : 'Valor Total (R$)'
                  ]}
                  contentStyle={{ backgroundColor: '#0f172a', borderRadius: '12px', border: 'none', color: '#fff', fontSize: '12px' }}
                />
                <Bar yAxisId="left" dataKey="totalM2" fill="#3b82f6" radius={[6, 6, 0, 0]} maxBarSize={32} />
                <Bar yAxisId="right" dataKey="totalValue" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* GRÁFICO 2: DISTRIBUIÇÃO POR ESTÁGIO DA FÁBRICA (DONUT CHART) */}
        <div className="lg:col-span-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col">
          <div>
            <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight">
              Status da Fila de Produção
            </h3>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              Distribuição dos pedidos por estágio no período
            </p>
          </div>

          <div className="flex-1 flex items-center justify-center my-4 h-56">
            {statusDistribution.length === 0 ? (
              <div className="text-slate-400 text-xs font-semibold">Nenhum pedido no período</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusDistribution}
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={85}
                    paddingAngle={3}
                    dataKey="count"
                  >
                    {statusDistribution.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: any, _name: any, props: any) => [
                      `${value} pedido(s) (${props.payload.m2.toFixed(1)} m² - ${formatCurrency(props.payload.value)})`,
                      props.payload.name
                    ]}
                    contentStyle={{ backgroundColor: '#0f172a', borderRadius: '12px', border: 'none', color: '#fff', fontSize: '12px' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-100 max-h-40 overflow-y-auto no-scrollbar">
            {statusDistribution.map(item => (
              <div key={item.statusKey} className="flex items-center justify-between text-xs">
                <div className="flex items-center space-x-2">
                  <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: item.color }}></div>
                  <span className="font-bold text-slate-700 truncate">{item.name}</span>
                </div>
                <div className="font-extrabold text-slate-900">
                  {item.count} <span className="text-[10px] text-slate-400 font-normal">({item.m2.toFixed(1)} m²)</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* SEÇÃO DE TABELAS E DETALHAMENTO DE APOIO À GESTÃO */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {/* ABAS DE NAVEGAÇÃO DA TABELA */}
        <div className="bg-slate-100 p-2 border-b border-slate-200 flex flex-wrap gap-2">
          <button
            onClick={() => setActiveTab('active_tasks')}
            className={`px-4 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider transition-all ${
              activeTab === 'active_tasks'
                ? 'bg-slate-900 text-white shadow-md'
                : 'text-slate-600 hover:bg-slate-200 hover:text-slate-900'
            }`}
          >
            📋 Fila Ativa na Fábrica ({activeTasksList.length})
          </button>

          <button
            onClick={() => setActiveTab('materials')}
            className={`px-4 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider transition-all ${
              activeTab === 'materials'
                ? 'bg-slate-900 text-white shadow-md'
                : 'text-slate-600 hover:bg-slate-200 hover:text-slate-900'
            }`}
          >
            🪨 M² por Matéria-Prima ({materialBreakdown.length})
          </button>

          <button
            onClick={() => setActiveTab('sellers')}
            className={`px-4 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider transition-all ${
              activeTab === 'sellers'
                ? 'bg-slate-900 text-white shadow-md'
                : 'text-slate-600 hover:bg-slate-200 hover:text-slate-900'
            }`}
          >
            👔 Demanda por Vendedor ({sellerBreakdown.length})
          </button>

          <button
            onClick={() => setActiveTab('completed')}
            className={`px-4 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider transition-all ${
              activeTab === 'completed'
                ? 'bg-slate-900 text-white shadow-md'
                : 'text-slate-600 hover:bg-slate-200 hover:text-slate-900'
            }`}
          >
            ✅ Concluídos & Entregues ({completedTasksList.length})
          </button>
        </div>

        {/* ABA 1: FILA ATIVA NA FÁBRICA */}
        {activeTab === 'active_tasks' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase text-slate-500 tracking-wider">
                  <th className="p-4">Cliente / Pedido</th>
                  <th className="p-4">Vendedor</th>
                  <th className="p-4">Estágio Atual</th>
                  <th className="p-4 text-center">Ordens de Serviço</th>
                  <th className="p-4 text-right">Volume (m²)</th>
                  <th className="p-4 text-right">Valor Total</th>
                  <th className="p-4 text-center">Prazo de Entrega</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
                {activeTasksList.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-400">
                      Nenhum pedido ativo na fábrica com os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  activeTasksList.map((t) => {
                    const q = quotesMap.get(t.quoteId);
                    const m2 = calculateQuoteArea(q);
                    const statusCfg = STATUS_CONFIG[t.status] || STATUS_CONFIG[ProductionStatus.CLOSED_SALE];
                    const isDelayed = t.deliveryDate && new Date(t.deliveryDate) < new Date() && t.status !== ProductionStatus.FINISHED;

                    return (
                      <tr key={t.id} className="hover:bg-slate-50 transition-colors">
                        <td className="p-4">
                          <div className="font-bold text-slate-900">{t.clientName}</div>
                          <div className="text-[10px] text-slate-400 font-mono">Orçamento #{t.quoteId.slice(0, 8)}</div>
                        </td>
                        <td className="p-4 text-slate-600">{t.sellerName || 'N/A'}</td>
                        <td className="p-4">
                          <span className={`inline-block px-3 py-1 rounded-full text-[10px] font-black border ${statusCfg.badgeBg}`}>
                            {statusCfg.label}
                          </span>
                        </td>
                        <td className="p-4 text-center">
                          <div className="flex items-center justify-center space-x-2 text-[10px]">
                            <span className={`px-2 py-0.5 rounded font-bold ${t.osCorteEmitidaAt ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-400'}`}>
                              OS Corte
                            </span>
                            <span className={`px-2 py-0.5 rounded font-bold ${t.osAcabamentoEmitidaAt ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-400'}`}>
                              OS Acab
                            </span>
                          </div>
                        </td>
                        <td className="p-4 text-right font-bold text-slate-900">{m2.toFixed(1)} m²</td>
                        <td className="p-4 text-right font-bold text-slate-900">{formatCurrency(t.totalValue)}</td>
                        <td className="p-4 text-center">
                          {t.deliveryDate ? (
                            <span className={`inline-block px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                              isDelayed ? 'bg-red-100 text-red-700 border border-red-200' : 'bg-slate-100 text-slate-700'
                            }`}>
                              {new Date(t.deliveryDate).toLocaleDateString('pt-BR')}
                              {isDelayed && <span className="block text-[9px] text-red-600 font-black uppercase">Atrasado</span>}
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[10px]">A definir</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* ABA 2: M² POR MATÉRIA-PRIMA */}
        {activeTab === 'materials' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase text-slate-500 tracking-wider">
                  <th className="p-4">Material / Rocha</th>
                  <th className="p-4">Categoria</th>
                  <th className="p-4 text-right">Volume (m²)</th>
                  <th className="p-4 text-right">Participação %</th>
                  <th className="p-4 text-right">Valor Estimado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
                {materialBreakdown.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-400">
                      Nenhum dado de material registrado para o período.
                    </td>
                  </tr>
                ) : (
                  materialBreakdown.map((mat) => {
                    const sharePercent = monthKpis.totalM2 > 0 ? (mat.totalM2 / monthKpis.totalM2) * 100 : 0;
                    return (
                      <tr key={mat.name} className="hover:bg-slate-50 transition-colors">
                        <td className="p-4 font-bold text-slate-900">{mat.name}</td>
                        <td className="p-4 text-slate-600">{mat.type}</td>
                        <td className="p-4 text-right font-black text-blue-600">{mat.totalM2.toFixed(1)} m²</td>
                        <td className="p-4 text-right">
                          <div className="flex items-center justify-end space-x-2">
                            <div className="w-16 bg-slate-100 h-2 rounded-full overflow-hidden">
                              <div className="bg-blue-500 h-full rounded-full" style={{ width: `${Math.min(100, sharePercent)}%` }}></div>
                            </div>
                            <span className="font-bold text-slate-700">{sharePercent.toFixed(1)}%</span>
                          </div>
                        </td>
                        <td className="p-4 text-right font-bold text-slate-900">{formatCurrency(mat.totalValue)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* ABA 3: DEMANDA POR VENDEDOR */}
        {activeTab === 'sellers' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase text-slate-500 tracking-wider">
                  <th className="p-4">Vendedor</th>
                  <th className="p-4 text-center">Pedidos Ativos</th>
                  <th className="p-4 text-center">Pedidos Concluídos</th>
                  <th className="p-4 text-right">Volume (m²)</th>
                  <th className="p-4 text-right">Valor Produzido</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
                {sellerBreakdown.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-400">
                      Nenhum dado por vendedor registrado no período.
                    </td>
                  </tr>
                ) : (
                  sellerBreakdown.map((s) => (
                    <tr key={s.sellerName} className="hover:bg-slate-50 transition-colors">
                      <td className="p-4 font-bold text-slate-900">{s.sellerName}</td>
                      <td className="p-4 text-center font-bold text-amber-600">{s.activeTasks}</td>
                      <td className="p-4 text-center font-bold text-emerald-600">{s.completedTasks}</td>
                      <td className="p-4 text-right font-black text-slate-900">{s.totalM2.toFixed(1)} m²</td>
                      <td className="p-4 text-right font-bold text-slate-900">{formatCurrency(s.totalValue)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* ABA 4: HISTÓRICO DE CONCLUÍDOS */}
        {activeTab === 'completed' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase text-slate-500 tracking-wider">
                  <th className="p-4">Cliente / Pedido</th>
                  <th className="p-4">Vendedor</th>
                  <th className="p-4">Status Final</th>
                  <th className="p-4 text-right">Volume (m²)</th>
                  <th className="p-4 text-right">Valor Final</th>
                  <th className="p-4 text-center">Data de Conclusão</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
                {completedTasksList.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-400">
                      Nenhum pedido concluído/entregue no período.
                    </td>
                  </tr>
                ) : (
                  completedTasksList.map((t) => {
                    const q = quotesMap.get(t.quoteId);
                    const m2 = calculateQuoteArea(q);
                    const endDateStr = t.dataFinalizacao || t.dataArquivamento || t.updatedAt;

                    return (
                      <tr key={t.id} className="hover:bg-slate-50 transition-colors">
                        <td className="p-4">
                          <div className="font-bold text-slate-900">{t.clientName}</div>
                          <div className="text-[10px] text-slate-400 font-mono">Orçamento #{t.quoteId.slice(0, 8)}</div>
                        </td>
                        <td className="p-4 text-slate-600">{t.sellerName || 'N/A'}</td>
                        <td className="p-4">
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
                            {STATUS_CONFIG[t.status]?.label || t.status}
                          </span>
                        </td>
                        <td className="p-4 text-right font-bold text-slate-900">{m2.toFixed(1)} m²</td>
                        <td className="p-4 text-right font-bold text-slate-900">{formatCurrency(t.totalValue)}</td>
                        <td className="p-4 text-center text-slate-600">
                          {endDateStr ? new Date(endDateStr).toLocaleDateString('pt-BR') : 'Sem data'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default DashboardProducao;
