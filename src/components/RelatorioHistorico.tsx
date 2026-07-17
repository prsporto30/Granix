import React, { useState, useEffect } from 'react';
import { Quote, ProductionTask, Client, QuoteStatus, ProductionStatus } from '../types';
import { DataService, STORAGE_KEYS } from '../services/dataService';
import { maskCurrency } from '../utils/currency';

const RelatorioHistorico: React.FC = () => {
  const [historyItems, setHistoryItems] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedQuote, setSelectedQuote] = useState<Quote | null>(null);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [quotes, tasks, clients] = await Promise.all([
        DataService.getCollection<Quote>(STORAGE_KEYS.QUOTES),
        DataService.getCollection<ProductionTask>(STORAGE_KEYS.PRODUCTION),
        DataService.getCollection<Client>(STORAGE_KEYS.CLIENTS)
      ]);

      const closedQuotes = quotes.filter(q => 
        q.status === QuoteStatus.ARCHIVED
      );

      const items = closedQuotes.map(quote => {
        const task = tasks.find(t => t.quoteId === quote.id);
        const client = clients.find(c => c.id === quote.clientId);
        return {
          quote,
          task,
          clientName: client ? client.name : 'Cliente Desconhecido'
        };
      });

      // Ordenar por data mais recente
      items.sort((a, b) => new Date(b.quote.createdAt).getTime() - new Date(a.quote.createdAt).getTime());

      setHistoryItems(items);
    } catch (error) {
      console.error("Erro ao buscar histórico:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const formatDate = (isoString?: string | null) => {
    if (!isoString) return '-';
    return new Date(isoString).toLocaleDateString('pt-BR', {
      day: '2-digit', month: '2-digit', year: 'numeric'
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
        <div className="space-y-1 border-l-[8px] border-slate-900 pl-4">
          <h2 className="text-2xl font-black text-slate-900 uppercase tracking-tight italic leading-none">Histórico de Vendas</h2>
          <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">Relatório de Entregas e Orçamentos Concluídos</p>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-950 text-white text-[10px] uppercase tracking-widest font-black">
                <th className="p-4 whitespace-nowrap">Data da Venda</th>
                <th className="p-4 whitespace-nowrap">Cliente</th>
                <th className="p-4 whitespace-nowrap">Valor Total</th>
                <th className="p-4 whitespace-nowrap">Data da Entrega</th>
                <th className="p-4 whitespace-nowrap">Status</th>
                <th className="p-4 text-right whitespace-nowrap">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {historyItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400 font-medium text-sm">
                    Nenhum histórico encontrado.
                  </td>
                </tr>
              ) : (
                historyItems.map((item, index) => (
                  <tr key={index} className="hover:bg-slate-50 transition-colors group">
                    <td className="p-4 text-xs font-medium text-slate-600">{formatDate(item.quote.createdAt)}</td>
                    <td className="p-4 font-bold text-slate-900 text-sm uppercase">{item.clientName}</td>
                    <td className="p-4 font-black text-emerald-600 text-sm">{maskCurrency(item.quote.totalValue)}</td>
                    <td className="p-4 text-xs font-medium text-slate-600">
                      {item.task?.dataFinalizacao ? formatDate(item.task.dataFinalizacao) : (item.task?.status === ProductionStatus.DELIVERED ? 'Entregue' : 'Pendente')}
                    </td>
                    <td className="p-4">
                      <span className={`px-3 py-1 rounded-full text-[9px] font-black uppercase ${
                        item.quote.status === QuoteStatus.ARCHIVED ? 'bg-slate-100 text-slate-600' : 'bg-emerald-100 text-emerald-700'
                      }`}>
                        {item.quote.status}
                      </span>
                    </td>
                    <td className="p-4 text-right">
                      <button
                        onClick={() => setSelectedQuote(item.quote)}
                        className="bg-slate-100 text-slate-600 hover:bg-slate-900 hover:text-white px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 whitespace-nowrap"
                      >
                        Visualizar Detalhes
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Detalhes do Orçamento */}
      {selectedQuote && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto shadow-2xl animate-in zoom-in-95 duration-300">
            <div className="sticky top-0 bg-slate-950 px-6 py-4 flex justify-between items-center z-10">
              <div>
                <h3 className="text-white font-black uppercase tracking-widest text-xs italic">Detalhes do Orçamento</h3>
                <p className="text-emerald-400 text-[10px] font-mono mt-1">{selectedQuote.id}</p>
              </div>
              <button onClick={() => setSelectedQuote(null)} className="text-slate-400 hover:text-white transition-colors">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            
            <div className="p-6 space-y-6">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 flex justify-between items-center">
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Valor Total</p>
                  <p className="text-2xl font-black text-emerald-600">{maskCurrency(selectedQuote.totalValue)}</p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Data</p>
                  <p className="text-sm font-bold text-slate-900">{formatDate(selectedQuote.createdAt)}</p>
                </div>
              </div>

              <div className="space-y-4">
                <h4 className="text-xs font-black text-slate-900 uppercase tracking-widest border-b-2 border-slate-200 pb-2">Ambientes e Itens</h4>
                {(selectedQuote.environments || []).map((env, idx) => (
                  <div key={idx} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="bg-slate-100 px-4 py-2 border-b border-slate-200">
                      <h5 className="text-xs font-bold text-slate-800 uppercase">{env.name}</h5>
                    </div>
                    <div className="p-4 space-y-3">
                      {(env.items || []).map((item, iIdx) => (
                        <div key={iIdx} className="flex justify-between items-center text-sm border-b border-slate-50 pb-2 last:border-0 last:pb-0">
                          <span className="text-slate-600">{item.description}</span>
                          <span className="font-bold text-slate-900">{maskCurrency(item.finalPrice || 0)}</span>
                        </div>
                      ))}
                      {(env.finishes || []).map((finish, fIdx) => (
                        <div key={`f-${fIdx}`} className="flex justify-between items-center text-sm border-b border-slate-50 pb-2 last:border-0 last:pb-0">
                          <span className="text-slate-500 italic text-xs">Acabamento: {finish.description}</span>
                          <span className="font-bold text-slate-700 text-xs">{maskCurrency(finish.finalPrice || 0)}</span>
                        </div>
                      ))}
                      {(env.services || []).map((service, sIdx) => (
                        <div key={`s-${sIdx}`} className="flex justify-between items-center text-sm border-b border-slate-50 pb-2 last:border-0 last:pb-0">
                          <span className="text-slate-500 italic text-xs">Serviço: {service.description}</span>
                          <span className="font-bold text-slate-700 text-xs">{maskCurrency(service.finalPrice || 0)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default RelatorioHistorico;
