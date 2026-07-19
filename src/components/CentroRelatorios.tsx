import React, { useState, useEffect, useMemo } from 'react';
import { DataService, STORAGE_KEYS } from '../services/dataService';
import { Quote, QuoteStatus, Client, User, ProductionTask, ProductionStatus, Material } from '../types';
import { formatCurrency } from '../utils/currency';
import QuotePreview from './QuotePreview';

type ReportCategory = 'COMERCIAL' | 'INDUSTRIAL' | 'LOGÍSTICA';

interface ReportOption {
  id: string;
  title: string;
  category: ReportCategory;
}

const reportOptions: ReportOption[] = [
  // COMERCIAL
  { id: 'comercial_abertos', title: 'Orçamentos em Aberto', category: 'COMERCIAL' },
  { id: 'comercial_vendedor', title: 'Orçamentos por Vendedor', category: 'COMERCIAL' },
  
  // INDUSTRIAL
  { id: 'ind_corte', title: 'Ordens de Corte (Mapa Diário)', category: 'INDUSTRIAL' },
  { id: 'ind_acabamento', title: 'Ordens de Acabamento', category: 'INDUSTRIAL' },
  
  // LOGÍSTICA
  { id: 'log_entregues', title: 'Vendas Entregues', category: 'LOGÍSTICA' },
  { id: 'log_consumo_materiais', title: '📊 Histórico de Consumo e Compra de Materiais', category: 'LOGÍSTICA' },
];

const CentroRelatorios: React.FC = () => {
  const [selectedReport, setSelectedReport] = useState<ReportOption | null>(null);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [productionTasks, setProductionTasks] = useState<ProductionTask[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [viewingQuote, setViewingQuote] = useState<Quote | null>(null);

  const getTaskQuote = (quoteId: string) => quotes.find(q => q.id === quoteId);

  const getTaskMaterials = (quote: Quote | undefined) => {
    if (!quote) return '---';
    const materialNames = new Set<string>();
    quote.environments?.forEach(env => {
      env.items?.forEach(item => {
        const material = materials.find(m => m.id === item.materialId);
        if (material) materialNames.add(material.name);
      });
    });
    return Array.from(materialNames).join(', ') || '---';
  };

  const getTaskPieceCount = (quote: Quote | undefined) => {
    if (!quote) return 0;
    let count = 0;
    quote.environments?.forEach(env => {
      env.items?.forEach(item => {
        count += (item.pieces?.length || 0);
      });
    });
    return count;
  };

  const getTaskFinishes = (quote: Quote | undefined) => {
    if (!quote) return '---';
    const finishDetails = new Set<string>();
    quote.environments?.forEach(env => {
      env.finishes?.forEach(f => {
        finishDetails.add(f.description);
      });
      // Also check items for specific notes that might be relevant for finishing
      env.items?.forEach(item => {
        if (item.description.toLowerCase().includes('acabamento') || item.description.toLowerCase().includes('borda')) {
          finishDetails.add(item.description);
        }
      });
    });
    return Array.from(finishDetails).join(' | ') || 'Acabamento Padrão';
  };

  const getMaterialsForQuote = (quoteId: string) => {
    const quote = quotes.find(q => q.id === quoteId);
    if (!quote) return 'N/A';
    
    const materialIds = new Set<string>();
    quote.environments?.forEach(env => {
      env.items?.forEach(item => {
        if (item.materialId) materialIds.add(item.materialId);
      });
    });

    const materialNames = Array.from(materialIds).map(id => {
      const mat = materials.find(m => m.id === id);
      return mat ? mat.name : 'Desconhecido';
    });

    return materialNames.length > 0 ? materialNames.join(', ') : 'N/A';
  };

  useEffect(() => {
    if (selectedReport) {
      fetchData();
    }
  }, [selectedReport]);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const fetchedQuotes = await DataService.getCollection<Quote>(STORAGE_KEYS.QUOTES);
      const fetchedClients = await DataService.getCollection<Client>(STORAGE_KEYS.CLIENTS);
      const fetchedUsers = await DataService.getCollection<User>(STORAGE_KEYS.USERS);
      const fetchedTasks = await DataService.getCollection<ProductionTask>(STORAGE_KEYS.PRODUCTION);
      const fetchedMaterials = await DataService.getCollection<Material>(STORAGE_KEYS.MATERIALS);
      
      setQuotes(fetchedQuotes);
      setClients(fetchedClients);
      setUsers(fetchedUsers);
      setProductionTasks(fetchedTasks);
      setMaterials(fetchedMaterials);
    } catch (error) {
      console.error("Erro ao buscar dados para o relatório:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const openQuotes = useMemo(() => {
    if (selectedReport?.id !== 'comercial_abertos') return [];
    
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    return (quotes || []).filter(q => {
      const isStatusValid = q.status === QuoteStatus.DRAFT || q.status === QuoteStatus.PENDING || q.status === QuoteStatus.APPROVED;
      const isRecent = new Date(q.createdAt) >= thirtyDaysAgo;
      return isStatusValid && isRecent;
    }).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [quotes, selectedReport]);

  const totalOpenQuotes = useMemo(() => {
    return openQuotes.reduce((acc, q) => acc + q.totalValue, 0);
  }, [openQuotes]);

  // Retorna a data de entrega e se ela é aproximada (não vem do campo de finalização da tarefa),
  // ou null quando não há nenhum sinal de entrega confiável (não usa createdAt do orçamento como
  // substituto, pois isso pode classificar a venda no mês errado).
  const getDeliveryInfo = (quote: Quote): { date: Date; isApproximate: boolean } | null => {
    const task = (productionTasks || []).find(t => t.quoteId === quote.id);
    if (!task) return null;
    if (task.dataFinalizacao) return { date: new Date(task.dataFinalizacao), isApproximate: false };
    if (task.updatedAt) return { date: new Date(task.updatedAt), isApproximate: true };
    return null;
  };

  const deliveredSales = useMemo(() => {
    if (selectedReport?.id !== 'log_entregues') return [];

    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    return (quotes || [])
      .filter(q => q.status === QuoteStatus.ARCHIVED)
      .map(q => ({ quote: q, delivery: getDeliveryInfo(q) }))
      .filter((item): item is { quote: Quote; delivery: { date: Date; isApproximate: boolean } } =>
        !!item.delivery &&
        item.delivery.date.getMonth() === currentMonth &&
        item.delivery.date.getFullYear() === currentYear
      )
      .map(({ quote, delivery }) => ({
        quote,
        deliveryDate: delivery.date,
        isApproximate: delivery.isApproximate
      }))
      .sort((a, b) => b.deliveryDate.getTime() - a.deliveryDate.getTime());
  }, [quotes, productionTasks, selectedReport]);

  const totalDeliveredSales = useMemo(() => {
    return deliveredSales.reduce((acc, item) => acc + item.quote.totalValue, 0);
  }, [deliveredSales]);

  const sellerStats = useMemo(() => {
    if (selectedReport?.id !== 'comercial_vendedor') return [];

    const statsMap = new Map<string, {
      sellerName: string;
      totalQuotes: number;
      closedQuotes: number;
      totalBudgetedValue: number;
      totalClosedValue: number;
    }>();

    (quotes || []).forEach(q => {
      const sellerId = q.sellerId || 'unknown';
      if (!statsMap.has(sellerId)) {
        const seller = (users || []).find(u => u.id === sellerId);
        statsMap.set(sellerId, {
          sellerName: seller?.name || 'Sistema / Desconhecido',
          totalQuotes: 0,
          closedQuotes: 0,
          totalBudgetedValue: 0,
          totalClosedValue: 0,
        });
      }

      const stat = statsMap.get(sellerId)!;
      stat.totalQuotes += 1;
      stat.totalBudgetedValue += q.totalValue;

      if (q.status === QuoteStatus.CLOSED || q.status === QuoteStatus.ARCHIVED) {
        stat.closedQuotes += 1;
        stat.totalClosedValue += q.totalValue;
      }
    });

    return Array.from(statsMap.values()).map(stat => ({
      ...stat,
      conversionRate: stat.totalQuotes > 0 ? (stat.closedQuotes / stat.totalQuotes) * 100 : 0
    })).sort((a, b) => b.totalClosedValue - a.totalClosedValue);
  }, [quotes, users, selectedReport]);

  const storeTotals = useMemo(() => {
    return sellerStats.reduce((acc, curr) => {
      acc.totalQuotes += curr.totalQuotes;
      acc.closedQuotes += curr.closedQuotes;
      acc.totalBudgetedValue += curr.totalBudgetedValue;
      acc.totalClosedValue += curr.totalClosedValue;
      return acc;
    }, { totalQuotes: 0, closedQuotes: 0, totalBudgetedValue: 0, totalClosedValue: 0 });
  }, [sellerStats]);

  const historyQuotes = useMemo(() => {
    if (selectedReport?.id !== 'historico_registros') return [];

    let filtered = (quotes || []).filter(q => q.status === QuoteStatus.ARCHIVED || q.status === QuoteStatus.REJECTED);

    if (searchTerm) {
      const lowerTerm = searchTerm.toLowerCase();
      filtered = filtered.filter(q => {
        const client = (clients || []).find(c => c.id === q.clientId);
        const clientName = client?.name.toLowerCase() || '';
        const quoteId = q.id.toLowerCase();
        return clientName.includes(lowerTerm) || quoteId.includes(lowerTerm);
      });
    }

    return filtered.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [quotes, clients, searchTerm, selectedReport]);

  const materialConsumption = useMemo(() => {
    if (selectedReport?.id !== 'log_consumo_materiais') return [];

    const materialStats = new Map<string, { 
      name: string, 
      frequency: number, 
      totalArea: number, 
      totalValue: number,
      ticketAverage: number,
      giroStatus: string 
    }>();

    const closedQuotes = (quotes || []).filter(q => q.status === QuoteStatus.CLOSED || q.status === QuoteStatus.ARCHIVED);

    closedQuotes.forEach(quote => {
      const quoteMaterials = new Set<string>();
      
      quote.environments?.forEach(env => {
        env.items?.forEach(item => {
          const material = materials.find(m => m.id === item.materialId);
          if (material) {
            const materialName = material.name;
            quoteMaterials.add(materialName);
            
            if (!materialStats.has(materialName)) {
              materialStats.set(materialName, {
                name: materialName,
                frequency: 0,
                totalArea: 0,
                totalValue: 0,
                ticketAverage: 0,
                giroStatus: ''
              });
            }
            
            const stats = materialStats.get(materialName)!;
            stats.totalArea += (item.area || 0);
          }
        });
      });
      
      quoteMaterials.forEach(matName => {
        const stats = materialStats.get(matName)!;
        stats.frequency += 1;
        stats.totalValue += (quote.totalValue || 0);
      });
    });

    return Array.from(materialStats.values()).map(stats => {
      const ticketAverage = stats.frequency > 0 ? stats.totalValue / stats.frequency : 0;
      let giroStatus = '';
      if (stats.frequency >= 10) {
        giroStatus = '🔥 ALTO GIRO (Comprar Lote)';
      } else if (stats.frequency >= 3) {
        giroStatus = '✅ GIRO MÉDIO (Manter 2 Chapas)';
      } else {
        giroStatus = '⚠️ SOB ENCOMENDA (Não Estocar)';
      }

      return {
        ...stats,
        ticketAverage,
        giroStatus
      };
    }).sort((a, b) => b.frequency - a.frequency);
  }, [quotes, materials, selectedReport]);

  const cuttingOrders = useMemo(() => {
    if (selectedReport?.id !== 'ind_corte') return { pending: [], finished: [] };

    // Filter tasks that are in cutting phase or have cutting order emitted
    const tasks = (productionTasks || []).filter(t => 
      t.osCorteEmitidaAt || t.status === ProductionStatus.CUTTING || t.status === ProductionStatus.PENDING
    );

    const pending = (tasks || []).filter(t => 
      t.status === ProductionStatus.PENDING || t.status === ProductionStatus.CUTTING
    );

    const finished = (tasks || []).filter(t => 
      t.status !== ProductionStatus.PENDING && t.status !== ProductionStatus.CUTTING && t.status !== ProductionStatus.CLOSED_SALE
    );

    return { pending, finished };
  }, [productionTasks, selectedReport]);

  const acabamentoOrders = useMemo(() => {
    if (selectedReport?.id !== 'ind_acabamento') return { pending: [], finished: [] };

    // Filter tasks that are in production phase or have finished cutting
    const tasks = (productionTasks || []).filter(t => 
      t.status === ProductionStatus.PRODUCTION || 
      (t.status === ProductionStatus.FINISHED && !t.dataFinalizacao) ||
      t.status === ProductionStatus.DELIVERY
    );

    // Exclude tasks strictly in cutting or pending initial sale
    const filteredTasks = (tasks || []).filter(t => t.status !== ProductionStatus.CUTTING && t.status !== ProductionStatus.CLOSED_SALE);

    const pending = (filteredTasks || []).filter(t => 
      t.status === ProductionStatus.PRODUCTION || t.status === ProductionStatus.PENDING
    );

    const finished = (filteredTasks || []).filter(t => 
      t.status === ProductionStatus.FINISHED || t.status === ProductionStatus.DELIVERY
    );

    return { pending, finished };
  }, [productionTasks, selectedReport]);

  const handlePrint = () => {
    window.print();
  };

  const renderReportList = () => {
    const categories: ReportCategory[] = ['COMERCIAL', 'INDUSTRIAL', 'LOGÍSTICA'];

    return (
      <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
        <div className="border-l-[12px] border-slate-900 pl-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="text-3xl font-black text-slate-950 tracking-tighter uppercase italic leading-none">Centro de Relatórios</h3>
            <p className="text-xs text-slate-400 font-bold uppercase tracking-[0.2em] italic mt-1">Geração de Documentos e Listagens</p>
          </div>
          <button
            onClick={() => setSelectedReport({ id: 'historico_registros', title: 'Histórico de Registros', category: 'COMERCIAL' as any })}
            className="bg-slate-800 text-white px-6 py-3 rounded-xl shadow-md hover:bg-slate-900 transition-all flex items-center gap-3"
          >
            <span className="text-xl">📜</span>
            <span className="font-black uppercase tracking-widest text-xs">Histórico de Registros</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {categories.map(category => (
            <div key={category} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
              <div className="bg-slate-50 border-b border-slate-200 p-4">
                <h4 className="text-sm font-black text-slate-900 uppercase tracking-widest">{category}</h4>
              </div>
              <div className="p-4 flex-1 flex flex-col gap-3">
                {reportOptions.filter(opt => opt.category === category).map(report => (
                  <button
                    key={report.id}
                    onClick={() => setSelectedReport(report)}
                    className="w-full text-left px-4 py-3 rounded-xl border border-slate-200 hover:border-emerald-500 hover:bg-emerald-50 transition-all group flex items-center justify-between"
                  >
                    <span className="text-xs font-bold text-slate-700 uppercase group-hover:text-emerald-700">{report.title}</span>
                    <svg className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderComercialAbertosTable = () => (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse print:w-full">
        <thead>
          <tr className="border-b-2 border-slate-900">
            <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Data</th>
            <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Orçamento (ID)</th>
            <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Cliente</th>
            <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Vendedor</th>
            <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">Valor Total (R$)</th>
          </tr>
        </thead>
        <tbody className="text-sm">
          {(openQuotes || []).map(quote => {
            const client = (clients || []).find(c => c.id === quote.clientId);
            const seller = (users || []).find(u => u.id === quote.sellerId);
            return (
              <tr key={quote.id} className="border-b border-slate-100 even:bg-slate-50 print:even:bg-slate-100">
                <td className="py-3 px-4 font-mono text-xs text-slate-500">{new Date(quote.createdAt).toLocaleDateString('pt-BR')}</td>
                <td className="py-3 px-4 font-mono text-xs font-bold text-slate-700">{quote.id}</td>
                <td className="py-3 px-4 font-bold text-slate-700">{client?.name || 'Cliente Avulso'}</td>
                <td className="py-3 px-4 text-slate-600">{seller?.name || 'Sistema'}</td>
                <td className="py-3 px-4 font-bold text-slate-900 text-right">{formatCurrency(quote.totalValue)}</td>
              </tr>
            );
          })}
          {openQuotes.length === 0 && (
            <tr>
              <td colSpan={5} className="py-8 text-center text-slate-400 font-bold uppercase text-xs italic">Nenhum orçamento em aberto nos últimos 30 dias.</td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-slate-900 bg-slate-50 print:bg-slate-100">
            <td colSpan={4} className="py-4 px-4 text-right text-xs font-black text-slate-700 uppercase tracking-widest">Total Geral:</td>
            <td className="py-4 px-4 text-right text-lg font-black text-slate-900">{formatCurrency(totalOpenQuotes)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );

  const renderLogEntreguesTable = () => (
    <div className="overflow-x-auto">
      <div className="mb-4 print:mb-6">
        <h4 className="text-sm font-bold text-slate-700 uppercase tracking-widest">
          Período: {new Date().toLocaleString('pt-BR', { month: 'long', year: 'numeric' })}
        </h4>
      </div>
      <table className="w-full text-left border-collapse print:w-full">
        <thead>
          <tr className="border-b-2 border-slate-900">
            <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Data Entrega</th>
            <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Cliente</th>
            <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Material Principal</th>
            <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Vendedor</th>
            <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">Valor Final (R$)</th>
          </tr>
        </thead>
        <tbody className="text-sm">
          {(deliveredSales || []).map(({ quote, deliveryDate, isApproximate }) => {
            const client = (clients || []).find(c => c.id === quote.clientId);
            const seller = (users || []).find(u => u.id === quote.sellerId);
            return (
              <tr key={quote.id} className="border-b border-slate-100 even:bg-slate-50 print:even:bg-slate-100">
                <td className="py-3 px-4 font-mono text-xs text-slate-500">
                  <div className="flex items-center gap-1.5">
                    {deliveryDate.toLocaleDateString('pt-BR')}
                    {isApproximate && (
                      <span
                        className="px-1.5 py-0.5 bg-amber-100 text-amber-700 text-[8px] font-black uppercase tracking-widest rounded print:bg-transparent print:border print:border-amber-400"
                        title="Data aproximada: a tarefa de produção não tem data de finalização registrada, usamos a última atualização dela."
                      >
                        Aproximado
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-3 px-4 font-bold text-slate-700">{client?.name || 'Cliente Avulso'}</td>
                <td className="py-3 px-4 text-xs text-slate-600">{getMaterialsForQuote(quote.id)}</td>
                <td className="py-3 px-4 text-slate-600">{seller?.name || 'Sistema'}</td>
                <td className="py-3 px-4 font-mono font-bold text-slate-900 text-right">{formatCurrency(quote.totalValue)}</td>
              </tr>
            );
          })}
          {deliveredSales.length === 0 && (
            <tr>
              <td colSpan={5} className="py-8 text-center text-slate-400 font-bold uppercase text-xs italic">Nenhuma venda entregue neste período.</td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-slate-900 bg-slate-50 print:bg-slate-100">
            <td colSpan={4} className="py-4 px-4 text-right text-xs font-black text-slate-700 uppercase tracking-widest">Faturamento Total do Período:</td>
            <td className="py-4 px-4 text-right text-lg font-black text-emerald-700 print:text-slate-900">{formatCurrency(totalDeliveredSales)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );

  const renderComercialVendedorTable = () => {
    const storeConversion = storeTotals.totalQuotes > 0 
      ? (storeTotals.closedQuotes / storeTotals.totalQuotes) * 100 
      : 0;

    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse print:w-full">
          <thead>
            <tr className="border-b-2 border-slate-900">
              <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Ranking / Vendedor</th>
              <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-center">Qtd. Orçamentos</th>
              <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-center">Qtd. Fechados</th>
              <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-center">Conversão</th>
              <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">Valor Total Orçado</th>
              <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">Valor Fechado (R$)</th>
            </tr>
          </thead>
          <tbody className="text-sm">
          {(sellerStats || []).map((stat, index) => (
            <tr key={index} className="border-b border-slate-100 even:bg-slate-50 print:even:bg-slate-100">
              <td className="py-3 px-4 font-bold text-slate-700 flex items-center gap-2">
                <span className="text-xs font-black text-slate-400 w-4">{index + 1}º</span>
                {stat.sellerName || '---'}
              </td>
              <td className="py-3 px-4 font-mono text-xs text-slate-600 text-center">{stat.totalQuotes || 0}</td>
              <td className="py-3 px-4 font-mono text-xs text-slate-600 text-center">{stat.closedQuotes || 0}</td>
              <td className="py-3 px-4 font-mono text-xs font-bold text-emerald-600 text-center">{stat.conversionRate?.toFixed(1) || '0.0'}%</td>
              <td className="py-3 px-4 font-mono text-xs text-slate-600 text-right">{formatCurrency(stat.totalBudgetedValue || 0)}</td>
              <td className="py-3 px-4 font-mono font-bold text-slate-900 text-right">{formatCurrency(stat.totalClosedValue || 0)}</td>
            </tr>
          ))}
            {sellerStats.length === 0 && (
              <tr>
                <td colSpan={6} className="py-8 text-center text-slate-400 font-bold uppercase text-xs italic">Nenhum dado encontrado.</td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-slate-900 bg-slate-50 print:bg-slate-100">
              <td className="py-4 px-4 text-xs font-black text-slate-700 uppercase tracking-widest">Total da Loja:</td>
              <td className="py-4 px-4 text-center text-sm font-black text-slate-900">{storeTotals.totalQuotes}</td>
              <td className="py-4 px-4 text-center text-sm font-black text-slate-900">{storeTotals.closedQuotes}</td>
              <td className="py-4 px-4 text-center text-sm font-black text-emerald-700">{storeConversion.toFixed(1)}%</td>
              <td className="py-4 px-4 text-right text-sm font-black text-slate-900">{formatCurrency(storeTotals.totalBudgetedValue)}</td>
              <td className="py-4 px-4 text-right text-lg font-black text-emerald-700 print:text-slate-900">{formatCurrency(storeTotals.totalClosedValue)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    );
  };

  const renderHistoricoRegistrosTable = () => (
    <div className="space-y-6">
      <div className="print:hidden">
        <input
          type="text"
          placeholder="Buscar por ID ou Nome do Cliente..."
          value={searchTerm}
          onChange={e => setSearchTerm(e.target.value)}
          className="w-full md:w-1/2 px-4 py-3 rounded-xl border border-slate-200 focus:border-slate-500 focus:ring-1 focus:ring-slate-500 outline-none text-sm font-medium"
        />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse print:w-full">
          <thead>
            <tr className="border-b-2 border-slate-900">
              <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Data</th>
              <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">ID</th>
              <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Cliente</th>
              <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Vendedor</th>
              <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">Valor (R$)</th>
              <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-center">Status Final</th>
              <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-center print:hidden">Ações</th>
            </tr>
          </thead>
          <tbody className="text-sm">
            {(historyQuotes || []).map(quote => {
              const client = (clients || []).find(c => c.id === quote.clientId);
              const seller = (users || []).find(u => u.id === quote.sellerId);
              return (
                <tr key={quote.id} className="border-b border-slate-100 even:bg-slate-50 print:even:bg-slate-100">
                  <td className="py-3 px-4 font-mono text-xs text-slate-500">{new Date(quote.createdAt).toLocaleDateString('pt-BR')}</td>
                  <td className="py-3 px-4 font-mono text-xs font-bold text-slate-700">{quote.id}</td>
                  <td className="py-3 px-4 font-bold text-slate-700">{client?.name || 'Cliente Avulso'}</td>
                  <td className="py-3 px-4 text-slate-600">{seller?.name || 'Sistema'}</td>
                  <td className="py-3 px-4 font-mono font-bold text-slate-900 text-right">{formatCurrency(quote.totalValue)}</td>
                  <td className="py-3 px-4 text-center">
                    <span className={`inline-block px-2 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider border ${
                      quote.status === QuoteStatus.ARCHIVED 
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 print:border-emerald-500 print:text-emerald-800' 
                        : 'bg-red-50 text-red-700 border-red-200 print:border-red-500 print:text-red-800'
                    }`}>
                      {quote.status === QuoteStatus.ARCHIVED ? 'Entregue / Arquivado' : 'Rejeitado'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-center print:hidden">
                    <button
                      onClick={() => setViewingQuote(quote)}
                      className="px-3 py-1.5 bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-900 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors"
                    >
                      Ver Detalhes
                    </button>
                  </td>
                </tr>
              );
            })}
            {historyQuotes.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-400 font-bold uppercase text-xs italic">Nenhum registro encontrado.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderIndAcabamentoTable = () => (
    <div className="space-y-12">
      {/* TABELA 1: AGUARDANDO / EM EXECUÇÃO */}
      <div>
        <div className="flex items-center gap-3 mb-4 border-l-4 border-amber-600 pl-4">
          <h2 className="text-lg font-black text-slate-900 uppercase tracking-tighter">Tabela 1: Aguardando / Em Execução (Bancada)</h2>
          <span className="px-2 py-0.5 bg-amber-100 text-amber-700 text-[10px] font-bold rounded-full uppercase tracking-widest">
            {acabamentoOrders.pending.length} Registro(s)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse print:w-full">
            <thead>
              <tr className="border-b-2 border-slate-900 bg-slate-50">
                <th className="py-4 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">OS (ID)</th>
                <th className="py-4 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Cliente</th>
                <th className="py-4 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Material</th>
                <th className="py-4 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Detalhes do Acabamento</th>
                <th className="py-4 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-center">Data Início</th>
                <th className="py-4 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-center border-l border-slate-200">Visto Bancada</th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {(acabamentoOrders.pending || []).map(task => {
                const quote = getTaskQuote(task.quoteId);
                return (
                  <tr key={task.id} className="border-b border-slate-200 even:bg-slate-50 print:even:bg-slate-50">
                    <td className="py-6 px-4 font-mono text-xs font-bold text-slate-700">{task.id || '---'}</td>
                    <td className="py-6 px-4 font-bold text-slate-900">{task.clientName || '---'}</td>
                    <td className="py-6 px-4 text-xs text-slate-600">{getTaskMaterials(quote)}</td>
                    <td className="py-6 px-4 text-xs text-slate-500 italic max-w-[250px] leading-relaxed">
                      {getTaskFinishes(quote)}
                      {task.notes && <div className="mt-2 text-[10px] text-slate-400 font-bold uppercase">Obs: {task.notes}</div>}
                    </td>
                    <td className="py-6 px-4 text-center text-xs text-slate-500">{task.updatedAt ? new Date(task.updatedAt).toLocaleDateString('pt-BR') : '---'}</td>
                    <td className="py-6 px-4 border-l border-slate-200 w-24"></td>
                  </tr>
                );
              })}
              {acabamentoOrders.pending.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400 font-bold uppercase text-xs italic">Nenhuma ordem em acabamento no momento.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* TABELA 2: CONCLUÍDOS NA BANCADA */}
      <div>
        <div className="flex items-center gap-3 mb-4 border-l-4 border-emerald-600 pl-4">
          <h2 className="text-lg font-black text-slate-900 uppercase tracking-tighter">Tabela 2: Concluídos na Bancada (Prontos)</h2>
          <span className="px-2 py-0.5 bg-emerald-100 text-emerald-700 text-[10px] font-bold rounded-full uppercase tracking-widest">
            {acabamentoOrders.finished.length} Registro(s)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse print:w-full opacity-70 print:opacity-100">
            <thead>
              <tr className="border-b-2 border-slate-900 bg-slate-50">
                <th className="py-4 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">OS (ID)</th>
                <th className="py-4 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Cliente</th>
                <th className="py-4 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Material</th>
                <th className="py-4 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-center">Data Conclusão</th>
                <th className="py-4 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-center border-l border-slate-200">Visto Bancada</th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {(acabamentoOrders.finished || []).map(task => {
                const quote = getTaskQuote(task.quoteId);
                return (
                  <tr key={task.id} className="border-b border-slate-200 even:bg-slate-50">
                    <td className="py-4 px-4 font-mono text-xs text-slate-400">{task.id || '---'}</td>
                    <td className="py-4 px-4 font-bold text-slate-600">{task.clientName || '---'}</td>
                    <td className="py-4 px-4 text-xs text-slate-400">{getTaskMaterials(quote)}</td>
                    <td className="py-4 px-4 text-center text-xs text-slate-400">{task.updatedAt ? new Date(task.updatedAt).toLocaleDateString('pt-BR') : '---'}</td>
                    <td className="py-4 px-4 border-l border-slate-200 w-24"></td>
                  </tr>
                );
              })}
              {acabamentoOrders.finished.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400 font-bold uppercase text-xs italic">Nenhuma ordem concluída recentemente.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  const renderIndCorteTable = () => (
    <div className="space-y-12">
      {/* TABELA A: PENDENTES */}
      <div>
        <div className="flex items-center gap-3 mb-4 border-l-4 border-blue-600 pl-4">
          <h2 className="text-lg font-black text-slate-900 uppercase tracking-tighter">Tabela A: Ordens Pendentes / Em Corte</h2>
          <span className="px-2 py-0.5 bg-blue-100 text-blue-700 text-[10px] font-bold rounded-full uppercase tracking-widest">
            {cuttingOrders.pending.length} Registro(s)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse print:w-full">
            <thead>
              <tr className="border-b-2 border-slate-900 bg-slate-50">
                <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">OS (ID)</th>
                <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Cliente</th>
                <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Material</th>
                <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-center">Qtd. Peças</th>
                <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-center">Data Entrada</th>
                <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Observações</th>
                <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-center border-l border-slate-200">Visto</th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {(cuttingOrders.pending || []).map(task => {
                const quote = getTaskQuote(task.quoteId);
                return (
                  <tr key={task.id} className="border-b border-slate-200 even:bg-slate-50 print:even:bg-slate-50">
                    <td className="py-3 px-4 font-mono text-xs font-bold text-slate-700">{task.id || '---'}</td>
                    <td className="py-3 px-4 font-bold text-slate-900">{task.clientName || '---'}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 max-w-[200px] truncate">{getTaskMaterials(quote)}</td>
                    <td className="py-3 px-4 text-center font-bold text-slate-700">{getTaskPieceCount(quote)}</td>
                    <td className="py-3 px-4 text-center text-xs text-slate-500">{task.updatedAt ? new Date(task.updatedAt).toLocaleDateString('pt-BR') : '---'}</td>
                    <td className="py-3 px-4 text-xs text-slate-500 italic">{task.notes || '---'}</td>
                    <td className="py-3 px-4 border-l border-slate-200 w-20"></td>
                  </tr>
                );
              })}
              {cuttingOrders.pending.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400 font-bold uppercase text-xs italic">Nenhuma ordem pendente.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* TABELA B: FINALIZADAS */}
      <div>
        <div className="flex items-center gap-3 mb-4 border-l-4 border-emerald-600 pl-4">
          <h2 className="text-lg font-black text-slate-900 uppercase tracking-tighter">Tabela B: Ordens Cortadas (Finalizadas)</h2>
          <span className="px-2 py-0.5 bg-emerald-100 text-emerald-700 text-[10px] font-bold rounded-full uppercase tracking-widest">
            {cuttingOrders.finished.length} Registro(s)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse print:w-full opacity-70 print:opacity-100">
            <thead>
              <tr className="border-b-2 border-slate-900 bg-slate-50">
                <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">OS (ID)</th>
                <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Cliente</th>
                <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Material</th>
                <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-center">Qtd. Peças</th>
                <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-center">Data Saída</th>
                <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Observações</th>
                <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-center border-l border-slate-200">Visto</th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {(cuttingOrders.finished || []).map(task => {
                const quote = getTaskQuote(task.quoteId);
                return (
                  <tr key={task.id} className="border-b border-slate-200 even:bg-slate-50">
                    <td className="py-3 px-4 font-mono text-xs text-slate-400">{task.id || '---'}</td>
                    <td className="py-3 px-4 font-bold text-slate-600">{task.clientName || '---'}</td>
                    <td className="py-3 px-4 text-xs text-slate-400 max-w-[200px] truncate">{getTaskMaterials(quote)}</td>
                    <td className="py-3 px-4 text-center text-slate-400">{getTaskPieceCount(quote)}</td>
                    <td className="py-3 px-4 text-center text-xs text-slate-400">{task.updatedAt ? new Date(task.updatedAt).toLocaleDateString('pt-BR') : '---'}</td>
                    <td className="py-3 px-4 text-xs text-slate-400 italic">{task.notes || '---'}</td>
                    <td className="py-3 px-4 border-l border-slate-200 w-20"></td>
                  </tr>
                );
              })}
              {cuttingOrders.finished.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400 font-bold uppercase text-xs italic">Nenhuma ordem finalizada.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  const renderMaterialConsumptionTable = () => (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse print:w-full">
        <thead>
          <tr className="border-b-2 border-slate-900 bg-slate-50">
            <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Material</th>
            <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-center">Frequência</th>
            <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-center">M² Total</th>
            <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">Ticket Médio</th>
            <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-center">Status de Giro</th>
          </tr>
        </thead>
        <tbody className="text-sm">
          {materialConsumption.map((item, idx) => (
            <tr key={idx} className="border-b border-slate-200 even:bg-slate-50 hover:bg-slate-100 transition-colors">
              <td className="py-3 px-4 font-bold text-slate-900 uppercase">{item.name}</td>
              <td className="py-3 px-4 text-center font-black text-slate-700">{item.frequency}</td>
              <td className="py-3 px-4 text-center text-slate-600 font-medium">{item.totalArea?.toFixed(2) || '0.00'} m²</td>
              <td className="py-3 px-4 text-right font-bold text-slate-900">{formatCurrency(item.ticketAverage)}</td>
              <td className="py-3 px-4 text-center">
                <span className={`text-[9px] font-black px-3 py-1 rounded-full uppercase tracking-tighter ${
                  item.frequency >= 10 ? 'bg-orange-100 text-orange-700 border border-orange-200' :
                  item.frequency >= 3 ? 'bg-emerald-100 text-emerald-700 border border-emerald-200' :
                  'bg-slate-100 text-slate-500 border border-slate-200'
                }`}>
                  {item.giroStatus}
                </span>
              </td>
            </tr>
          ))}
          {materialConsumption.length === 0 && (
            <tr>
              <td colSpan={5} className="py-12 text-center text-slate-300 italic font-black uppercase tracking-widest">Nenhum dado de consumo encontrado.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );

  const renderReportView = () => {
    if (!selectedReport) return null;

    return (
      <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
        {/* CONTROLES (Não impressos) */}
        <div className="flex items-center justify-between bg-white p-4 rounded-xl border border-slate-200 shadow-sm print:hidden">
          <button 
            onClick={() => setSelectedReport(null)}
            className="flex items-center gap-2 text-slate-500 hover:text-slate-900 transition-colors px-4 py-2 rounded-lg hover:bg-slate-100"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            <span className="text-xs font-bold uppercase tracking-wider">Voltar</span>
          </button>

          <button 
            onClick={handlePrint}
            className="flex items-center gap-2 bg-slate-900 text-white px-6 py-2.5 rounded-lg hover:bg-emerald-600 transition-colors shadow-md"
          >
            <span className="text-lg">🖨️</span>
            <span className="text-xs font-bold uppercase tracking-wider">Gerar PDF / Imprimir</span>
          </button>
        </div>

        {/* ÁREA DE IMPRESSÃO (A4) */}
        <div className="bg-white p-8 md:p-12 rounded-xl border border-slate-200 shadow-sm min-h-[297mm] max-w-[210mm] mx-auto print:m-0 print:border-none print:shadow-none print:p-0">
          <div className="border-b-2 border-slate-900 pb-6 mb-8">
            <h1 className="text-2xl font-black text-slate-900 uppercase tracking-tighter">
              {selectedReport.id === 'ind_corte' ? 'MAPA DE CORTE - DIÁRIO' : 
               selectedReport.id === 'ind_acabamento' ? 'MAPA DE ACABAMENTO E POLIMENTO' :
               selectedReport.id === 'ind_fase' ? 'RELATÓRIO GERENCIAL: FLUXO DE VENDAS POR FASE' :
               selectedReport.title}
            </h1>
            <p className="text-xs text-slate-500 font-bold uppercase tracking-widest mt-2">Relatório Gerado em: {new Date().toLocaleDateString('pt-BR')} às {new Date().toLocaleTimeString('pt-BR')}</p>
          </div>

          {isLoading ? (
            <div className="py-20 flex flex-col items-center justify-center">
              <div className="w-8 h-8 border-4 border-slate-200 border-t-emerald-600 rounded-full animate-spin mb-4"></div>
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Carregando dados...</p>
            </div>
          ) : (
            <>
              {selectedReport.id === 'comercial_abertos' ? (
                renderComercialAbertosTable()
              ) : selectedReport.id === 'comercial_vendedor' ? (
                renderComercialVendedorTable()
              ) : selectedReport.id === 'ind_corte' ? (
                renderIndCorteTable()
              ) : selectedReport.id === 'ind_acabamento' ? (
                renderIndAcabamentoTable()
              ) : selectedReport.id === 'log_entregues' ? (
                renderLogEntreguesTable()
              ) : selectedReport.id === 'log_consumo_materiais' ? (
                renderMaterialConsumptionTable()
              ) : selectedReport.id === 'historico_registros' ? (
                renderHistoricoRegistrosTable()
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse print:w-full">
                    <thead>
                      <tr className="border-b-2 border-slate-200">
                        <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">ID</th>
                        <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest">Descrição</th>
                        <th className="py-3 px-4 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">Valor / Info</th>
                      </tr>
                    </thead>
                    <tbody className="text-sm">
                      {[1, 2, 3, 4, 5].map(i => (
                        <tr key={i} className="border-b border-slate-100 even:bg-slate-50 print:even:bg-slate-100">
                          <td className="py-3 px-4 font-mono text-xs text-slate-500">#00{i}</td>
                          <td className="py-3 px-4 font-bold text-slate-700">Dado de Exemplo {i}</td>
                          <td className="py-3 px-4 font-bold text-slate-900 text-right">---</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
          
          <div className="mt-12 text-center text-[10px] font-bold text-slate-400 uppercase tracking-widest">
            Fim do Relatório
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="w-full">
      {selectedReport ? renderReportView() : renderReportList()}

      {viewingQuote && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white w-full max-w-5xl max-h-[90vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between p-4 border-b border-slate-100 bg-slate-50">
              <h3 className="text-lg font-black text-slate-900 uppercase tracking-tighter">Detalhes do Orçamento</h3>
              <button 
                onClick={() => setViewingQuote(null)}
                className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-lg transition-colors"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6">
              <QuotePreview 
                quote={viewingQuote} 
                onUpdateQuote={() => {}} 
                isAdminAudit={true}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CentroRelatorios;
