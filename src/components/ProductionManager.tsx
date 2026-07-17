
import React, { useState, useEffect, useMemo } from 'react';
import { ProductionStatus, ProductionTask, Quote, QuoteStatus, Client, User } from '../types';
import { DataService, STORAGE_KEYS } from '../services/dataService';
import { formatCurrency } from '../utils/currency';
import ProfessionalProposal from './ProfessionalProposal';

const ProductionManager: React.FC = () => {
  const [tasks, setTasks] = useState<ProductionTask[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedTask, setSelectedTask] = useState<ProductionTask | null>(null);
  const [newTaskText, setNewTaskText] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'kanban'>('list');
  const [selectedQuoteForProposal, setSelectedQuoteForProposal] = useState<Quote | null>(null);
  const [showProposal, setShowProposal] = useState(false);

  const columns = [
    { id: ProductionStatus.CLOSED_SALE, label: 'Venda Fechada', color: 'slate' },
    { id: ProductionStatus.CUTTING, label: 'Em Corte', color: 'blue' },
    { id: ProductionStatus.PRODUCTION, label: 'Em Produção', color: 'amber' },
    { id: ProductionStatus.DELIVERY, label: 'Entrega', color: 'indigo' },
    { id: ProductionStatus.PENDING, label: 'Pendente', color: 'red' },
    { id: ProductionStatus.FINISHED, label: 'Finalizado', color: 'emerald' },
  ];

  const phases = [
    { 
      id: 'waiting', 
      label: 'Aguardando', 
      color: 'border-slate-400', 
      statuses: [ProductionStatus.CLOSED_SALE, ProductionStatus.PENDING] 
    },
    { 
      id: 'cutting', 
      label: 'Corte', 
      color: 'border-blue-500', 
      statuses: [ProductionStatus.CUTTING] 
    },
    { 
      id: 'finishing', 
      label: 'Acabamento', 
      color: 'border-amber-500', 
      statuses: [ProductionStatus.PRODUCTION] 
    },
    { 
      id: 'ready', 
      label: 'Pronto', 
      color: 'border-emerald-500', 
      statuses: [ProductionStatus.FINISHED, ProductionStatus.DELIVERY] 
    },
  ];

  useEffect(() => {
    fetchTasks();
  }, []);

  const fetchTasks = async () => {
    setIsLoading(true);
    try {
      const [quotesData, tasksData, clientsData, usersData] = await Promise.all([
        DataService.getCollection<Quote>(STORAGE_KEYS.QUOTES),
        DataService.getCollection<ProductionTask>(STORAGE_KEYS.PRODUCTION),
        DataService.getCollection<Client>(STORAGE_KEYS.CLIENTS),
        DataService.getCollection<User>(STORAGE_KEYS.USERS)
      ]);

      setQuotes(quotesData || []);
      setClients(clientsData || []);
      setUsers(usersData || []);

      const closedQuoteIds = new Set(
        (quotesData || [])
          .filter(q => q.status === QuoteStatus.CLOSED)
          .map(q => q.id)
      );

      const validTasks = (tasksData || []).filter(t => closedQuoteIds.has(t.quoteId));
      setTasks(validTasks || []);
    } catch (error) {
      console.error("Error fetching production tasks:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleUpdateStatus = async (taskId: string, newStatus: ProductionStatus) => {
    const task = tasks.find(t => t.id === taskId);
    if (!task) return;

    try {
      const updatedTask = { ...task, status: newStatus, updatedAt: new Date().toISOString() };
      await DataService.syncItem(STORAGE_KEYS.PRODUCTION, updatedTask);
      setTasks(prev => prev.map(t => t.id === taskId ? updatedTask : t));
      if (selectedTask?.id === taskId) setSelectedTask(updatedTask);
    } catch (err) {
      alert("Erro ao mover card.");
    }
  };

  const saveTaskDetails = async (task: ProductionTask) => {
    try {
      await DataService.syncItem(STORAGE_KEYS.PRODUCTION, task);
      setTasks(prev => prev.map(t => t.id === task.id ? task : t));
    } catch (err) {
      alert("Erro ao salvar detalhes da tarefa.");
    }
  };

  const addTaskItem = () => {
    if (!selectedTask || !newTaskText.trim()) return;
    const updatedTask = {
      ...selectedTask,
      tasks: [...(selectedTask.tasks || []), { id: Date.now().toString(), text: newTaskText, completed: false }]
    };
    setSelectedTask(updatedTask);
    saveTaskDetails(updatedTask);
    setNewTaskText('');
  };

  const toggleTaskItem = (itemId: string) => {
    if (!selectedTask) return;
    const updatedTask = {
      ...selectedTask,
      tasks: (selectedTask.tasks || []).map(t => t.id === itemId ? { ...t, completed: !t.completed } : t)
    };
    setSelectedTask(updatedTask);
    saveTaskDetails(updatedTask);
  };

  const removeTaskItem = (itemId: string) => {
    if (!selectedTask) return;
    const updatedTask = {
      ...selectedTask,
      tasks: (selectedTask.tasks || []).filter(t => t.id !== itemId)
    };
    setSelectedTask(updatedTask);
    saveTaskDetails(updatedTask);
  };

  const getChecklistProgress = (task: ProductionTask) => {
    const total = task.tasks?.length || 0;
    const completed = task.tasks?.filter(t => t.completed).length || 0;
    return { total, completed, percent: total > 0 ? (completed / total) * 100 : 0 };
  };

  const groupedTasks = useMemo(() => {
    return phases.map(phase => {
      const phaseTasks = tasks.filter(t => phase.statuses.includes(t.status));
      const totalValue = phaseTasks.reduce((acc, t) => acc + (t.totalValue || 0), 0);
      return {
        ...phase,
        tasks: phaseTasks,
        totalValue,
        count: phaseTasks.length
      };
    });
  }, [tasks]);

  return (
    <div className="flex flex-col h-[calc(100vh-160px)] -mt-6">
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

      {/* Header */}
      <div className="flex justify-between items-center mb-6 border-l-[12px] border-slate-950 pl-5 shrink-0">
        <div>
          <h3 className="text-2xl font-black text-slate-950 tracking-tighter uppercase italic leading-none">Fluxo de Produção</h3>
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-[0.2em] mt-1 italic">Monitoramento Industrial Marmorize</p>
        </div>
        <div className="flex items-center gap-4">
          {/* Toggle View Mode */}
          <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 shadow-inner">
            <button 
              onClick={() => setViewMode('list')}
              className={`px-4 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${viewMode === 'list' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}
            >
              Lista
            </button>
            <button 
              onClick={() => setViewMode('kanban')}
              className={`px-4 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${viewMode === 'kanban' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}
            >
              Kanban
            </button>
          </div>

          {isLoading && (
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 border-2 border-slate-200 border-t-slate-950 rounded-full animate-spin"></div>
            </div>
          )}
          <button onClick={fetchTasks} className="bg-white border-2 border-slate-200 p-2.5 rounded-xl text-slate-400 hover:text-slate-900 transition-all shadow-sm">
             <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
          </button>
        </div>
      </div>

      {viewMode === 'list' ? (
        /* LIST VIEW */
        <div className="flex-1 overflow-y-auto pr-2 space-y-8 no-scrollbar">
          {groupedTasks.map(phase => (
            <div key={phase.id} className="space-y-4">
              <div className={`flex items-center justify-between p-3 border-l-8 ${phase.color} bg-slate-50 rounded-r-xl`}>
                <div className="flex items-center gap-4">
                  <h4 className="text-sm font-black text-slate-900 uppercase tracking-widest italic">{phase.label}</h4>
                  <span className="bg-white px-2 py-0.5 rounded-full text-[9px] font-black text-slate-400 border border-slate-200">
                    {phase.count} Projetos
                  </span>
                </div>
                <div className="text-right">
                  <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest italic">Total na Fase</p>
                  <p className="text-sm font-black text-slate-950">{formatCurrency(phase.totalValue)}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3">
                {phase.tasks?.map(task => {
                  const progress = getChecklistProgress(task);
                  return (
                    <div 
                      key={task.id}
                      onClick={() => setSelectedTask(task)}
                      className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition-all cursor-pointer group flex items-center justify-between"
                    >
                      <div className="flex-1 grid grid-cols-1 md:grid-cols-5 gap-4 items-center">
                        <div>
                          <p className="text-[7px] font-black text-slate-300 uppercase italic">#{task.quoteId}</p>
                          <h5 className="font-black text-slate-900 uppercase text-xs tracking-tight truncate">{task.clientName}</h5>
                        </div>
                        <div>
                          <p className="text-[7px] font-black text-slate-300 uppercase italic">Vendedor</p>
                          <p className="text-[10px] font-black text-slate-600 uppercase italic truncate">{task.sellerName}</p>
                        </div>
                        <div>
                          <p className="text-[7px] font-black text-slate-300 uppercase italic">Entrega</p>
                          <p className={`text-[10px] font-black uppercase italic ${task.deliveryDate && new Date(task.deliveryDate) < new Date() ? 'text-red-500' : 'text-slate-600'}`}>
                            {task.deliveryDate ? new Date(task.deliveryDate).toLocaleDateString() : 'Não Definida'}
                          </p>
                        </div>
                        <div>
                          <p className="text-[7px] font-black text-slate-300 uppercase italic">Valor</p>
                          <p className="text-xs font-black text-slate-950">{formatCurrency(task.totalValue)}</p>
                        </div>
                        <div className="pr-8">
                          <div className="flex justify-between items-center mb-1">
                            <p className="text-[7px] font-black text-slate-300 uppercase italic">Progresso Checklist</p>
                            <span className="text-[8px] font-black text-slate-400 italic">{progress.completed}/{progress.total}</span>
                          </div>
                          <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                            <div 
                              className="bg-emerald-500 h-full transition-all duration-500" 
                              style={{ width: `${progress.percent}%` }}
                            ></div>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                         <button
                           onClick={(e) => {
                             e.stopPropagation();
                             const q = quotes.find(quote => quote.id === task.quoteId);
                             if (q) {
                               setSelectedQuoteForProposal(q);
                               setShowProposal(true);
                             }
                           }}
                           className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                           title="Ver Orçamento Original"
                         >
                           <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                         </button>
                         <div className={`w-2 h-2 rounded-full ${phase.color.replace('border-', 'bg-')}`}></div>
                         <svg className="w-4 h-4 text-slate-300 group-hover:text-slate-950 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M9 5l7 7-7 7" /></svg>
                      </div>
                    </div>
                  );
                })}
                {phase.count === 0 && (
                  <div className="py-8 text-center border-2 border-dashed border-slate-100 rounded-xl">
                    <p className="text-[10px] font-black text-slate-300 uppercase italic tracking-widest">Nenhum projeto nesta fase</p>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* KANBAN VIEW (MIRROR / READ-ONLY) */
        <div className="flex-1 flex gap-4 overflow-x-auto pb-4 no-scrollbar scroll-smooth">
          {columns.map(col => (
            <div key={col.id} className="min-w-[300px] w-[300px] flex flex-col bg-slate-100/40 rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between mb-4 px-2">
                <h4 className="text-[9px] font-black uppercase tracking-[0.15em] text-slate-500 italic truncate">{col.label}</h4>
                <span className="bg-white px-2 py-0.5 rounded-full text-[9px] font-black text-slate-400 border border-slate-200 min-w-[24px] text-center">
                  {tasks.filter(t => t.status === col.id).length}
                </span>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto pr-1 custom-kanban-scroll">
                {tasks.filter(t => t.status === col.id).map(task => {
                  const progress = getChecklistProgress(task);
                  return (
                    <div key={task.id} 
                      onClick={() => setSelectedTask(task)}
                      className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 hover:shadow-md transition-all group cursor-pointer relative text-left"
                    >
                      <div className="flex justify-between items-start mb-2">
                        <p className="text-[7px] font-black text-slate-300 uppercase">#{task.quoteId}</p>
                        <p className="text-[7px] font-black text-emerald-600 uppercase italic truncate max-w-[100px]">{task.sellerName}</p>
                      </div>
                      <h5 className="font-black text-slate-900 uppercase text-[11px] tracking-tight mb-1 leading-tight line-clamp-2">{task.clientName}</h5>
                      
                      <div className="flex justify-between items-center mb-3">
                        <div>
                          <p className="text-[7px] font-black text-slate-300 uppercase italic">Entrega</p>
                          <p className={`text-[9px] font-black uppercase italic ${task.deliveryDate && new Date(task.deliveryDate) < new Date() ? 'text-red-500 font-black' : 'text-slate-600'}`}>
                            {task.deliveryDate ? new Date(task.deliveryDate).toLocaleDateString() : 'N/D'}
                          </p>
                        </div>
                        <p className="font-black text-slate-950 text-xs">{formatCurrency(task.totalValue)}</p>
                      </div>
                      
                      {progress.total > 0 && (
                        <div className="flex items-center gap-2 mb-3">
                           <div className="flex-1 bg-slate-100 h-1 rounded-full overflow-hidden">
                              <div className="bg-emerald-500 h-full transition-all" style={{ width: `${progress.percent}%` }}></div>
                           </div>
                           <span className="text-[8px] font-bold text-slate-400 whitespace-nowrap">{progress.completed}/{progress.total}</span>
                        </div>
                      )}
                      
                      <div className="flex justify-between items-center pt-3 border-t border-slate-50 mt-1">
                        <p className="text-[7px] font-bold text-slate-400 italic uppercase">Atualizado: {new Date(task.updatedAt).toLocaleDateString()}</p>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              const q = quotes.find(quote => quote.id === task.quoteId);
                              if (q) {
                                setSelectedQuoteForProposal(q);
                                setShowProposal(true);
                              }
                            }}
                            className="p-1 rounded text-slate-300 hover:bg-slate-50 hover:text-slate-900 transition-colors relative z-10"
                            title="Ver Orçamento Original"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                          </button>
                          <div className="w-2 h-2 rounded-full bg-slate-200"></div>
                        </div>
                      </div>
                      
                      {/* Overlay para indicar que é apenas leitura no Kanban */}
                      <div className="absolute inset-0 bg-white/0 group-hover:bg-white/5 transition-all pointer-events-none"></div>
                    </div>
                  );
                })}
                
                {tasks.filter(t => t.status === col.id).length === 0 && (
                  <div className="h-32 flex flex-col items-center justify-center opacity-10">
                     <div className="w-8 h-8 rounded-full border-2 border-dashed border-slate-400"></div>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal de Detalhamento (Permite edição de checklist e notas) */}
      {selectedTask && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[200] flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-5xl max-h-[90vh] rounded-xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 border border-slate-200 text-left">
             <div className="px-8 py-6 border-b bg-slate-50 flex justify-between items-center shrink-0">
                <div className="border-l-[10px] border-slate-950 pl-4">
                   <h4 className="font-black text-slate-950 text-xl uppercase tracking-tighter italic">Dossiê de Produção</h4>
                   <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Controle Cloud #{selectedTask.quoteId}</p>
                </div>
                <div className="flex items-center gap-4">
                  <button 
                    onClick={() => {
                      const q = quotes.find(quote => quote.id === selectedTask.quoteId);
                      if (q) {
                        setSelectedQuoteForProposal(q);
                        setShowProposal(true);
                      }
                    }}
                    className="bg-slate-900 text-white px-6 py-3 rounded-xl font-black uppercase text-[10px] tracking-widest hover:bg-slate-800 transition-all shadow-sm flex items-center gap-2"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                    Ver Orçamento
                  </button>
                  <button onClick={() => setSelectedTask(null)} className="bg-white p-3 rounded-xl text-slate-400 hover:text-red-500 shadow-sm border border-slate-200 transition-all">
                    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" /></svg>
                  </button>
                </div>
             </div>

             <div className="flex-1 overflow-y-auto p-8 space-y-8 no-scrollbar">
                <div className="grid grid-cols-1 md:grid-cols-5 gap-6 bg-slate-950 p-6 rounded-xl text-white shadow-xl">
                    <div className="space-y-1">
                        <p className="text-[8px] font-black text-emerald-400 uppercase tracking-widest italic">Cliente Final</p>
                        <p className="font-black text-sm uppercase truncate">{selectedTask.clientName}</p>
                    </div>
                    <div className="space-y-1">
                        <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest italic">Data de Entrega</p>
                        <input 
                          type="date" 
                          value={selectedTask.deliveryDate || ''}
                          onChange={(e) => {
                            const updated = { ...selectedTask, deliveryDate: e.target.value };
                            setSelectedTask(updated);
                            saveTaskDetails(updated);
                          }}
                          className={`bg-transparent font-black text-sm uppercase outline-none border-b border-dashed border-slate-700 focus:border-emerald-500 ${selectedTask.deliveryDate && new Date(selectedTask.deliveryDate) < new Date() ? 'text-red-500' : 'text-white'}`}
                        />
                    </div>
                    <div className="space-y-1">
                        <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest italic">Valor Contratado</p>
                        <p className="font-black text-sm">{formatCurrency(selectedTask.totalValue)}</p>
                    </div>
                    <div className="space-y-1">
                        <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest italic">Consultor de Vendas</p>
                        <p className="font-black text-sm uppercase">{selectedTask.sellerName}</p>
                    </div>
                    <div className="space-y-1">
                        <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest italic">Última Atualização</p>
                        <p className="font-black text-sm">{new Date(selectedTask.updatedAt).toLocaleString()}</p>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                   <div className="lg:col-span-7 space-y-6">
                      <div className="space-y-3">
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-3 border-l-4 border-slate-950 pl-3">Anotações Técnicas & Observações</label>
                        <textarea 
                          rows={10}
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl p-6 text-sm text-slate-700 outline-none focus:border-slate-950 transition-all shadow-inner leading-relaxed"
                          placeholder="Digite aqui as particularidades desta obra..."
                          value={selectedTask.notes}
                          onChange={(e) => {
                            const updated = { ...selectedTask, notes: e.target.value };
                            setSelectedTask(updated);
                            saveTaskDetails(updated);
                          }}
                        />
                      </div>
                   </div>

                   <div className="lg:col-span-5 space-y-6">
                      <div className="bg-white rounded-xl p-6 space-y-6 shadow-xl border border-slate-200">
                         <h5 className="text-[10px] font-black text-slate-950 uppercase tracking-widest italic border-l-4 border-emerald-500 pl-4">Checklist Industrial</h5>
                         
                         <div className="space-y-2">
                            {(selectedTask.tasks || []).map(t => (
                              <div key={t.id} className="flex items-center justify-between bg-slate-50 p-3 rounded-lg border border-slate-100 group">
                                <div className="flex items-center gap-3 flex-1">
                                   <button onClick={() => toggleTaskItem(t.id)} className={`w-5 h-5 rounded border transition-all flex items-center justify-center ${t.completed ? 'bg-emerald-600 border-emerald-600' : 'border-slate-300'}`}>
                                      {t.completed && <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" /></svg>}
                                   </button>
                                   <span className={`text-[10px] font-bold text-slate-700 uppercase ${t.completed ? 'line-through opacity-40' : ''}`}>{t.text}</span>
                                </div>
                                <button onClick={() => removeTaskItem(t.id)} className="text-red-400 opacity-0 group-hover:opacity-100 transition-opacity p-1.5 hover:bg-white rounded-lg">
                                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" /></svg>
                                </button>
                              </div>
                            ))}
                         </div>

                         <div className="flex gap-2">
                            <input 
                              type="text" 
                              className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-900 text-[11px] outline-none focus:border-emerald-500 transition-all font-bold uppercase"
                              placeholder="Nova tarefa..."
                              value={newTaskText}
                              onChange={e => setNewTaskText(e.target.value)}
                              onKeyDown={e => e.key === 'Enter' && addTaskItem()}
                            />
                            <button onClick={addTaskItem} className="bg-slate-950 text-white px-3 rounded-lg font-black text-[10px] uppercase hover:bg-emerald-600 active:scale-95 transition-all">Add</button>
                         </div>
                      </div>

                      <div className="bg-slate-50 p-6 rounded-xl border border-slate-200 space-y-4">
                        <h5 className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-3">Mover Estágio Industrial</h5>
                        <div className="grid grid-cols-2 gap-2">
                           {columns.map(c => (
                             <button 
                                key={c.id} 
                                onClick={() => handleUpdateStatus(selectedTask.id, c.id as ProductionStatus)}
                                className={`px-3 py-3 rounded-xl text-[9px] font-black uppercase tracking-widest border transition-all shadow-sm ${selectedTask.status === c.id ? 'bg-slate-950 text-white border-slate-950 shadow-md' : 'bg-white text-slate-400 border-slate-100 hover:border-slate-300'}`}
                             >
                                {c.label}
                             </button>
                           ))}
                        </div>
                      </div>
                   </div>
                </div>
             </div>
          </div>
        </div>
      )}

      <style>{`
        .custom-kanban-scroll::-webkit-scrollbar {
          width: 4px;
        }
        .custom-kanban-scroll::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-kanban-scroll::-webkit-scrollbar-thumb {
          background: #cbd5e1;
          border-radius: 10px;
        }
        .custom-kanban-scroll::-webkit-scrollbar-thumb:hover {
          background: #94a3b8;
        }
      `}</style>
    </div>
  );
};

export default ProductionManager;
