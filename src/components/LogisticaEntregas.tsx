import React, { useState, useEffect } from 'react';
import { ProductionTask, Quote, Client, ProductionStatus, QuoteStatus } from '../types';
import { DataService, STORAGE_KEYS } from '../services/dataService';

const LogisticaEntregas: React.FC = () => {
  const [allTasks, setAllTasks] = useState<ProductionTask[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [confirmModal, setConfirmModal] = useState<ProductionTask | null>(null);
  const [detailModal, setDetailModal] = useState<ProductionTask | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [activeTab, setActiveTab] = useState<'pending' | 'delivered' | 'archived'>('pending');

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [fetchedTasks, fetchedQuotes, fetchedClients] = await Promise.all([
        DataService.getCollection<ProductionTask>(STORAGE_KEYS.PRODUCTION),
        DataService.getCollection<Quote>(STORAGE_KEYS.QUOTES),
        DataService.getCollection<Client>(STORAGE_KEYS.CLIENTS)
      ]);

      setAllTasks(fetchedTasks || []);
      setQuotes(fetchedQuotes || []);
      setClients(fetchedClients || []);
    } catch (error) {
      console.error("Erro ao buscar dados de logística:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const getClientAddress = (clientId: string) => {
    const client = clients.find(c => c.id === clientId);
    if (!client) return 'Endereço não encontrado';

    if (client.addressDetails?.street) {
      const { street, number, neighborhood, city } = client.addressDetails;
      const parts = [
        street,
        number ? `, ${number}` : ', S/N',
        neighborhood ? ` - ${neighborhood}` : '',
        city ? ` - ${city}` : ''
      ];
      return parts.join('');
    }
    return client.address || 'Endereço não cadastrado';
  };

  const handleConfirmDelivery = async () => {
    if (!confirmModal) return;
    setIsProcessing(true);

    try {
      // Tarefa de Produção
      const taskToUpdate: ProductionTask = {
        ...confirmModal,
        status: ProductionStatus.DELIVERED,
        dataFinalizacao: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      // Orçamento Vinculado
      const quoteToUpdate = quotes.find(q => q.id === taskToUpdate.quoteId);

      const batchItems: { key: string; item: any }[] = [
        { key: STORAGE_KEYS.PRODUCTION, item: taskToUpdate }
      ];
      if (quoteToUpdate) {
        batchItems.push({ key: STORAGE_KEYS.QUOTES, item: { ...quoteToUpdate, status: QuoteStatus.ARCHIVED } });
      }
      await DataService.batchSync(batchItems);

      // Atualizar estado local
      setAllTasks(prev => prev.map(t => t.id === taskToUpdate.id ? taskToUpdate : t));
      setConfirmModal(null);
      alert('Entrega confirmada com sucesso!');
    } catch (error) {
      console.error("Erro ao confirmar entrega:", error);
      alert("Erro ao confirmar entrega. Verifique sua conexão e tente novamente.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleArchiveTask = async (task: ProductionTask) => {
    if (!window.confirm(`Deseja arquivar o compromisso de "${task.clientName}"?`)) {
      return;
    }

    setIsProcessing(true);
    try {
      const updatedTask: ProductionTask = {
        ...task,
        status: ProductionStatus.ARCHIVED,
        dataArquivamento: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      await DataService.syncItem(STORAGE_KEYS.PRODUCTION, updatedTask);
      setAllTasks(prev => prev.map(t => t.id === task.id ? updatedTask : t));
      if (detailModal?.id === task.id) {
        setDetailModal(null);
      }
      alert('Compromisso arquivado com sucesso!');
    } catch (error) {
      console.error("Erro ao arquivar compromisso:", error);
      alert("Erro ao arquivar compromisso.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleUnarchiveTask = async (task: ProductionTask) => {
    if (!window.confirm(`Deseja desarquivar o compromisso de "${task.clientName}"? Ele voltará para a lista de entregues.`)) {
      return;
    }

    setIsProcessing(true);
    try {
      const updatedTask: ProductionTask = {
        ...task,
        status: ProductionStatus.DELIVERED,
        updatedAt: new Date().toISOString()
      };

      await DataService.syncItem(STORAGE_KEYS.PRODUCTION, updatedTask);
      setAllTasks(prev => prev.map(t => t.id === task.id ? updatedTask : t));
      if (detailModal?.id === task.id) {
        setDetailModal(updatedTask);
      }
      alert('Compromisso desarquivado e movido para entregues!');
    } catch (error) {
      console.error("Erro ao desarquivar compromisso:", error);
      alert("Erro ao desarquivar compromisso.");
    } finally {
      setIsProcessing(false);
    }
  };

  const formatDate = (isoString?: string | null) => {
    if (!isoString) return '-';
    return new Date(isoString).toLocaleDateString('pt-BR', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  };

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);
  };

  const pendingTasks = allTasks.filter(
    t => t.romaneioEmitidoAt && t.status !== ProductionStatus.DELIVERED && t.status !== ProductionStatus.ARCHIVED
  );

  const deliveredTasks = allTasks.filter(
    t => t.status === ProductionStatus.DELIVERED
  );

  const archivedTasks = allTasks.filter(
    t => t.status === ProductionStatus.ARCHIVED
  );

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-20">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1 border-l-[8px] border-emerald-600 pl-4">
          <h2 className="text-2xl font-black text-slate-900 uppercase tracking-tight italic leading-none">Logística e Entregas</h2>
          <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">Controle de Romaneios, Entregas e Arquivo de Compromissos</p>
        </div>

        {/* Abas */}
        <div className="flex bg-slate-100 p-1 rounded-2xl w-fit border border-slate-200">
          <button
            onClick={() => setActiveTab('pending')}
            className={`px-5 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2 ${
              activeTab === 'pending' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <span>🚚 Pendentes</span>
            {pendingTasks.length > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] bg-red-100 text-red-700 font-bold">
                {pendingTasks.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('delivered')}
            className={`px-5 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2 ${
              activeTab === 'delivered' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <span>✅ Entregues</span>
            {deliveredTasks.length > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-100 text-emerald-700 font-bold">
                {deliveredTasks.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('archived')}
            className={`px-5 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2 ${
              activeTab === 'archived' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <span>📁 Arquivados</span>
            {archivedTasks.length > 0 && (
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                activeTab === 'archived' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
              }`}>
                {archivedTasks.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* CONTEÚDO DAS ABAS */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        {activeTab === 'pending' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-950 text-emerald-400 text-[10px] uppercase tracking-widest font-black">
                  <th className="p-4 whitespace-nowrap">Cliente</th>
                  <th className="p-4 whitespace-nowrap">Orçamento</th>
                  <th className="p-4 whitespace-nowrap">Data Saída (Romaneio)</th>
                  <th className="p-4 min-w-[250px]">Endereço Completo</th>
                  <th className="p-4 text-right whitespace-nowrap">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pendingTasks.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-12 text-center text-slate-400 font-medium text-sm">
                      Nenhuma entrega pendente no momento.
                    </td>
                  </tr>
                ) : (
                  pendingTasks.map(task => (
                    <tr key={task.id} className="hover:bg-slate-50 transition-colors group">
                      <td className="p-4 font-bold text-slate-900 text-sm">{task.clientName}</td>
                      <td className="p-4 font-mono text-xs text-slate-500">{task.quoteId}</td>
                      <td className="p-4 text-xs font-medium text-slate-600">{formatDate(task.romaneioEmitidoAt)}</td>
                      <td className="p-4 text-xs text-slate-600 leading-relaxed max-w-xs truncate hover:whitespace-normal hover:break-words transition-all duration-300">
                        {getClientAddress(task.clientId)}
                      </td>
                      <td className="p-4 text-right">
                        <button
                          onClick={() => setConfirmModal(task)}
                          className="bg-emerald-100 text-emerald-700 hover:bg-emerald-600 hover:text-white px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 whitespace-nowrap"
                        >
                          Confirmar Entrega
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'delivered' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-900 text-slate-200 text-[10px] uppercase tracking-widest font-black">
                  <th className="p-4 whitespace-nowrap">Cliente</th>
                  <th className="p-4 whitespace-nowrap">Orçamento</th>
                  <th className="p-4 whitespace-nowrap">Data Finalização</th>
                  <th className="p-4 text-right whitespace-nowrap">Valor Total</th>
                  <th className="p-4 text-right whitespace-nowrap">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {deliveredTasks.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-12 text-center text-slate-400 font-medium text-sm">
                      Nenhum compromisso entregue encontrado.
                    </td>
                  </tr>
                ) : (
                  deliveredTasks.map(task => (
                    <tr key={task.id} className="hover:bg-slate-50 transition-colors">
                      <td className="p-4 font-bold text-slate-900 text-sm">{task.clientName}</td>
                      <td className="p-4 font-mono text-xs text-slate-500">{task.quoteId}</td>
                      <td className="p-4 text-xs font-medium text-slate-600">{formatDate(task.dataFinalizacao || task.updatedAt)}</td>
                      <td className="p-4 text-right font-black text-slate-900 text-sm">{formatCurrency(task.totalValue)}</td>
                      <td className="p-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => setDetailModal(task)}
                            className="bg-slate-100 text-slate-700 hover:bg-slate-200 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all active:scale-95"
                          >
                            🔍 Detalhes
                          </button>
                          <button
                            onClick={() => handleArchiveTask(task)}
                            className="bg-slate-900 text-white hover:bg-slate-800 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 shadow-sm"
                          >
                            📦 Arquivar
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'archived' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-900 text-slate-200 text-[10px] uppercase tracking-widest font-black">
                  <th className="p-4 whitespace-nowrap">Cliente</th>
                  <th className="p-4 whitespace-nowrap">Orçamento</th>
                  <th className="p-4 whitespace-nowrap">Data Arquivamento</th>
                  <th className="p-4 text-right whitespace-nowrap">Valor Total</th>
                  <th className="p-4 text-right whitespace-nowrap">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {archivedTasks.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-12 text-center text-slate-400 font-medium text-sm">
                      Nenhum compromisso arquivado.
                    </td>
                  </tr>
                ) : (
                  archivedTasks.map(task => (
                    <tr key={task.id} className="hover:bg-slate-50 transition-colors">
                      <td className="p-4 font-bold text-slate-900 text-sm">{task.clientName}</td>
                      <td className="p-4 font-mono text-xs text-slate-500">{task.quoteId}</td>
                      <td className="p-4 text-xs font-medium text-slate-600">{formatDate(task.dataArquivamento || task.updatedAt)}</td>
                      <td className="p-4 text-right font-black text-slate-900 text-sm">{formatCurrency(task.totalValue)}</td>
                      <td className="p-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => setDetailModal(task)}
                            className="bg-slate-100 text-slate-700 hover:bg-slate-200 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all active:scale-95"
                          >
                            🔍 Detalhes
                          </button>
                          <button
                            onClick={() => handleUnarchiveTask(task)}
                            className="bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all active:scale-95"
                          >
                            ↩️ Desarquivar
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal de Confirmação de Entrega */}
      {confirmModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl animate-in zoom-in-95 duration-300 border-2 border-emerald-100">
            <div className="p-8 text-center space-y-6">
              <div className="w-20 h-20 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
                <svg className="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <div>
                <h3 className="text-xl font-black text-slate-900 uppercase italic mb-2">Finalizar Entrega</h3>
                <p className="text-sm text-slate-600 font-medium">
                  Confirmar a entrega para <strong>{confirmModal.clientName}</strong>? O orçamento será arquivado.
                </p>
              </div>
              <div className="flex gap-3 pt-4">
                <button 
                  onClick={() => setConfirmModal(null)}
                  disabled={isProcessing}
                  className="flex-1 bg-slate-100 text-slate-600 px-6 py-3 rounded-xl font-black text-[11px] uppercase tracking-widest hover:bg-slate-200 transition-all disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button 
                  onClick={handleConfirmDelivery}
                  disabled={isProcessing}
                  className="flex-1 bg-emerald-600 text-white px-6 py-3 rounded-xl font-black text-[11px] uppercase tracking-widest hover:bg-emerald-500 shadow-lg shadow-emerald-600/30 transition-all disabled:opacity-50 flex justify-center items-center"
                >
                  {isProcessing ? (
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  ) : (
                    'Confirmar'
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Detalhes do Compromisso */}
      {detailModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl animate-in zoom-in-95 duration-300">
            <div className="p-8 space-y-6">
              <div className="flex justify-between items-start">
                <div>
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Detalhes do Compromisso</span>
                  <h3 className="text-2xl font-black text-slate-900 uppercase tracking-tight italic">{detailModal.clientName}</h3>
                </div>
                <button onClick={() => setDetailModal(null)} className="p-2 hover:bg-slate-100 rounded-xl transition-all">
                  <svg className="w-6 h-6 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div className="space-y-1 bg-slate-50 p-3 rounded-xl border border-slate-100">
                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">ID Orçamento</p>
                  <p className="font-mono font-bold text-slate-800">{detailModal.quoteId}</p>
                </div>
                <div className="space-y-1 bg-slate-50 p-3 rounded-xl border border-slate-100">
                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Valor Total</p>
                  <p className="font-bold text-slate-900 text-sm">{formatCurrency(detailModal.totalValue)}</p>
                </div>
                <div className="space-y-1 bg-slate-50 p-3 rounded-xl border border-slate-100">
                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Vendedor</p>
                  <p className="font-bold text-slate-800">{detailModal.sellerName || 'N/A'}</p>
                </div>
                <div className="space-y-1 bg-slate-50 p-3 rounded-xl border border-slate-100">
                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Data de Entrega</p>
                  <p className="font-bold text-slate-800">{formatDate(detailModal.deliveryDate)}</p>
                </div>
                {detailModal.romaneioEmitidoAt && (
                  <div className="space-y-1 bg-slate-50 p-3 rounded-xl border border-slate-100">
                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Emissão de Romaneio</p>
                    <p className="font-bold text-slate-800">{formatDate(detailModal.romaneioEmitidoAt)}</p>
                  </div>
                )}
                {detailModal.dataFinalizacao && (
                  <div className="space-y-1 bg-slate-50 p-3 rounded-xl border border-slate-100">
                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Data Finalização</p>
                    <p className="font-bold text-slate-800">{formatDate(detailModal.dataFinalizacao)}</p>
                  </div>
                )}
                {detailModal.dataArquivamento && (
                  <div className="space-y-1 bg-slate-50 p-3 rounded-xl border border-slate-100 col-span-2">
                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Data Arquivamento</p>
                    <p className="font-bold text-slate-800">{formatDate(detailModal.dataArquivamento)}</p>
                  </div>
                )}
              </div>

              <div className="space-y-1 bg-slate-50 p-3 rounded-xl border border-slate-100 text-xs">
                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Endereço de Entrega</p>
                <p className="font-medium text-slate-700">{getClientAddress(detailModal.clientId)}</p>
              </div>

              <div className="pt-4 border-t border-slate-100 flex gap-3">
                {detailModal.status === ProductionStatus.DELIVERED && (
                  <button
                    onClick={() => handleArchiveTask(detailModal)}
                    className="flex-1 bg-slate-900 text-white py-3 rounded-xl text-xs font-black uppercase tracking-widest hover:bg-slate-800 transition-all active:scale-95"
                  >
                    📦 Arquivar
                  </button>
                )}
                {detailModal.status === ProductionStatus.ARCHIVED && (
                  <button
                    onClick={() => handleUnarchiveTask(detailModal)}
                    className="flex-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all active:scale-95"
                  >
                    ↩️ Desarquivar
                  </button>
                )}
                <button
                  onClick={() => setDetailModal(null)}
                  className="flex-1 bg-slate-100 text-slate-600 py-3 rounded-xl text-xs font-black uppercase tracking-widest hover:bg-slate-200 transition-all"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default LogisticaEntregas;
