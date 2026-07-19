import React, { useState, useEffect } from 'react';
import { ProductionTask, Quote, Client, ProductionStatus, QuoteStatus } from '../types';
import { DataService, STORAGE_KEYS } from '../services/dataService';

const LogisticaEntregas: React.FC = () => {
  const [tasks, setTasks] = useState<ProductionTask[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [confirmModal, setConfirmModal] = useState<ProductionTask | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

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

      // Filtro: Tem romaneio emitido E não está entregue
      const pendingDeliveries = fetchedTasks.filter(
        t => t.romaneioEmitidoAt && t.status !== ProductionStatus.DELIVERED
      );

      setTasks(pendingDeliveries);
      setQuotes(fetchedQuotes);
      setClients(fetchedClients);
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
      const taskToUpdate = { ...confirmModal };
      taskToUpdate.status = ProductionStatus.DELIVERED;
      taskToUpdate.dataFinalizacao = new Date().toISOString();

      // Orçamento Vinculado
      const quoteToUpdate = quotes.find(q => q.id === taskToUpdate.quoteId);

      // Grava tarefa e orçamento atomicamente: se uma falhar, nenhuma é aplicada —
      // evita ficar com a tarefa marcada como entregue e o orçamento não arquivado.
      const batchItems: { key: string; item: any }[] = [
        { key: STORAGE_KEYS.PRODUCTION, item: taskToUpdate }
      ];
      if (quoteToUpdate) {
        batchItems.push({ key: STORAGE_KEYS.QUOTES, item: { ...quoteToUpdate, status: QuoteStatus.ARCHIVED } });
      }
      await DataService.batchSync(batchItems);

      // Atualizar estado local
      setTasks(tasks.filter(t => t.id !== taskToUpdate.id));
      setConfirmModal(null);
    } catch (error) {
      console.error("Erro ao confirmar entrega:", error);
      alert("Erro ao confirmar entrega: nada foi salvo (tarefa e orçamento continuam como antes). Verifique sua conexão e tente novamente.");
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
          <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">Controle de Romaneios Expedidos</p>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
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
              {tasks.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-400 font-medium text-sm">
                    Nenhuma entrega pendente no momento.
                  </td>
                </tr>
              ) : (
                tasks.map(task => (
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
      </div>

      {/* Modal de Confirmação */}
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
    </div>
  );
};

export default LogisticaEntregas;
