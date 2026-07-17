
import React, { useState, useEffect, useMemo } from 'react';
import { Quote, ProductionTask, QuoteStatus, Client, User, ProductionStatus, Material } from '../types';
import { DataService, STORAGE_KEYS } from '../services/dataService';
import ProfessionalProposal from './ProfessionalProposal';

const GerenciamentoOperacional: React.FC = () => {
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [tasks, setTasks] = useState<ProductionTask[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedQuoteForOS, setSelectedQuoteForOS] = useState<Quote | null>(null);
  const [osType, setOsType] = useState<'corte' | 'acabamento' | 'romaneio' | null>(null);
  const [activeTab, setActiveTab] = useState<'actions' | 'pending'>('actions');
  const [confirmRevertModal, setConfirmRevertModal] = useState<{quoteId: string, taskId: string | null} | null>(null);
  const [selectedQuoteForProposal, setSelectedQuoteForProposal] = useState<Quote | null>(null);
  const [showProposal, setShowProposal] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [q, t, c, u, m] = await Promise.all([
        DataService.getCollection<Quote>(STORAGE_KEYS.QUOTES),
        DataService.getCollection<ProductionTask>(STORAGE_KEYS.PRODUCTION),
        DataService.getCollection<Client>(STORAGE_KEYS.CLIENTS),
        DataService.getCollection<User>(STORAGE_KEYS.USERS),
        DataService.getCollection<Material>(STORAGE_KEYS.MATERIALS)
      ]);
      setQuotes(q || []);
      setTasks(t || []);
      setClients(c || []);
      setUsers(u || []);
      setMaterials(m || []);
    } catch (error) {
      console.error("Erro ao buscar dados operacionais:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleEmitOS = async (quoteId: string, taskId: string | null, type: 'corte' | 'acabamento' | 'romaneio') => {
    const now = new Date().toISOString();
    let taskToUpdate: Partial<ProductionTask>;

    const quote = quotes.find(q => q.id === quoteId);
    if (!quote) return;

    if (type === 'romaneio') {
      if (taskId) {
        const existingTask = tasks.find(t => t.id === taskId);
        if (existingTask) {
          const updatedTask = {
            ...existingTask,
            romaneioEmitidoAt: now,
            updatedAt: now
          };
          await DataService.syncItem(STORAGE_KEYS.PRODUCTION, updatedTask);
          setTasks(prev => prev.map(t => t.id === taskId ? updatedTask : t));
        }
      }
      setSelectedQuoteForOS(quote);
      setOsType('romaneio');
      return;
    }

    if (taskId) {
      const existingTask = tasks.find(t => t.id === taskId);
      if (!existingTask) return;
      taskToUpdate = {
        ...existingTask,
        [type === 'corte' ? 'osCorteEmitidaAt' : 'osAcabamentoEmitidaAt']: now,
        updatedAt: now
      };
    } else {
      const client = clients.find(c => c.id === quote.clientId);
      const seller = users.find(u => u.id === quote.sellerId);

      taskToUpdate = {
        id: 'PROD-' + Math.random().toString(36).substr(2, 9).toUpperCase(),
        quoteId: quote.id,
        clientId: quote.clientId,
        clientName: client?.name || 'Cliente',
        totalValue: quote.totalValue,
        status: ProductionStatus.CLOSED_SALE,
        updatedAt: now,
        sellerName: seller?.name || 'Vendedor',
        notes: '',
        tasks: [],
        [type === 'corte' ? 'osCorteEmitidaAt' : 'osAcabamentoEmitidaAt']: now
      };
    }

    try {
      await DataService.syncItem(STORAGE_KEYS.PRODUCTION, taskToUpdate as ProductionTask);
      
      if (taskId) {
        setTasks(prev => prev.map(t => t.id === taskId ? (taskToUpdate as ProductionTask) : t));
      } else {
        setTasks(prev => [...prev, taskToUpdate as ProductionTask]);
      }

      // Abrir visualização da OS
      setSelectedQuoteForOS(quote);
      setOsType(type);

    } catch (error) {
      console.error("Erro ao emitir OS:", error);
      alert("Erro ao registrar emissão de OS.");
    }
  };

  const handleFinishOrder = async (quoteId: string, taskId: string | null) => {
    if (!window.confirm('Deseja finalizar este pedido? Ele sairá do painel operacional e irá para o histórico de vendas concluídas.')) {
      return;
    }

    const now = new Date().toISOString();
    
    try {
      // 1. Atualizar Orçamento
      const quote = quotes.find(q => q.id === quoteId);
      if (quote) {
        const updatedQuote = { ...quote, status: QuoteStatus.ARCHIVED, updatedAt: now };
        await DataService.syncItem(STORAGE_KEYS.QUOTES, updatedQuote);
        setQuotes(prev => prev.map(q => q.id === quoteId ? updatedQuote : q));
      }

      // 2. Atualizar Tarefa de Produção
      if (taskId) {
        const task = tasks.find(t => t.id === taskId);
        if (task) {
          const updatedTask = { 
            ...task, 
            status: ProductionStatus.DELIVERED, 
            dataFinalizacao: now,
            updatedAt: now 
          };
          await DataService.syncItem(STORAGE_KEYS.PRODUCTION, updatedTask);
          setTasks(prev => prev.map(t => t.id === taskId ? updatedTask : t));
        }
      }

    } catch (error) {
      console.error("Erro ao finalizar pedido:", error);
      alert("Erro ao finalizar pedido.");
    }
  };

  const handleRevertQuote = async (quoteId: string, taskId: string | null) => {
    setIsLoading(true);
    try {
      // 1. Atualizar Orçamento de volta para PENDING
      const quote = quotes.find(q => q.id === quoteId);
      if (quote) {
        const updatedQuote = { ...quote, status: QuoteStatus.PENDING, updatedAt: new Date().toISOString() };
        await DataService.syncItem(STORAGE_KEYS.QUOTES, updatedQuote);
        setQuotes(prev => prev.map(q => q.id === quoteId ? updatedQuote : q));
      }

      // 2. Remover Tarefa de Produção associada
      if (taskId) {
        await DataService.deleteItem(STORAGE_KEYS.PRODUCTION, taskId);
        setTasks(prev => prev.filter(t => t.id !== taskId));
      }

    } catch (error) {
      console.error("Erro ao reabrir orçamento:", error);
      alert("Erro ao reabrir orçamento.");
    } finally {
      setIsLoading(false);
      setConfirmRevertModal(null);
    }
  };

  const getMaterialName = (id: string) => {
    return materials.find(m => m.id === id)?.name || 'Material não encontrado';
  };

  const operationalData = useMemo(() => {
    // Filtrar orçamentos fechados
    const closedQuotes = quotes.filter(q => q.status === QuoteStatus.CLOSED);
    
    return closedQuotes.map(quote => {
      const task = tasks.find(t => t.quoteId === quote.id);
      const client = clients.find(c => c.id === quote.clientId);
      const seller = users.find(u => u.id === quote.sellerId);

      return {
        quoteId: quote.id,
        clientName: client?.name || 'Cliente não encontrado',
        sellerName: seller?.name || 'Vendedor não encontrado',
        closedAt: quote.createdAt,
        totalValue: quote.totalValue,
        osCorteEmitidaAt: task?.osCorteEmitidaAt || null,
        osAcabamentoEmitidaAt: task?.osAcabamentoEmitidaAt || null,
        romaneioEmitidoAt: task?.romaneioEmitidoAt || null,
        taskId: task?.id || null,
        status: task?.status || ProductionStatus.CLOSED_SALE,
        deliveryDate: task?.deliveryDate || quote.deliveryDate || null
      };
    }).filter(row => {
      // Hide if Romaneio is emitted OR status is DELIVERED
      if (row.romaneioEmitidoAt) return false;
      if (row.status === ProductionStatus.DELIVERED) return false;
      return true;
    });
  }, [quotes, tasks, clients, users]);

  const handleUpdateDeliveryDate = async (taskId: string | null, quoteId: string, newDate: string) => {
    try {
      const now = new Date().toISOString();
      
      // 1. Atualizar Orçamento
      const quote = quotes.find(q => q.id === quoteId);
      if (quote) {
        const updatedQuote = { ...quote, deliveryDate: newDate, updatedAt: now };
        await DataService.syncItem(STORAGE_KEYS.QUOTES, updatedQuote);
        setQuotes(prev => prev.map(q => q.id === quoteId ? updatedQuote : q));
      }

      // 2. Atualizar Tarefa de Produção
      if (taskId) {
        const task = tasks.find(t => t.id === taskId);
        if (task) {
          const updatedTask = { ...task, deliveryDate: newDate, updatedAt: now };
          await DataService.syncItem(STORAGE_KEYS.PRODUCTION, updatedTask);
          setTasks(prev => prev.map(t => t.id === taskId ? updatedTask : t));
        }
      }
      
      alert("Data de entrega atualizada com sucesso!");
    } catch (error) {
      console.error("Erro ao atualizar data de entrega:", error);
      alert("Erro ao atualizar data de entrega.");
    }
  };

  const pendingReportData = useMemo(() => {
    return operationalData.filter(row => {
      const isRelevantStatus = row.status === ProductionStatus.CLOSED_SALE || row.status === ProductionStatus.CUTTING;
      const isMissingOS = !row.osCorteEmitidaAt || !row.osAcabamentoEmitidaAt;
      return isRelevantStatus && isMissingOS;
    }).map(row => {
      const closedDate = new Date(row.closedAt);
      const today = new Date();
      const diffTime = Math.abs(today.getTime() - closedDate.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      
      return {
        ...row,
        waitTime: diffDays
      };
    });
  }, [operationalData]);

  return (
    <div className="flex flex-col h-full -mt-6">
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
            deliveryFee: 0,
            directCost: 0,
            basePrice: 0,
            fixedContribution: 0,
            weightedCardFee: 0,
            breakdown: {
              profitValue: 0,
              taxValue: 0,
              commissionValue: 0,
              fixedCostValue: 0,
              cardFeeValue: 0,
              materialCost: 0,
              servicesCost: 0
            }
          }}
          onClose={() => setShowProposal(false)}
        />
      )}

      {/* Header */}
      <div className="flex justify-between items-center mb-6 border-l-[12px] border-slate-950 pl-5 shrink-0">
        <div>
          <h3 className="text-2xl font-black text-slate-950 tracking-tighter uppercase italic leading-none">Gestão Operacional</h3>
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-[0.2em] mt-1 italic">Emissão de Ordens de Serviço & Controle de Fluxo</p>
        </div>
        <div className="flex items-center gap-4">
          {isLoading && (
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 border-2 border-slate-200 border-t-slate-950 rounded-full animate-spin"></div>
              <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest italic">Sincronizando...</span>
            </div>
          )}
          <button onClick={fetchData} className="bg-white border-2 border-slate-200 p-2.5 rounded-xl text-slate-400 hover:text-slate-900 transition-all shadow-sm">
             <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
          </button>
        </div>
      </div>

      {/* Navegação por Abas */}
      <div className="flex gap-1 mb-6 bg-slate-100 p-1 rounded-xl w-fit shrink-0">
        <button
          onClick={() => setActiveTab('actions')}
          className={`px-6 py-2.5 rounded-lg font-black text-[10px] uppercase tracking-widest transition-all ${
            activeTab === 'actions'
              ? 'bg-slate-950 text-white shadow-lg'
              : 'text-slate-500 hover:text-slate-900 hover:bg-white/50'
          }`}
        >
          Painel de Ações
        </button>
        <button
          onClick={() => setActiveTab('pending')}
          className={`px-6 py-2.5 rounded-lg font-black text-[10px] uppercase tracking-widest transition-all ${
            activeTab === 'pending'
              ? 'bg-slate-950 text-white shadow-lg'
              : 'text-slate-500 hover:text-slate-900 hover:bg-white/50'
          }`}
        >
          Relatório de Pendências
        </button>
      </div>

      {/* Conteúdo das Abas */}
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden flex-1 flex flex-col">
        {activeTab === 'actions' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-950 text-white">
                  <th className="px-6 py-5 text-[10px] font-black uppercase tracking-widest italic">ID Orçamento</th>
                  <th className="px-6 py-5 text-[10px] font-black uppercase tracking-widest italic">Cliente</th>
                  <th className="px-6 py-5 text-[10px] font-black uppercase tracking-widest italic">Vendedor</th>
                  <th className="px-6 py-5 text-[10px] font-black uppercase tracking-widest italic">Entrega</th>
                  <th className="px-6 py-5 text-[10px] font-black uppercase tracking-widest italic text-center">Status Corte</th>
                  <th className="px-6 py-5 text-[10px] font-black uppercase tracking-widest italic text-center">Status Acabamento</th>
                  <th className="px-6 py-5 text-[10px] font-black uppercase tracking-widest italic text-right">Ações Industriais</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {operationalData.map((row) => (
                  <tr key={row.quoteId} className="hover:bg-slate-50 transition-colors group">
                    <td className="px-6 py-4">
                      <span className="text-[10px] font-black text-slate-400 uppercase">#{row.quoteId}</span>
                    </td>
                    <td className="px-6 py-4">
                      <p className="font-black text-slate-900 uppercase text-xs tracking-tight">{row.clientName}</p>
                    </td>
                    <td className="px-6 py-4">
                      <span className="text-[10px] font-bold text-emerald-600 uppercase italic">{row.sellerName}</span>
                    </td>
                    <td className="px-6 py-4">
                      <input 
                        type="date" 
                        value={row.deliveryDate || ''} 
                        onChange={(e) => handleUpdateDeliveryDate(row.taskId, row.quoteId, e.target.value)}
                        className={`text-[10px] font-bold uppercase bg-transparent border-b border-dashed border-slate-300 focus:border-emerald-500 outline-none ${row.deliveryDate && new Date(row.deliveryDate) < new Date() ? 'text-red-500' : 'text-slate-600'}`}
                      />
                    </td>
                    <td className="px-6 py-4 text-center">
                      {row.osCorteEmitidaAt ? (
                        <div className="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-700 px-3 py-1 rounded-full border border-emerald-100">
                          <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse"></div>
                          <span className="text-[9px] font-black uppercase italic">Emitida {new Date(row.osCorteEmitidaAt).toLocaleDateString()}</span>
                        </div>
                      ) : (
                        <span className="text-[9px] font-black text-slate-300 uppercase italic">Pendente</span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-center">
                      {row.osAcabamentoEmitidaAt ? (
                        <div className="inline-flex items-center gap-1.5 bg-blue-50 text-blue-700 px-3 py-1 rounded-full border border-blue-100">
                          <div className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-pulse"></div>
                          <span className="text-[9px] font-black uppercase italic">Emitida {new Date(row.osAcabamentoEmitidaAt).toLocaleDateString()}</span>
                        </div>
                      ) : (
                        <span className="text-[9px] font-black text-slate-300 uppercase italic">Pendente</span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex justify-end gap-2">
                        <button 
                          onClick={() => {
                            const q = quotes.find(quote => quote.id === row.quoteId);
                            if (q) {
                              setSelectedQuoteForProposal(q);
                              setShowProposal(true);
                            }
                          }}
                          className="px-3 py-2 rounded-lg font-black text-[9px] uppercase tracking-widest transition-all shadow-sm bg-slate-100 text-slate-600 hover:bg-slate-900 hover:text-white active:scale-95 flex items-center gap-1"
                          title="Ver Orçamento Original"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                        </button>
                        <button 
                          onClick={() => setConfirmRevertModal({ quoteId: row.quoteId, taskId: row.taskId })}
                          className="px-3 py-2 rounded-lg font-black text-[9px] uppercase tracking-widest transition-all shadow-sm bg-amber-100 text-amber-700 hover:bg-amber-600 hover:text-white active:scale-95 flex items-center gap-1"
                          title="Reabrir Orçamento (Devolver ao Comercial)"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" /></svg>
                        </button>
                        <button 
                          onClick={() => handleEmitOS(row.quoteId, row.taskId, 'corte')}
                          className={`px-4 py-2 rounded-lg font-black text-[9px] uppercase tracking-widest transition-all shadow-sm
                            ${row.osCorteEmitidaAt 
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700' 
                              : 'bg-slate-950 text-white hover:bg-emerald-600 active:scale-95'}`}
                        >
                          {row.osCorteEmitidaAt ? 'Reemitir OS Corte' : 'Gerar OS Corte'}
                        </button>
                        <button 
                          onClick={() => handleEmitOS(row.quoteId, row.taskId, 'acabamento')}
                          className={`px-4 py-2 rounded-lg font-black text-[9px] uppercase tracking-widest transition-all shadow-sm
                            ${row.osAcabamentoEmitidaAt 
                              ? 'bg-blue-600 text-white hover:bg-blue-700' 
                              : 'bg-slate-900 text-white hover:bg-blue-600 active:scale-95'}`}
                        >
                          {row.osAcabamentoEmitidaAt ? 'Reemitir OS Acabamento' : 'Gerar OS Acabamento'}
                        </button>
                        {((row.osCorteEmitidaAt && row.osAcabamentoEmitidaAt) || row.status === ProductionStatus.DELIVERY) && (
                          <button 
                            onClick={() => handleEmitOS(row.quoteId, row.taskId, 'romaneio')}
                            className="px-4 py-2 rounded-lg font-black text-[9px] uppercase tracking-widest transition-all shadow-sm bg-slate-900 text-white hover:bg-slate-800 active:scale-95 flex items-center gap-2"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 17a2 2 0 11-4 0 2 2 0 014 0zM19 17a2 2 0 11-4 0 2 2 0 014 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a1 1 0 001 1h1M5 17a2 2 0 104 0m-4 0a2 2 0 114 0m6 0a2 2 0 104 0m-4 0a2 2 0 114 0" /></svg>
                            Gerar Romaneio
                          </button>
                        )}
                        {(row.romaneioEmitidoAt || row.status === ProductionStatus.DELIVERY) && (
                          <button 
                            onClick={() => handleFinishOrder(row.quoteId, row.taskId)}
                            className="px-4 py-2 rounded-lg font-black text-[9px] uppercase tracking-widest transition-all shadow-sm bg-emerald-600 text-white hover:bg-emerald-700 active:scale-95 flex items-center gap-2"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" /></svg>
                            Finalizar e Arquivar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {operationalData.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-6 py-20 text-center">
                      <div className="flex flex-col items-center opacity-20">
                        <svg className="w-12 h-12 mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                        <p className="text-xs font-black uppercase tracking-[0.3em]">Nenhum orçamento fechado para produção</p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-950 text-white">
                  <th className="px-6 py-5 text-[10px] font-black uppercase tracking-widest italic">ID</th>
                  <th className="px-6 py-5 text-[10px] font-black uppercase tracking-widest italic">Cliente</th>
                  <th className="px-6 py-5 text-[10px] font-black uppercase tracking-widest italic">Vendedor</th>
                  <th className="px-6 py-5 text-[10px] font-black uppercase tracking-widest italic">Pendências</th>
                  <th className="px-6 py-5 text-[10px] font-black uppercase tracking-widest italic text-right">Tempo de Espera</th>
                  <th className="px-6 py-5 text-[10px] font-black uppercase tracking-widest italic text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pendingReportData.map((row) => (
                  <tr key={row.quoteId} className="hover:bg-slate-50 transition-colors group">
                    <td className="px-6 py-4">
                      <span className="text-[10px] font-black text-slate-400 uppercase">#{row.quoteId}</span>
                    </td>
                    <td className="px-6 py-4">
                      <p className="font-black text-slate-900 uppercase text-xs tracking-tight">{row.clientName}</p>
                    </td>
                    <td className="px-6 py-4">
                      <span className="text-[10px] font-bold text-emerald-600 uppercase italic">{row.sellerName}</span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex gap-2">
                        {!row.osCorteEmitidaAt && (
                          <span className="bg-amber-50 text-amber-700 border border-amber-100 px-2 py-0.5 rounded text-[8px] font-black uppercase italic">Corte Pendente</span>
                        )}
                        {!row.osAcabamentoEmitidaAt && (
                          <span className="bg-amber-50 text-amber-700 border border-amber-100 px-2 py-0.5 rounded text-[8px] font-black uppercase italic">Acabamento Pendente</span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className={`inline-flex items-center gap-2 px-3 py-1 rounded-lg font-black text-[10px] uppercase italic tracking-tighter
                        ${row.waitTime > 5 ? 'bg-red-50 text-red-600 border border-red-100' : 'bg-slate-50 text-slate-600 border border-slate-100'}`}>
                        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                        {row.waitTime} {row.waitTime === 1 ? 'Dia' : 'Dias'}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex justify-end gap-2">
                        <button 
                          onClick={() => {
                            const q = quotes.find(quote => quote.id === row.quoteId);
                            if (q) {
                              setSelectedQuoteForProposal(q);
                              setShowProposal(true);
                            }
                          }}
                          className="px-3 py-2 rounded-lg font-black text-[9px] uppercase tracking-widest transition-all shadow-sm bg-slate-100 text-slate-600 hover:bg-slate-900 hover:text-white active:scale-95 flex items-center gap-1"
                          title="Ver Orçamento Original"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {pendingReportData.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-20 text-center">
                      <div className="flex flex-col items-center opacity-20">
                        <svg className="w-12 h-12 mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                        <p className="text-xs font-black uppercase tracking-[0.3em]">Nenhuma pendência operacional encontrada</p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modals */}
      {confirmRevertModal && (
        <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm z-[300] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 animate-in zoom-in-95 duration-200">
            <div className="flex items-center gap-4 mb-6 text-amber-600">
              <div className="p-3 bg-amber-100 rounded-full">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
              </div>
              <div>
                <h3 className="text-lg font-black uppercase tracking-tight text-slate-900">Estornar Orçamento</h3>
                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Devolver ao Comercial</p>
              </div>
            </div>
            <p className="text-sm text-slate-600 mb-8 font-medium">
              Deseja cancelar esta ordem de produção e devolver o orçamento para o Comercial? A ordem de produção atual será excluída.
            </p>
            <div className="flex justify-end gap-3">
              <button 
                onClick={() => setConfirmRevertModal(null)}
                className="px-4 py-2 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100 uppercase tracking-wider transition-colors"
              >
                Cancelar
              </button>
              <button 
                onClick={() => handleRevertQuote(confirmRevertModal.quoteId, confirmRevertModal.taskId)}
                className="px-4 py-2 rounded-lg text-xs font-bold bg-amber-500 text-white hover:bg-amber-600 uppercase tracking-wider transition-colors shadow-md"
              >
                Confirmar Estorno
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Impressão OS (Corte ou Acabamento) */}
      {selectedQuoteForOS && osType && (
        <div className="fixed inset-0 bg-slate-950/90 backdrop-blur-md z-[300] flex items-center justify-center p-4 overflow-y-auto print:p-0 print:bg-white print:backdrop-blur-none">
          <div className="bg-white w-full max-w-4xl rounded-2xl shadow-2xl flex flex-col max-h-[95vh] print:max-h-none print:shadow-none print:rounded-none">
            {/* Header Modal (Escondido na Impressão) */}
            <div className="px-8 py-4 border-b bg-slate-50 flex justify-between items-center shrink-0 print:hidden">
              <div className="border-l-[8px] border-slate-950 pl-4">
                <h4 className="font-black text-slate-950 text-lg uppercase tracking-tighter italic">Visualização de Impressão</h4>
                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest italic">
                  {osType === 'corte' ? 'Ordem de Serviço de Corte' : osType === 'acabamento' ? 'Ordem de Serviço de Acabamento' : 'Romaneio de Entrega'}
                </p>
              </div>
              <div className="flex gap-3">
                <button 
                  onClick={() => {
                    const q = quotes.find(quote => quote.id === selectedQuoteForOS.id);
                    if (q) {
                      setSelectedQuoteForProposal(q);
                      setShowProposal(true);
                    }
                  }}
                  className="bg-slate-900 text-white px-6 py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-800 transition-all shadow-lg flex items-center gap-2"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                  Ver Orçamento
                </button>
                <button 
                  onClick={() => window.print()} 
                  className="bg-emerald-600 text-white px-6 py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-emerald-700 transition-all shadow-lg flex items-center gap-2"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
                  Imprimir OS
                </button>
                <button 
                  onClick={() => {
                    setSelectedQuoteForOS(null);
                    setOsType(null);
                  }} 
                  className="bg-white border-2 border-slate-200 p-2.5 rounded-xl text-slate-400 hover:text-red-500 transition-all"
                >
                  <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>
            </div>

            {/* Conteúdo da OS (Área de Impressão) */}
            <div id="printable-os" className="flex-1 overflow-y-auto p-12 print:p-0 print:overflow-visible">
              <div className="max-w-[800px] mx-auto bg-white text-black">
                {/* Cabeçalho da OS */}
                <div className="border-b-4 border-slate-950 pb-6 mb-8 flex justify-between items-end">
                  <div className="border-l-[12px] border-emerald-500 pl-6">
                    <h1 className="text-4xl font-black tracking-tighter uppercase italic leading-none text-slate-950">
                      {osType === 'corte' ? 'Ordem de Serviço de Corte' : osType === 'acabamento' ? 'Ordem de Serviço de Acabamento' : 'Romaneio de Entrega'}
                    </h1>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-[0.3em] mt-2">Marmorize Cloud Industrial</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Orçamento</p>
                    <p className="text-2xl font-black text-slate-950 tracking-tighter">#{selectedQuoteForOS.id}</p>
                  </div>
                </div>

                {/* Dados do Cliente */}
                <div className="grid grid-cols-2 gap-8 mb-10 bg-slate-50 p-6 rounded-2xl border border-slate-100">
                  <div>
                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest italic mb-1">Cliente</p>
                    <p className="text-lg font-black text-slate-950 uppercase tracking-tight">
                      {clients.find(c => c.id === selectedQuoteForOS.clientId)?.name || 'Cliente não identificado'}
                    </p>
                    {osType === 'romaneio' && (
                      <div className="mt-2">
                        <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest italic mb-1">Telefone</p>
                        <p className="text-xs font-bold text-slate-700">{clients.find(c => c.id === selectedQuoteForOS.clientId)?.phone || 'Não informado'}</p>
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest italic mb-1">Data de Emissão</p>
                    <p className="text-lg font-black text-slate-950 uppercase tracking-tight">{new Date().toLocaleDateString()}</p>
                    {osType === 'romaneio' && (
                      <div className="mt-2">
                        <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest italic mb-1 text-right">Endereço de Entrega</p>
                        <p className="text-[10px] font-bold text-slate-700 max-w-[250px] ml-auto">
                          {(() => {
                            const c = clients.find(cl => cl.id === selectedQuoteForOS.clientId);
                            if (!c) return 'Não cadastrado';
                            if (c.address) return c.address;
                            if (c.addressDetails) {
                              const d = c.addressDetails;
                              return `${d.street || ''}, ${d.number || ''} ${d.complement ? '- ' + d.complement : ''} - ${d.neighborhood || ''}, ${d.city || ''}/${d.state || ''} - CEP: ${d.cep || ''}`;
                            }
                            return 'Não cadastrado';
                          })()}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Tabela de Itens (Corte, Acabamento ou Romaneio) */}
                <div className="space-y-8">
                  <h2 className="text-[11px] font-black text-slate-950 uppercase tracking-[0.2em] italic border-b-2 border-slate-100 pb-2">
                    {osType === 'romaneio' ? 'Itens para Conferência de Entrega' : 'Detalhamento Técnico da Produção'}
                  </h2>
                  
                  {selectedQuoteForOS.environments?.map((env) => (
                    <div key={env.id} className="space-y-4">
                      <div className="bg-slate-950 text-white px-4 py-2 rounded-lg inline-block">
                        <h3 className="text-[10px] font-black uppercase tracking-widest italic">Ambiente: {env.name}</h3>
                      </div>

                      {osType === 'corte' ? (
                        <table className="w-full border-collapse">
                          <thead>
                            <tr className="border-b-2 border-slate-950">
                              <th className="py-3 text-[9px] font-black uppercase tracking-widest text-left">Descrição da Peça</th>
                              <th className="py-3 text-[9px] font-black uppercase tracking-widest text-left">Material</th>
                              <th className="py-3 text-[9px] font-black uppercase tracking-widest text-center">Medidas (Peças)</th>
                              <th className="py-3 text-[9px] font-black uppercase tracking-widest text-right">Área Líquida</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {(() => {
                              // 1. Mapeamento Flexível
                              let items = env.items || (env as any).pecas || (env as any).products || (env as any).detalhes || [];
                              
                              console.log('Peças encontradas (Corte):', items, 'Ambiente:', env);

                              // 2. Verificação de Estrutura (Fallback para o orçamento original)
                              if ((!items || Object.keys(items).length === 0) && selectedQuoteForOS.id) {
                                const originalQuote = quotes.find(q => q.id === selectedQuoteForOS.id);
                                if (originalQuote) {
                                  const originalEnv = originalQuote.environments?.find(e => e.id === env.id || e.name === env.name);
                                  if (originalEnv) {
                                    items = originalEnv.items || (originalEnv as any).pecas || (originalEnv as any).products || (originalEnv as any).detalhes || [];
                                    console.log('Peças encontradas no fallback (Corte):', items);
                                  }
                                }
                              }

                              // 3. Fallback se a tabela estiver vazia
                              if (!items || Object.keys(items).length === 0) {
                                return (
                                  <tr>
                                    <td colSpan={4} className="py-8 text-center">
                                      <p className="text-[10px] font-bold text-slate-400 uppercase italic">
                                        Verificar detalhamento no orçamento original
                                      </p>
                                    </td>
                                  </tr>
                                );
                              }

                              if (!Array.isArray(items)) items = Object.values(items || {});
                              
                              return items.map((item: any) => {
                                // 4. Campos da Tabela Flexíveis
                                const descricao = item.description || item.descricao || item.desc || item.nome || 'Sem descrição';
                                const material = item.materialId || item.material || '';
                                let medidas = item.pieces || item.pecas || item.dimensoes || [];
                                if (!Array.isArray(medidas)) medidas = Object.values(medidas || {});
                                const area = item.area || item.areaLiquida || item.metragem || 0;

                                return (
                                  <tr key={item.id || Math.random()} className="border-b border-slate-50">
                                    <td className="py-4 pr-4">
                                      <p className="font-black text-xs uppercase text-slate-900">{descricao}</p>
                                    </td>
                                    <td className="py-4 pr-4">
                                      <p className="text-[10px] font-bold text-slate-600 uppercase italic">{getMaterialName(material)}</p>
                                    </td>
                                    <td className="py-4 px-4 text-center">
                                      <div className="flex flex-wrap justify-center gap-1">
                                        {medidas.length > 0 ? medidas.map((p: any, idx: number) => (
                                          <span key={p.id || idx} className="bg-slate-100 text-[9px] font-black px-2 py-0.5 rounded border border-slate-200">
                                            {p.length || p.comprimento || p.c || 0} x {p.width || p.largura || p.l || 0}
                                          </span>
                                        )) : (
                                          <span className="text-[9px] font-bold text-slate-400 italic">Ver no orçamento</span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="py-4 text-right">
                                      <p className="font-black text-xs text-slate-950">{typeof area === 'number' ? area.toFixed(3) : parseFloat(area || 0).toFixed(3)} m²</p>
                                    </td>
                                  </tr>
                                );
                              });
                            })()}
                          </tbody>
                        </table>
                      ) : osType === 'acabamento' ? (
                        <table className="w-full border-collapse">
                          <thead>
                            <tr className="border-b-2 border-slate-950">
                              <th className="py-3 text-[9px] font-black uppercase tracking-widest text-left">Descrição do Acabamento</th>
                              <th className="py-3 text-[9px] font-black uppercase tracking-widest text-right">Metragem Linear (ML)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {env.finishes?.map((finish) => (
                              <tr key={finish.id} className="border-b border-slate-50">
                                <td className="py-4 pr-4">
                                  <p className="font-black text-xs uppercase text-slate-900">{finish.description}</p>
                                </td>
                                <td className="py-4 text-right">
                                  <p className="font-black text-xs text-slate-950">{finish.linearMeters?.toFixed(2) || '0.00'} ML</p>
                                </td>
                              </tr>
                            ))}
                            {(env.finishes || []).length === 0 && (
                              <tr>
                                <td colSpan={2} className="py-4 text-center text-[10px] font-bold text-slate-400 uppercase italic">Nenhum acabamento registrado</td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      ) : (
                        /* Romaneio de Entrega */
                        <div className="space-y-6">
                          <table className="w-full border-collapse">
                            <thead>
                              <tr className="border-b-2 border-slate-950">
                                <th className="py-3 text-[9px] font-black uppercase tracking-widest text-left">Item / Peça</th>
                                <th className="py-3 text-[9px] font-black uppercase tracking-widest text-left">Material</th>
                                <th className="py-3 text-[9px] font-black uppercase tracking-widest text-right">Qtd Peças</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {(() => {
                                // 1. Mapeamento Flexível
                                let items = env.items || (env as any).pecas || (env as any).products || (env as any).detalhes || [];
                                
                                console.log('Peças encontradas (Romaneio):', items, 'Ambiente:', env);

                                // 2. Verificação de Estrutura (Fallback para o orçamento original)
                                if ((!items || Object.keys(items).length === 0) && selectedQuoteForOS.id) {
                                  const originalQuote = quotes.find(q => q.id === selectedQuoteForOS.id);
                                  if (originalQuote) {
                                    const originalEnv = originalQuote.environments?.find(e => e.id === env.id || e.name === env.name);
                                    if (originalEnv) {
                                      items = originalEnv.items || (originalEnv as any).pecas || (originalEnv as any).products || (originalEnv as any).detalhes || [];
                                      console.log('Peças encontradas no fallback (Romaneio):', items);
                                    }
                                  }
                                }

                                // 3. Fallback se a tabela estiver vazia
                                if (!items || Object.keys(items).length === 0) {
                                  return (
                                    <tr>
                                      <td colSpan={3} className="py-8 text-center">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase italic">
                                          Verificar detalhamento no orçamento original
                                        </p>
                                      </td>
                                    </tr>
                                  );
                                }

                                if (!Array.isArray(items)) items = Object.values(items || {});

                                return items.map((item: any) => {
                                  // 4. Campos da Tabela Flexíveis
                                  const descricao = item.description || item.descricao || item.desc || item.nome || 'Sem descrição';
                                  const material = item.materialId || item.material || '';
                                  let medidas = item.pieces || item.pecas || item.dimensoes || [];
                                  if (!Array.isArray(medidas)) medidas = Object.values(medidas || {});

                                  return (
                                    <tr key={item.id || Math.random()} className="border-b border-slate-50">
                                      <td className="py-4 pr-4">
                                        <p className="font-black text-xs uppercase text-slate-900">{descricao}</p>
                                      </td>
                                      <td className="py-4 pr-4">
                                        <p className="text-[10px] font-bold text-slate-600 uppercase italic">{getMaterialName(material)}</p>
                                      </td>
                                      <td className="py-4 text-right">
                                        <p className="font-black text-xs text-slate-950">{medidas.length || 0}</p>
                                      </td>
                                    </tr>
                                  );
                                });
                              })()}
                            </tbody>
                          </table>
                          
                          {(env.finishes || []).length > 0 && (
                            <div className="bg-slate-50 p-4 rounded-xl border border-slate-100">
                              <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest italic mb-2">Acabamentos Inclusos:</p>
                              <div className="flex flex-wrap gap-2">
                                {env.finishes?.map(f => (
                                  <span key={f.id} className="bg-white px-3 py-1 rounded-full border border-slate-200 text-[9px] font-black text-slate-700 uppercase">
                                    {f.description} ({f.linearMeters?.toFixed(2) || '0.00'} ML)
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Rodapé da OS / Romaneio */}
                {osType === 'romaneio' ? (
                  <div className="mt-16 space-y-12">
                    <div className="bg-slate-950 text-white p-6 rounded-2xl">
                      <p className="text-xs font-black uppercase tracking-widest italic text-center">Protocolo de Recebimento</p>
                      <p className="text-[10px] font-bold text-slate-300 text-center mt-2 uppercase tracking-tight">
                        Recebi os itens acima descritos em perfeito estado de conservação e acabamento.
                      </p>
                    </div>
                    
                    <div className="grid grid-cols-2 gap-12 pt-10">
                      <div className="space-y-2">
                        <div className="border-b-2 border-slate-950 w-full h-8"></div>
                        <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest italic text-center">Assinatura do Cliente</p>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <div className="border-b-2 border-slate-950 w-full h-8"></div>
                          <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest italic text-center">RG</p>
                        </div>
                        <div className="space-y-2">
                          <div className="border-b-2 border-slate-950 w-full h-8"></div>
                          <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest italic text-center">Data</p>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mt-16 pt-8 border-t-2 border-dashed border-slate-200 grid grid-cols-2 gap-12">
                    <div className="border-t border-slate-300 pt-4 text-center">
                      <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest italic">
                        {osType === 'corte' ? 'Responsável pelo Corte' : 'Responsável pelo Acabamento'}
                      </p>
                    </div>
                    <div className="border-t border-slate-300 pt-4 text-center">
                      <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest italic">Conferência Industrial</p>
                    </div>
                  </div>
                )}

                <div className="mt-12 text-center opacity-30">
                  <p className="text-[8px] font-bold uppercase tracking-[0.5em]">Granix Cloud ERP - Documento Gerado em {new Date().toLocaleString()}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #printable-os, #printable-os * {
            visibility: visible;
          }
          #printable-os {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            padding: 0;
            margin: 0;
          }
          .print\\:hidden {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
};

export default GerenciamentoOperacional;
