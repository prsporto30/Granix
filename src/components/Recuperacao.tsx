import React, { useState, useEffect, useMemo } from 'react';
import { DataService, STORAGE_KEYS } from '../services/dataService';
import { Quote, QuoteStatus, Client, User, isCopyQuote } from '../types';
import { maskCurrency } from '../utils/currency';
import ProfessionalProposal from './ProfessionalProposal';

interface RecuperacaoProps {
  user: any;
  onNavigateToQuotes?: (quoteId?: string) => void;
}

const Recuperacao: React.FC<RecuperacaoProps> = ({ onNavigateToQuotes }) => {
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showProposal, setShowProposal] = useState(false);
  const [selectedQuoteForProposal, setSelectedQuoteForProposal] = useState<Quote | null>(null);

  // Estados de Filtro
  const [filterSellerId, setFilterSellerId] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [filterClientName, setFilterClientName] = useState('');
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');
  const [filterMonth, setFilterMonth] = useState('');
  const [isFiltersExpanded, setIsFiltersExpanded] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [quotesData, clientsData, usersData] = await Promise.all([
        DataService.getCollection<Quote>(STORAGE_KEYS.QUOTES),
        DataService.getCollection<Client>(STORAGE_KEYS.CLIENTS),
        DataService.getCollection<User>(STORAGE_KEYS.USERS)
      ]);
      setQuotes(quotesData);
      setClients(clientsData);
      setUsers(usersData);
    } catch (error) {
      console.error("Erro ao buscar dados:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const getClientName = (clientId: string) => {
    return clients.find(c => c.id === clientId)?.name || 'Cliente não encontrado';
  };

  const calculateDaysOld = (createdAt: string) => {
    const createdDate = new Date(createdAt);
    const now = new Date();
    const diffTime = Math.abs(now.getTime() - createdDate.getTime());
    return Math.floor(diffTime / (1000 * 60 * 60 * 24));
  };

  const filteredQuotes = useMemo(() => {
    return quotes.filter(q => {
      if (isCopyQuote(q)) return false;
      // Usa a data de reativação (se houver) para decidir se o orçamento já "envelheceu"
      // de novo — evita que reativar e depois abandonar o traga de volta pra cá na hora.
      const daysOld = calculateDaysOld(q.reactivatedAt || q.createdAt);
      const isOldOpenOrNegotiation = (q.status === QuoteStatus.DRAFT || q.status === QuoteStatus.PENDING || q.status === QuoteStatus.APPROVED) && daysOld >= 30;
      const isRejected = q.status === QuoteStatus.REJECTED;
      
      if (!(isOldOpenOrNegotiation || isRejected)) return false;

      // Filtro por Cliente Final
      const clientName = clients.find(c => c.id === q.clientId)?.name || "";
      if (filterClientName && !clientName.toLowerCase().includes(filterClientName.toLowerCase())) return false;
      
      // Filtro por Vendedor
      if (filterSellerId && q.sellerId !== filterSellerId) return false;
      
      // Filtro por Status (Fase)
      if (filterStatus !== 'ALL' && q.status !== filterStatus) return false;
      
      const quoteDate = new Date(q.createdAt);
      // Filtro por Mês
      if (filterMonth) {
        const [year, month] = filterMonth.split('-');
        if (quoteDate.getFullYear() !== parseInt(year) || (quoteDate.getMonth() + 1) !== parseInt(month)) return false;
      }
      
      // Filtro por Data Início/Fim
      if (filterStartDate) {
        const start = new Date(filterStartDate);
        start.setHours(0, 0, 0, 0);
        if (quoteDate < start) return false;
      }
      if (filterEndDate) {
        const end = new Date(filterEndDate);
        end.setHours(23, 59, 59, 999);
        if (quoteDate > end) return false;
      }
      
      return true;
    }).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [quotes, filterClientName, filterSellerId, filterStatus, filterMonth, filterStartDate, filterEndDate]);

  const handleArchive = async (quote: Quote) => {
    if (!window.confirm('Deseja arquivar este orçamento? Ele será movido para o histórico.')) {
      return;
    }

    try {
      const updatedQuote = { ...quote, status: QuoteStatus.ARCHIVED, updatedAt: new Date().toISOString() };
      await DataService.syncItem(STORAGE_KEYS.QUOTES, updatedQuote);
      setQuotes(prev => prev.map(q => q.id === quote.id ? updatedQuote : q));
    } catch (error) {
      console.error("Erro ao arquivar orçamento:", error);
      alert("Erro ao arquivar orçamento.");
    }
  };

  const handleReactivate = async (quote: Quote) => {
    if (!window.confirm('Deseja reativar este orçamento para negociação? O prazo de 30 dias será reiniciado.')) {
      return;
    }

    try {
      const updatedQuote = {
        ...quote,
        status: QuoteStatus.PENDING,
        updatedAt: new Date().toISOString(),
        // Reinicia o prazo de 30 dias sem sobrescrever a data de criação original (createdAt).
        reactivatedAt: new Date().toISOString()
      };
      await DataService.syncItem(STORAGE_KEYS.QUOTES, updatedQuote);
      
      // Atualiza o estado local para refletir a mudança imediatamente
      setQuotes(prev => prev.map(q => q.id === quote.id ? updatedQuote : q));
      
      // Navega de volta para a tela comercial (isso montará o QuoteManager e forçará um novo fetchCloud)
      if (onNavigateToQuotes) {
        onNavigateToQuotes(quote.id);
      }
    } catch (error) {
      console.error("Erro ao reativar orçamento:", error);
      alert("Erro ao reativar orçamento.");
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h3 className="text-lg font-black text-slate-800 uppercase tracking-tight">Recuperação de Vendas</h3>
            <p className="text-xs text-slate-500 font-medium">Orçamentos rejeitados ou abertos há mais de 30 dias</p>
          </div>
          <div className="bg-amber-100 text-amber-800 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider">
            {filteredQuotes.length} Oportunidades
          </div>
        </div>

        {/* BARRA DE FILTROS */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden mb-6">
          <button 
            onClick={() => setIsFiltersExpanded(!isFiltersExpanded)}
            className="w-full flex items-center justify-between p-4 hover:bg-slate-50 transition-colors"
          >
            <div className="flex items-center gap-2">
              <svg className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-300 ${isFiltersExpanded ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" /></svg>
              <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider text-left">Filtros Avançados</h4>
            </div>
            {!isFiltersExpanded && (
              <div className="flex gap-2">
                {filterClientName && <span className="bg-slate-100 px-2 py-0.5 rounded text-[10px] font-semibold text-slate-500 uppercase border border-slate-200">Cliente: {filterClientName}</span>}
                {filterStatus !== 'ALL' && <span className="bg-slate-100 px-2 py-0.5 rounded text-[10px] font-semibold text-slate-500 uppercase border border-slate-200">{filterStatus}</span>}
                {filterMonth && <span className="bg-slate-100 px-2 py-0.5 rounded text-[10px] font-semibold text-slate-500 uppercase border border-slate-200">{filterMonth}</span>}
              </div>
            )}
          </button>
          
          {isFiltersExpanded && (
            <div className="px-6 pb-6 space-y-4 animate-in fade-in slide-in-from-top-2 duration-300">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
                {/* Filtro por Cliente */}
                <div className="space-y-1">
                  <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block text-left">Cliente Final</label>
                  <input 
                    type="text" 
                    placeholder="Buscar por cliente..."
                    className="w-full bg-white border border-slate-300 rounded px-3 py-2 text-xs font-medium outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all text-left"
                    value={filterClientName}
                    onChange={e => setFilterClientName(e.target.value)}
                  />
                </div>

                {/* Filtro por Vendedor */}
                <div className="space-y-1">
                  <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block text-left">Vendedor</label>
                  <select 
                    className="w-full bg-white border border-slate-300 rounded px-3 py-2 text-xs font-medium outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all appearance-none cursor-pointer text-left"
                    value={filterSellerId}
                    onChange={e => setFilterSellerId(e.target.value)}
                  >
                    <option value="">Todos os Vendedores</option>
                    {users.map(s => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>

                {/* Filtro por Fase */}
                <div className="space-y-1">
                  <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block text-left">Fase / Status</label>
                  <select 
                    className="w-full bg-white border border-slate-300 rounded px-3 py-2 text-xs font-medium outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all appearance-none cursor-pointer text-left"
                    value={filterStatus}
                    onChange={e => setFilterStatus(e.target.value)}
                  >
                    <option value="ALL">Todas as Fases</option>
                    <option value={QuoteStatus.DRAFT}>{QuoteStatus.DRAFT}</option>
                    <option value={QuoteStatus.PENDING}>{QuoteStatus.PENDING}</option>
                    <option value={QuoteStatus.APPROVED}>{QuoteStatus.APPROVED}</option>
                    <option value={QuoteStatus.REJECTED}>{QuoteStatus.REJECTED}</option>
                  </select>
                </div>

                {/* Filtro por Mês */}
                <div className="space-y-1">
                  <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block text-left">Filtrar por Mês</label>
                  <input 
                    type="month" 
                    className="w-full bg-white border border-slate-300 rounded px-3 py-2 text-xs font-medium outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all text-left"
                    value={filterMonth}
                    onChange={e => {
                      setFilterMonth(e.target.value);
                      if (e.target.value) {
                        setFilterStartDate('');
                        setFilterEndDate('');
                      }
                    }}
                  />
                </div>

                {/* Botão Limpar */}
                <div className="flex items-end">
                  <button 
                    onClick={() => {
                      setFilterSellerId('');
                      setFilterStatus('ALL');
                      setFilterClientName('');
                      setFilterStartDate('');
                      setFilterEndDate('');
                      setFilterMonth('');
                    }}
                    className="w-full bg-slate-100 text-slate-600 py-2 rounded text-[10px] font-semibold uppercase tracking-wider hover:bg-slate-200 transition-all border border-slate-200"
                  >
                    Limpar Filtros
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div className="space-y-1">
                  <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block text-left">Período Customizado (Início)</label>
                  <input 
                    type="date" 
                    className="w-full bg-white border border-slate-300 rounded px-3 py-2 text-xs font-medium outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all text-left"
                    value={filterStartDate}
                    onChange={e => {
                      setFilterStartDate(e.target.value);
                      if (e.target.value) setFilterMonth('');
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block text-left">Período Customizado (Término)</label>
                  <input 
                    type="date" 
                    className="w-full bg-white border border-slate-300 rounded px-3 py-2 text-xs font-medium outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all text-left"
                    value={filterEndDate}
                    onChange={e => {
                      setFilterEndDate(e.target.value);
                      if (e.target.value) setFilterMonth('');
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-y border-slate-200">
                <th className="px-4 py-3 text-[10px] font-black text-slate-500 uppercase tracking-widest">Data / ID</th>
                <th className="px-4 py-3 text-[10px] font-black text-slate-500 uppercase tracking-widest">Cliente</th>
                <th className="px-4 py-3 text-[10px] font-black text-slate-500 uppercase tracking-widest">Valor</th>
                <th className="px-4 py-3 text-[10px] font-black text-slate-500 uppercase tracking-widest">Status / Tempo</th>
                <th className="px-4 py-3 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredQuotes.map(q => {
                const daysOld = calculateDaysOld(q.createdAt);
                
                return (
                  <tr key={q.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3">
                      <div className="text-xs font-bold text-slate-900">{new Date(q.createdAt).toLocaleDateString()}</div>
                      <div className="text-[10px] font-mono text-slate-500">{q.id}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-xs font-bold text-slate-800">{getClientName(q.clientId)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-xs font-bold text-emerald-600">{maskCurrency(q.totalValue)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider w-fit
                          ${q.status === QuoteStatus.REJECTED ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>
                          {q.status}
                        </span>
                        <span className="text-[10px] font-medium text-slate-500">
                          {daysOld} dias atrás
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-2">
                        <button 
                          onClick={() => {
                            setSelectedQuoteForProposal(q);
                            setShowProposal(true);
                          }}
                          className="px-3 py-1.5 bg-slate-100 text-slate-600 rounded-lg text-[10px] font-bold uppercase tracking-wider hover:bg-slate-200 transition-colors shadow-sm flex items-center gap-1"
                          title="Ver Orçamento"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                        </button>
                        <button 
                          onClick={() => handleReactivate(q)}
                          className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-[10px] font-bold uppercase tracking-wider hover:bg-emerald-700 transition-colors shadow-sm flex items-center gap-1"
                        >
                          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                          Reativar para Negociação
                        </button>
                        <button 
                          onClick={() => handleArchive(q)}
                          className="px-3 py-1.5 bg-slate-800 text-white rounded-lg text-[10px] font-bold uppercase tracking-wider hover:bg-slate-700 transition-colors shadow-sm"
                        >
                          Arquivar
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredQuotes.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-slate-500">
                    <p className="text-sm font-medium">Nenhum orçamento para recuperação.</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showProposal && selectedQuoteForProposal && (
        <ProfessionalProposal 
          quote={selectedQuoteForProposal}
          client={clients.find(c => c.id === selectedQuoteForProposal.clientId)}
          seller={users.find(s => s.id === selectedQuoteForProposal.sellerId)}
          pricing={selectedQuoteForProposal.pricingDetails || {
            materialCost: 0,
            servicesCost: 0,
            totalCost: 0,
            markupDivisor: 0.5,
            suggestedPrice: 0,
            profitMargin: 0,
            taxRate: 0,
            commissionRate: 0,
            breakEvenPrice: 0,
            fixedCostRatio: 0,
            netProfit: 0,
            netProfitMargin: 0,
            entryPercent: 0,
            deliveryPercent: 0,
            entryFee: 0,
            deliveryFee: 0
          }}
          onClose={() => setShowProposal(false)}
        />
      )}
    </div>
  );
};

export default Recuperacao;
