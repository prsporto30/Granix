
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  ProductionTask, 
  Quote, 
  ProductionStatus, 
  QuoteStatus,
  Client,
  User,
  Material
} from '../types';
import { DataService, STORAGE_KEYS } from '../services/dataService';
import { formatCurrency } from '../utils/currency';
import QuotePreview from './QuotePreview';
import QuoteManager from './QuoteManager';
import { ReceiptModal } from './ReceiptModal';
import ProfessionalProposal from './ProfessionalProposal';
import PieceMemoryModal from './PieceMemoryModal';

const STATUS_CONFIG: Record<string, { label: string; color: string; border: string; text: string; next: ProductionStatus | null; nextLabel: string; prev: ProductionStatus | null; prevLabel: string }> = {
  [ProductionStatus.CLOSED_SALE]: { label: 'Venda Fechada', color: 'bg-slate-100', border: 'border-slate-300', text: 'text-slate-700', next: ProductionStatus.CUTTING, nextLabel: 'Em Corte', prev: null, prevLabel: '' },
  [ProductionStatus.CUTTING]: { label: 'Em Corte', color: 'bg-blue-50', border: 'border-blue-200', text: 'text-blue-700', next: ProductionStatus.PRODUCTION, nextLabel: 'Em Acabamento', prev: ProductionStatus.CLOSED_SALE, prevLabel: 'Venda Fechada' },
  [ProductionStatus.PRODUCTION]: { label: 'Em Acabamento', color: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700', next: ProductionStatus.FINISHED, nextLabel: 'Pronto', prev: ProductionStatus.CUTTING, prevLabel: 'Em Corte' },
  [ProductionStatus.FINISHED]: { label: 'Pronto p/ Entrega', color: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-700', next: ProductionStatus.PENDING, nextLabel: 'Pendente', prev: ProductionStatus.PRODUCTION, prevLabel: 'Em Acabamento' },
  [ProductionStatus.PENDING]: { label: 'Pendente', color: 'bg-red-50', border: 'border-red-300', text: 'text-red-700', next: ProductionStatus.DELIVERY, nextLabel: 'Emitir Romaneio', prev: ProductionStatus.FINISHED, prevLabel: 'Pronto p/ Entrega' },
  // "Em Entrega" não avança mais por aqui — a confirmação final de entrega é feita na tela de Logística.
  [ProductionStatus.DELIVERY]: { label: 'Em Entrega', color: 'bg-indigo-50', border: 'border-indigo-200', text: 'text-indigo-700', next: null, nextLabel: '', prev: ProductionStatus.PENDING, prevLabel: 'Pendente' },
  [ProductionStatus.DELIVERED]: { label: 'Entregue', color: 'bg-green-100', border: 'border-green-300', text: 'text-green-800', next: null, nextLabel: '', prev: ProductionStatus.DELIVERY, prevLabel: 'Em Entrega' },
  [ProductionStatus.ARCHIVED]: { label: 'Arquivado', color: 'bg-slate-200', border: 'border-slate-400', text: 'text-slate-700', next: null, nextLabel: '', prev: ProductionStatus.DELIVERED, prevLabel: 'Entregue' },
};

interface CentroProducaoProps { 
  user: User;
  companyData?: { 
    name: string; 
    logo?: string; 
    address?: string; 
    contact?: string 
  } 
}

interface Observation {
  id: string;
  text: string;
  author: string;
  createdAt: string;
}

const parseNotes = (notes?: string): Observation[] => {
  if (!notes) return [];
  try {
    const parsed = JSON.parse(notes);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    if (notes.trim()) return [{
      id: '0',
      text: notes,
      author: 'Admin Granix',
      createdAt: new Date().toISOString()
    }];
    return [];
  }
};

const serializeNotes = (obs: Observation[]): string => JSON.stringify(obs);

const CentroProducao: React.FC<CentroProducaoProps> = ({ user, companyData }) => {
  const [activeTab, setActiveTab] = useState<'kanban' | 'calendar' | 'list' | 'archived'>('kanban');
  const [tasks, setTasks] = useState<ProductionTask[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmDelivery, setConfirmDelivery] = useState<ProductionTask | null>(null);
  const [selectedTask, setSelectedTask] = useState<ProductionTask | null>(null);
  const [romaneioTask, setRomaneioTask] = useState<ProductionTask | null>(null);
  const [osJob, setOsJob] = useState<{task: ProductionTask, type: 'corte' | 'acabamento'} | null>(null);
  const [obsModal, setObsModal] = useState<ProductionTask | null>(null);
  const [editTaskModal, setEditTaskModal] = useState<ProductionTask | null>(null);
  const [editSellerName, setEditSellerName] = useState('');
  const [editTotalValue, setEditTotalValue] = useState(0);
  const [editDeliveryDate, setEditDeliveryDate] = useState('');
  const [newObsText, setNewObsText] = useState('');
  const [currentDate, setCurrentDate] = useState(new Date());
  const [romaneioNotes, setRomaneioNotes] = useState('');
  const [viewingQuote, setViewingQuote] = useState<Quote | null>(null);
  const [unavailableQuoteMessage, setUnavailableQuoteMessage] = useState<{ title: string; text: string } | null>(null);
  const [editingQuoteId, setEditingQuoteId] = useState<string | null>(null);
  const [printingQuote, setPrintingQuote] = useState<Quote | null>(null);
  const [receiptTask, setReceiptTask] = useState<ProductionTask | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [printingProposal, setPrintingProposal] = useState<Quote | null>(null);
  const [pieceMemoryJob, setPieceMemoryJob] = useState<{ task?: ProductionTask; quote: Quote } | null>(null);
  
  // Estados de Filtro Avançado
  const [filterSearch, setFilterSearch] = useState('');
  const [filterSellerName, setFilterSellerName] = useState('');
  const [filterProductionStatus, setFilterProductionStatus] = useState<string>('ALL');
  const [filterDeliveryStartDate, setFilterDeliveryStartDate] = useState('');
  const [filterDeliveryEndDate, setFilterDeliveryEndDate] = useState('');
  const [filterDeliveryMonth, setFilterDeliveryMonth] = useState('');
  const [isFiltersExpanded, setIsFiltersExpanded] = useState(false);
  
  const kanbanRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!editingQuoteId) return;
    
    const interval = setInterval(async () => {
      const updated = await DataService.getDoc<Quote | null>(
        STORAGE_KEYS.QUOTES,
        editingQuoteId,
        null
      );
      if (!updated) return;
      
      const original = quotes.find(
        q => q.id === editingQuoteId
      );
      
      // Detectar que foi salvo: status virou PENDING
      // ou totalValue mudou
      if (
        updated.status === QuoteStatus.PENDING ||
        (original && updated.totalValue !== original.totalValue)
      ) {
        clearInterval(interval);
        
        // Sincronizar task com novo totalValue
        const task = tasks.find(
          t => t.quoteId === editingQuoteId
        );
        if (task && updated.totalValue !== task.totalValue) {
          const updatedTask = {
            ...task,
            totalValue: updated.totalValue,
            updatedAt: new Date().toISOString()
          };
          await DataService.syncItem(
            STORAGE_KEYS.PRODUCTION, updatedTask
          );
          setTasks(prev => prev.map(t =>
            t.quoteId === editingQuoteId
              ? updatedTask : t
          ));
        }
        
        // Atualizar quotes em memória
        setQuotes(prev => prev.map(q =>
          q.id === editingQuoteId ? updated : q
        ));
        
        // Fechar edição e abrir preview para impressão
        setEditingQuoteId(null);
        setPrintingQuote(updated);
      }
    }, 1500);
    
    return () => clearInterval(interval);
  }, [editingQuoteId, quotes, tasks]);

  const uniqueSellers = useMemo(() => {
    return Array.from(new Set(tasks.map(t => t.sellerName).filter(Boolean)));
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    return tasks.filter(t => {
      // 1. Filtro por Busca (Nome do Cliente, Código Orçamento ou Vendedor)
      if (filterSearch) {
        const query = filterSearch.toLowerCase();
        const matchesClient = t.clientName.toLowerCase().includes(query);
        const matchesQuote = t.quoteId.toLowerCase().includes(query);
        const matchesSeller = t.sellerName.toLowerCase().includes(query);
        if (!matchesClient && !matchesQuote && !matchesSeller) return false;
      }

      // 2. Filtro por Vendedor
      if (filterSellerName && t.sellerName !== filterSellerName) return false;

      // 3. Filtro por Status
      if (filterProductionStatus !== 'ALL' && t.status !== filterProductionStatus) return false;

      // 4. Filtro por Mês de Entrega
      if (filterDeliveryMonth && t.deliveryDate) {
        const [year, month] = filterDeliveryMonth.split('-');
        const deliveryDate = new Date(t.deliveryDate + 'T12:00:00');
        if (
          deliveryDate.getFullYear() !== parseInt(year) || 
          (deliveryDate.getMonth() + 1) !== parseInt(month)
        ) return false;
      }

      // 5. Filtro por Período de Entrega
      if (t.deliveryDate) {
        const tDate = new Date(t.deliveryDate + 'T00:00:00');
        tDate.setHours(0, 0, 0, 0);
        const deliveryTime = tDate.getTime();
        
        if (filterDeliveryStartDate) {
          const startDate = new Date(filterDeliveryStartDate + 'T00:00:00');
          startDate.setHours(0, 0, 0, 0);
          if (deliveryTime < startDate.getTime()) return false;
        }
        if (filterDeliveryEndDate) {
          const endDate = new Date(filterDeliveryEndDate + 'T00:00:00');
          endDate.setHours(23, 59, 59, 999);
          if (deliveryTime > endDate.getTime()) return false;
        }
      } else if (filterDeliveryStartDate || filterDeliveryEndDate || filterDeliveryMonth) {
        // Se houver filtro de data mas a task não tiver deliveryDate, desconsidera
        return false;
      }

      return true;
    });
  }, [tasks, filterSearch, filterSellerName, filterProductionStatus, filterDeliveryStartDate, filterDeliveryEndDate, filterDeliveryMonth]);

  const getWeekDays = (date: Date) => {
    const start = new Date(date);
    start.setDate(date.getDate() - date.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  };

  const renderCalendar = () => {
    const weekDays = getWeekDays(currentDate);
    
    return (
      <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden animate-in fade-in duration-500">
        <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div className="flex items-center gap-4">
            <button 
              onClick={() => {
                const d = new Date(currentDate);
                d.setDate(d.getDate() - 7);
                setCurrentDate(d);
              }}
              className="p-2 hover:bg-white rounded-xl border border-transparent hover:border-slate-200 transition-all"
            >
              <svg className="w-5 h-5 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
            </button>
            <h3 className="text-sm font-black uppercase tracking-widest text-slate-900 italic">
              {weekDays[0].toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}
            </h3>
            <button 
              onClick={() => {
                const d = new Date(currentDate);
                d.setDate(d.getDate() + 7);
                setCurrentDate(d);
              }}
              className="p-2 hover:bg-white rounded-xl border border-transparent hover:border-slate-200 transition-all"
            >
              <svg className="w-5 h-5 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
            </button>
          </div>
          <button 
            onClick={() => setCurrentDate(new Date())}
            className="text-[10px] font-black uppercase tracking-widest text-emerald-600 hover:text-emerald-700"
          >
            Hoje
          </button>
        </div>

        <div className="grid grid-cols-7 border-b border-slate-100">
          {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((day, i) => (
            <div key={day} className="p-4 text-center border-r border-slate-100 last:border-0 bg-slate-50/30">
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">{day}</p>
              <p className={`text-lg font-black tracking-tighter ${
                weekDays[i].toDateString() === new Date().toDateString() ? 'text-emerald-600' : 'text-slate-900'
              }`}>
                {weekDays[i].getDate()}
              </p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 min-h-[500px]">
          {weekDays.map((day, i) => {
            const dayStr = day.toISOString().split('T')[0];
            const dayTasks = filteredTasks.filter(t => t.deliveryDate === dayStr);

            return (
              <div key={i} className="p-2 border-r border-slate-100 last:border-0 hover:bg-slate-50/30 transition-colors space-y-2">
                {dayTasks.map(task => {
                  const config = STATUS_CONFIG[task.status];
                  return (
                    <button
                      key={task.id}
                      onClick={() => setSelectedTask(task)}
                      className={`w-full text-left p-2 rounded-xl border ${config.border} ${config.color} shadow-sm hover:shadow-md transition-all group`}
                    >
                      <p className={`text-[9px] font-black uppercase tracking-tighter truncate ${config.text}`}>
                        {task.clientName}
                      </p>
                      <div className="flex items-center justify-between mt-1">
                        <span className="text-[8px] font-bold text-slate-400">#{task.quoteId.slice(-4)}</span>
                        {task.status === ProductionStatus.DELIVERED && (
                          <span className="text-emerald-600 text-[10px]">✓</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const getInclusionDate = (task: ProductionTask): Date => {
    const parts = task.id.split('_');
    if (parts.length >= 3) {
      const tsStr = parts[parts.length - 1];
      const ts = parseInt(tsStr, 10);
      if (!isNaN(ts) && ts > 1000000000) {
        return new Date(ts);
      }
    }
    const quote = quotes.find(q => q.id === task.quoteId);
    if (quote && quote.createdAt) {
      return new Date(quote.createdAt);
    }
    if (quote && quote.deliveryDate) {
      return new Date(quote.deliveryDate);
    }
    if (task.updatedAt) {
      return new Date(task.updatedAt);
    }
    return new Date();
  };

  const renderList = () => {
    const stages = [
      ProductionStatus.CLOSED_SALE,
      ProductionStatus.CUTTING,
      ProductionStatus.PRODUCTION,
      ProductionStatus.FINISHED,
      ProductionStatus.PENDING,
      ProductionStatus.DELIVERED
    ];

    return (
      <div className="space-y-6 animate-in fade-in duration-500">
        {stages.map(status => {
          const config = STATUS_CONFIG[status];
          const rawTasks = filteredTasks.filter(t => t.status === status);
          
          // Ordenar pela data de inclusão decrescente (mais recentes primeiro)
          const sortedTasks = [...rawTasks].sort((a, b) => {
            const dateA = getInclusionDate(a).getTime();
            const dateB = getInclusionDate(b).getTime();
            return dateB - dateA;
          });

          return (
            <div key={status} className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
              {/* Estágio Header */}
              <div className={`p-5 px-6 border-b border-slate-100 flex items-center justify-between ${config.color}`}>
                <div className="flex items-center gap-3">
                  <h3 className={`font-black uppercase tracking-widest text-xs italic ${config.text}`}>
                    {config.label}
                  </h3>
                  <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full bg-white/70 border ${config.border} ${config.text}`}>
                    {sortedTasks.length} compromisso(s)
                  </span>
                </div>
              </div>

              {sortedTasks.length === 0 ? (
                <div className="p-8 text-center text-slate-400 text-xs font-black uppercase tracking-widest italic bg-slate-50/10">
                  Nenhum job neste estágio
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-100 text-[10px] font-black uppercase tracking-widest text-slate-400 bg-slate-50/50">
                        <th className="py-4 px-6">Cliente / Orçamento</th>
                        <th className="py-4 px-6">Data de Inclusão</th>
                        <th className="py-4 px-6">Prazo de Entrega</th>
                        <th className="py-4 px-6 text-right">Valor Total</th>
                        <th className="py-4 px-6 text-center">Observações</th>
                        <th className="py-4 px-6 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sortedTasks.map(task => {
                        const inclusionDate = getInclusionDate(task);
                        const isOverdue = task.status !== ProductionStatus.DELIVERED && 
                                         task.deliveryDate && new Date(task.deliveryDate) < new Date(new Date().setHours(0,0,0,0));
                        const urgencyBg = isOverdue ? 'bg-red-50 text-red-600 border-red-200' : 'bg-slate-50 text-slate-600 border-slate-200';
                        const obsCount = parseNotes(task.notes).length;

                        return (
                          <tr key={task.id} className="hover:bg-slate-50/50 transition-colors">
                            {/* Cliente / Orçamento */}
                            <td className="py-4 px-6 min-w-[200px]">
                              <p className="font-black text-slate-900 text-sm truncate uppercase tracking-tight leading-tight">
                                {task.clientName}
                              </p>
                              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">
                                ID #{task.quoteId.slice(-6)} • Vend: {task.sellerName}
                              </p>
                            </td>

                            {/* Data Inclusão */}
                            <td className="py-4 px-6 text-xs font-semibold text-slate-600 text-nowrap">
                              {inclusionDate.toLocaleDateString('pt-BR')}
                            </td>

                            {/* Prazo */}
                            <td className="py-4 px-6">
                              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold border ${urgencyBg} text-nowrap`}>
                                📅 {formatDate(task.deliveryDate)}
                                {isOverdue && <span className="text-red-600 animate-pulse text-[10px]">⚠️</span>}
                              </span>
                            </td>

                            {/* Valor Total */}
                            <td className="py-4 px-6 text-right font-black text-slate-900 text-sm">
                              {formatCurrency(task.totalValue)}
                            </td>

                            {/* Observações */}
                            <td className="py-4 px-6 text-center">
                              <button
                                onClick={() => setObsModal(task)}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border transition-all hover:bg-slate-100 ${
                                  obsCount > 0 
                                    ? 'bg-amber-50 text-amber-700 border-amber-200 font-bold' 
                                    : 'bg-slate-50 text-slate-400 border-slate-200'
                                }`}
                              >
                                <span className="text-[11px]">💬</span>
                                <span className="text-[10px] uppercase tracking-wider">{obsCount} obs</span>
                              </button>
                            </td>

                            {/* Ações */}
                            <td className="py-4 px-6 text-right">
                              <div className="flex items-center justify-end gap-2 flex-wrap">
                                {/* Botão Detalhes (Card principal) */}
                                <button
                                  onClick={() => setSelectedTask(task)}
                                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95"
                                  title="Detalhes do Compromisso"
                                >
                                  🔍 Detalhes
                                </button>

                                {/* Emitir Recibo */}
                                <button
                                  onClick={() => setReceiptTask(task)}
                                  className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 shadow-sm"
                                  title="Emitir Recibo de Pagamento"
                                >
                                  🧾 Recibo
                                </button>

                                {/* Ver Orçamento */}
                                <button
                                  onClick={() => handleViewQuote(task)}
                                  className="px-3 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-700 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95"
                                >
                                  📄 Orçamento
                                </button>

                                {/* Memória das Peças */}
                                <button
                                  onClick={() => handleOpenPieceMemory(task)}
                                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95"
                                  title="Consultar Memória de Cálculo e Construção das Peças"
                                >
                                  📐 Peças
                                </button>

                                {/* Arquivar para tarefas Entregues */}
                                {task.status === ProductionStatus.DELIVERED && (
                                  <button
                                    onClick={() => handleArchiveTask(task)}
                                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-800 text-slate-700 hover:text-white border border-slate-200 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 shadow-sm"
                                    title="Arquivar compromisso entregue"
                                  >
                                    📦 Arquivar
                                  </button>
                                )}

                                {/* Retornar para Orçamento se for Venda Fechada */}
                                {task.status === ProductionStatus.CLOSED_SALE && !task.quoteId.startsWith('import-') && quotes.find(q => q.id === task.quoteId) && (
                                  <button
                                    onClick={() => handleReturnToQuote(task)}
                                    className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-100 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95"
                                  >
                                    ↩️ Retornar p/ Orçamento
                                  </button>
                                )}

                                {/* OS corte / acabamento inline */}
                                {task.status === ProductionStatus.CUTTING && (
                                  <button
                                    onClick={() => setOsJob({ task, type: 'corte' })}
                                    className="px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-xl text-[10px] font-black uppercase tracking-widest border border-blue-100 transition-all active:scale-95"
                                  >
                                    🪨 OS Corte
                                  </button>
                                )}
                                {task.status === ProductionStatus.PRODUCTION && (
                                  <button
                                    onClick={() => setOsJob({ task, type: 'acabamento' })}
                                    className="px-3 py-1.5 bg-amber-50 text-amber-700 hover:bg-amber-100 rounded-xl text-[10px] font-black uppercase tracking-widest border border-amber-100 transition-all active:scale-95"
                                  >
                                    ⚙️ OS Acab.
                                  </button>
                                )}

                                {/* Voltar Status */}
                                {config.prev && (
                                  <button
                                    onClick={() => handleRegressStatus(task)}
                                    className="p-1 px-2 border border-slate-200 hover:bg-slate-100 rounded-xl text-slate-500 transition-all active:scale-95"
                                    title={`Voltar para ${config.prevLabel}`}
                                  >
                                    ‹
                                  </button>
                                )}

                                {/* Avançar Status */}
                                {config.next && (
                                  <button
                                    onClick={() => handleAdvanceStatus(task)}
                                    className="px-3 py-1.5 bg-slate-900 text-white hover:bg-slate-800 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95"
                                  >
                                    → {config.nextLabel}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const renderOS = () => {
    if (!osJob) return null;

    const { task, type } = osJob;
    const quote = quotes.find(q => q.id === task.quoteId);

    // Agrupar subpeças e suas composições (Tampo, Saia, Frontão, etc.) por material
    const materialsMap = new Map<string, {
      materialName: string;
      subpieces: {
        envName: string;
        itemDescription: string;
        pieceLabel: string;
        componentName: string;
        length: number;
        width: number;
        quantity: number;
        area: number;
      }[];
      totalArea: number;
    }>();

    quote?.environments.forEach(env => {
      env.items.forEach(item => {
        const mat = materials.find(m => m.id === item.materialId);
        const materialName = mat?.name || 'Material Desconhecido';

        if (!materialsMap.has(materialName)) {
          materialsMap.set(materialName, { materialName, subpieces: [], totalArea: 0 });
        }

        const group = materialsMap.get(materialName)!;
        const pieces = item.pieces || [];

        if (pieces.length === 0) {
          group.subpieces.push({
            envName: env.name,
            itemDescription: item.description || 'Item Técnico',
            pieceLabel: '',
            componentName: 'Área consolidada',
            length: 0,
            width: 0,
            quantity: 1,
            area: Number(item.area) || 0,
          });
          group.totalArea += Number(item.area) || 0;
        } else {
          pieces.forEach((p, pIdx) => {
            const pieceLabel = pieces.length > 1 ? `Peça ${pIdx + 1}` : '';
            const comps = p.compositionItems || [];
            if (comps.length > 0) {
              comps.forEach(comp => {
                group.subpieces.push({
                  envName: env.name,
                  itemDescription: item.description || 'Item Técnico',
                  pieceLabel,
                  componentName: comp.description || 'Parte',
                  length: Number(comp.length) || 0,
                  width: Number(comp.width) || 0,
                  quantity: Number(comp.quantity) || 1,
                  area: Number(comp.area) || 0,
                });
              });
            } else {
              group.subpieces.push({
                envName: env.name,
                itemDescription: item.description || 'Item Técnico',
                pieceLabel,
                componentName: '',
                length: Number(p.length) || 0,
                width: Number(p.width) || 0,
                quantity: 1,
                area: Number(p.area) || 0,
              });
            }
            group.totalArea += Number(p.area) || 0;
          });
        }
      });
    });

    const groups = Array.from(materialsMap.values());
    const totalStoneArea = groups.reduce((acc, g) => acc + g.totalArea, 0);

    const allFinishes = quote?.environments.flatMap(env =>
      env.finishes.map(f => ({ ...f, envName: env.name }))
    ) || [];

    const allServices = quote?.environments.flatMap(env =>
      env.services.map(s => ({ ...s, envName: env.name }))
    ) || [];

    return (
      <div className="fixed inset-0 bg-white z-[200] overflow-y-auto p-4 md:p-8">
        <style>
          {`
            @media print {
              body * { visibility: hidden; }
              #os-print, #os-print * { visibility: visible; }
              #os-print { position: absolute; left: 0; top: 0; width: 100%; }
              .no-print { display: none !important; }
            }
          `}
        </style>

        <div className="max-w-4xl mx-auto space-y-8 no-print">
          <div className="flex justify-between items-center">
            <button
              onClick={() => setOsJob(null)}
              className="px-6 py-2 rounded-xl font-black text-xs uppercase tracking-widest text-slate-500 bg-slate-100 hover:bg-slate-200 transition-all"
            >
              ← Voltar ao Centro de Produção
            </button>
            <button
              onClick={() => window.print()}
              className="px-8 py-3 rounded-xl font-black text-xs uppercase tracking-widest text-white bg-slate-900 hover:bg-slate-800 shadow-lg transition-all flex items-center gap-2"
            >
              🖨️ Imprimir OS
            </button>
          </div>
        </div>

        <div id="os-print" className="max-w-4xl mx-auto bg-white p-8 md:p-12 border border-slate-100 shadow-sm mt-8">
          {/* CABEÇALHO OS */}
          <div className="flex flex-col md:flex-row justify-between items-start gap-6 border-b-2 border-slate-900 pb-8 text-slate-900">
            <div className="space-y-2">
              {companyData?.logo && (
                <img src={companyData.logo} alt={companyData.name} className="h-16 object-contain" referrerPolicy="no-referrer" />
              )}
              <h1 className="text-xl font-black tracking-tighter uppercase italic">
                {companyData?.name || 'GRANIX'}
              </h1>
            </div>
            <div className="text-right space-y-1">
              <h2 className="text-xl font-black uppercase tracking-tight italic">
                ORDEM DE SERVIÇO — {type === 'corte' ? 'CORTE' : 'ACABAMENTO'}
              </h2>
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">OS Nº {task.id.toUpperCase()}</p>
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Emissão: {new Date().toLocaleDateString('pt-BR')}</p>
            </div>
          </div>

          {/* INFO CLIENTE/VENDEDOR */}
          <div className="py-6 grid grid-cols-2 md:grid-cols-3 gap-6 border-b border-slate-100">
            <div className="space-y-1">
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Cliente</p>
              <p className="text-sm font-black text-slate-900 uppercase tracking-tight">{task.clientName}</p>
            </div>
            <div className="space-y-1 border-l border-slate-50 pl-6">
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Vendedor</p>
              <p className="text-sm font-bold text-slate-700">{task.sellerName}</p>
            </div>
            <div className="space-y-1 border-l border-slate-50 pl-6 text-right">
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Previsão Entrega</p>
              <p className="text-sm font-black text-emerald-600 uppercase tracking-tight italic">
                {task.deliveryDate ? new Date(task.deliveryDate).toLocaleDateString('pt-BR') : 'A DEFINIR'}
              </p>
            </div>
          </div>

          {task.notes && parseNotes(task.notes).length > 0 && (
            <div className="py-4 border-b border-slate-100">
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic mb-3">Histórico de Observações</p>
              <div className="space-y-3">
                {parseNotes(task.notes).map((obs) => (
                  <div key={obs.id} className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-[9px] font-black text-slate-900 uppercase tracking-widest">{obs.author}</span>
                      <span className="text-[8px] font-bold text-slate-400">{new Date(obs.createdAt).toLocaleString('pt-BR')}</span>
                    </div>
                    <p className="text-[10px] font-medium text-slate-600 leading-relaxed">
                      {obs.text}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* LISTA DE PEÇAS GRUPADAS POR MATERIAL */}
          <div className="py-10 space-y-12">
            <h3 className="text-xs font-black text-slate-900 uppercase tracking-widest border-l-8 border-slate-900 pl-4 italic">
              Detalhamento de Peças e Cortes
            </h3>

            {groups.length > 0 ? groups.map((group, idx) => (
              <div key={idx} className="space-y-4 border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 text-white px-5 py-3">
                  <p className="text-sm font-black uppercase tracking-widest italic">{group.materialName}</p>
                  <div className="flex items-center gap-4 font-mono tabular-nums">
                    <span className="text-[11px] font-semibold text-slate-300">
                      Líquido: <strong className="text-white">{group.totalArea.toFixed(3)} m²</strong>
                    </span>
                    <span className="text-[11px] font-semibold text-emerald-300">
                      c/ 10% Perda: <strong className="text-emerald-200">{(group.totalArea * 1.1).toFixed(3)} m²</strong>
                    </span>
                  </div>
                </div>

                <div className="p-4">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="text-[9px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100">
                        <th className="pb-3 px-2">Ambiente / Item / Parte</th>
                        <th className="pb-3 text-right px-2">Comprimento</th>
                        <th className="pb-3 text-right px-2">Largura</th>
                        <th className="pb-3 text-center px-2">Qtd</th>
                        <th className="pb-3 text-right px-2">Área</th>
                      </tr>
                    </thead>
                    <tbody className="text-[11px] font-bold text-slate-700 divide-y divide-slate-100">
                      {group.subpieces.map((p, pIdx) => (
                        <tr key={pIdx} className="hover:bg-slate-50/50 transition-colors">
                          <td className="py-3 px-2">
                             <span className="text-slate-400 uppercase text-[9px] block mb-0.5">{p.envName}</span>
                             <span className="text-slate-900 block">{p.itemDescription}</span>
                             {(p.pieceLabel || p.componentName) && (
                               <span className="text-slate-500 text-[10px] font-semibold block mt-0.5">
                                 {[p.pieceLabel, p.componentName].filter(Boolean).join(' · ')}
                               </span>
                             )}
                          </td>
                          <td className="py-3 text-right px-2 font-mono tabular-nums">
                            {p.length > 0 ? `${p.length.toFixed(2)} m` : '—'}
                          </td>
                          <td className="py-3 text-right px-2 font-mono tabular-nums">
                            {p.width > 0 ? `${p.width.toFixed(2)} m` : '—'}
                          </td>
                          <td className="py-3 text-center px-2 font-mono tabular-nums text-slate-600">
                            {p.quantity}x
                          </td>
                          <td className="py-3 text-right px-2 font-mono tabular-nums font-black text-slate-900">
                            {p.area.toFixed(3)} m²
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )) : (
              <div className="py-12 text-center bg-slate-50 rounded-3xl border-2 border-dashed border-slate-200">
                <p className="text-slate-400 text-xs font-black uppercase tracking-widest italic">Nenhuma peça cadastrada neste orçamento</p>
              </div>
            )}
          </div>

          {/* ACABAMENTOS E SERVIÇOS */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-10 py-10 border-t border-slate-200">
            <div className="space-y-6">
              <h3 className="text-xs font-black text-slate-900 uppercase tracking-widest border-l-4 border-blue-500 pl-3 italic">Detalhamento de Acabamentos</h3>
              <div className="space-y-2">
                {allFinishes.length > 0 ? allFinishes.map((f, i) => (
                  <div key={i} className="flex justify-between items-center p-3 bg-slate-50 rounded-lg border border-slate-100">
                    <div>
                      <span className="text-[9px] font-black text-slate-400 uppercase block leading-none mb-1">[{f.envName}]</span>
                      <span className="text-[11px] font-bold text-slate-700">{f.description}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-xs font-black text-slate-900">{f.linearMeters.toFixed(2)}</span>
                      <span className="text-[10px] font-black text-slate-400 uppercase ml-1 italic">{f.unit || 'ML'}</span>
                    </div>
                  </div>
                )) : (
                  <p className="text-[10px] text-slate-400 italic">Sem acabamentos</p>
                )}
              </div>
            </div>

            <div className="space-y-6">
              <h3 className="text-xs font-black text-slate-900 uppercase tracking-widest border-l-4 border-amber-500 pl-3 italic">Serviços e Furações</h3>
              <div className="space-y-2">
                {allServices.length > 0 ? allServices.map((s, i) => (
                  <div key={i} className="flex justify-between items-center p-3 bg-slate-100/50 rounded-lg border border-slate-100">
                    <div>
                      <span className="text-[9px] font-black text-slate-400 uppercase block leading-none mb-1">[{s.envName}]</span>
                      <span className="text-[11px] font-bold text-slate-700">{s.description}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-xs font-black text-slate-900">{s.quantity}</span>
                      <span className="text-[10px] font-black text-slate-400 uppercase ml-1 italic">UND</span>
                    </div>
                  </div>
                )) : (
                  <p className="text-[10px] text-slate-400 italic">Sem serviços</p>
                )}
              </div>
            </div>
          </div>

          {/* RODAPÉ RESUMO */}
          <div className="bg-slate-950 p-8 rounded-3xl text-white flex flex-col md:flex-row justify-between items-center gap-6 mt-10">
            <div className="text-center md:text-left space-y-1">
              <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest italic leading-none">Total Geral de Pedra (M²)</p>
              <p className="text-4xl font-black italic tracking-tighter">{totalStoneArea.toFixed(2)} m²</p>
            </div>
            <div className="h-12 w-px bg-slate-800 hidden md:block"></div>
            <div className="text-center md:text-right space-y-1">
              <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest italic leading-none">Tipo de Operação</p>
              <p className="text-xl font-black uppercase italic text-emerald-400">{type === 'corte' ? 'CORTE E DIMENSIONAMENTO' : 'ACABAMENTO E POLIMENTO'}</p>
            </div>
          </div>

          {/* CAMPOS DE ASSINATURA - ESTILO INDUSTRIAL */}
          <div className="pt-20 mt-10 border-t-2 border-slate-100 font-mono">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-12 text-center">
              <div className="space-y-4">
                <div className="border-b-2 border-slate-900 w-full h-8"></div>
                <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest">Responsável pela execução</p>
              </div>
              <div className="space-y-4">
                <div className="bg-slate-50 rounded-lg p-3 border border-slate-100 text-[11px] font-bold text-slate-400">
                  _____ / _____ / _____
                </div>
                <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest">Data de Início</p>
              </div>
              <div className="space-y-4">
                <div className="bg-slate-50 rounded-lg p-3 border border-slate-100 text-[11px] font-bold text-slate-400">
                  _____ / _____ / _____
                </div>
                <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest">Data de Conclusão</p>
              </div>
            </div>
            
            <div className="mt-16 pt-8 border-t border-slate-50 text-[8px] text-slate-300 uppercase tracking-widest text-center">
              GRANIX CLOUD - SISTEMA DE GESTÃO INDUSTRIAL PARA MARMORARIAS - OS GERADA DIGITALMENTE
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderObservationModal = () => {
    if (!obsModal) return null;

    const observations = parseNotes(obsModal.notes);

    const handleSaveObs = async () => {
      if (!newObsText.trim()) return;

      const newObs: Observation = {
        id: Date.now().toString(),
        text: newObsText.trim(),
        author: 'Admin Granix',
        createdAt: new Date().toISOString()
      };

      const updatedObsArr = [...observations, newObs];
      const serialized = serializeNotes(updatedObsArr);

      const updatedTask: ProductionTask = {
        ...obsModal,
        notes: serialized,
        updatedAt: new Date().toISOString()
      };

      try {
        await DataService.syncItem(STORAGE_KEYS.PRODUCTION, updatedTask);
        setTasks(prev => prev.map(t => t.id === updatedTask.id ? updatedTask : t));
        setObsModal(updatedTask);
        setNewObsText('');
      } catch (error) {
        console.error('Erro ao salvar observação:', error);
        alert('Erro ao salvar observação. Verifique sua conexão e tente novamente.');
      }
    };

    return (
      <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[300] flex items-center justify-center p-4">
        <div className="bg-white rounded-[32px] w-full max-w-[500px] shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
          <div className="p-6 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-black uppercase tracking-widest text-slate-900 italic">
              Observações — {obsModal.clientName}
            </h3>
            <button
              onClick={() => setObsModal(null)}
              className="p-2 hover:bg-slate-100 rounded-xl transition-all"
            >
              <svg className="w-5 h-5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div className="p-6">
            <div className="max-h-[300px] overflow-y-auto mb-6 pr-2 space-y-4">
              {observations.length === 0 ? (
                <p className="text-center py-8 text-xs font-black text-slate-300 uppercase tracking-widest italic">
                  Nenhuma observação registrada ainda.
                </p>
              ) : (
                observations.map((obs, idx) => (
                  <div key={obs.id} className="space-y-1">
                    <div className="flex justify-between items-center">
                      <span className="text-[10px] font-black text-slate-900 uppercase tracking-widest leading-none">
                        {obs.author}
                      </span>
                      <span className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">
                        {new Date(obs.createdAt).toLocaleString('pt-BR')}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-600 leading-relaxed bg-slate-50 p-4 rounded-2xl border border-slate-100">
                      {obs.text}
                    </p>
                    {idx < observations.length - 1 && <div className="h-px bg-slate-50 w-full my-4" />}
                  </div>
                ))
              )}
            </div>

            <div className="space-y-3 pt-6 border-t border-slate-100">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic pl-1">
                Nova observação:
              </label>
              <textarea
                value={newObsText}
                onChange={(e) => setNewObsText(e.target.value)}
                placeholder="Digite uma observação sobre este job..."
                className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-slate-900 outline-none transition-all resize-none"
                rows={3}
              />
              <button
                onClick={handleSaveObs}
                disabled={!newObsText.trim()}
                className="w-full py-4 rounded-2xl font-black text-xs uppercase tracking-widest text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 disabled:bg-slate-200 transition-all active:scale-[0.98]"
              >
                Salvar Observação
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const handlePrintRomaneio = async () => {
    if (romaneioTask && !romaneioTask.romaneioEmitidoAt) {
      const updatedTask: ProductionTask = {
        ...romaneioTask,
        romaneioEmitidoAt: new Date().toISOString()
      };
      try {
        await DataService.syncItem(STORAGE_KEYS.PRODUCTION, updatedTask);
        setTasks(prev => prev.map(t => t.id === updatedTask.id ? updatedTask : t));
        setRomaneioTask(updatedTask);
      } catch (error) {
        console.error('Erro ao registrar emissão do romaneio:', error);
        alert('Não foi possível registrar a emissão do romaneio (ele não vai aparecer na Logística). Verifique sua conexão e tente novamente antes de imprimir.');
        return;
      }
    }
    window.print();
  };

  const renderRomaneio = () => {
    if (!romaneioTask) return null;

    const client = clients.find(c => c.id === romaneioTask.clientId);
    const quote = quotes.find(q => q.id === romaneioTask.quoteId);

    return (
      <div className="fixed inset-0 bg-white z-[200] overflow-y-auto p-4 md:p-8">
        <style>
          {`
            @media print {
              body * { visibility: hidden; }
              #romaneio-print, #romaneio-print * { visibility: visible; }
              #romaneio-print { position: absolute; left: 0; top: 0; width: 100%; }
              .no-print { display: none !important; }
            }
          `}
        </style>

        <div className="max-w-4xl mx-auto space-y-8 no-print">
          <div className="flex justify-between items-center">
            <button
              onClick={() => setRomaneioTask(null)}
              className="px-6 py-2 rounded-xl font-black text-xs uppercase tracking-widest text-slate-500 bg-slate-100 hover:bg-slate-200 transition-all"
            >
              ← Voltar ao Centro de Produção
            </button>
            <button
              onClick={handlePrintRomaneio}
              className="px-8 py-3 rounded-xl font-black text-xs uppercase tracking-widest text-white bg-emerald-600 hover:bg-emerald-500 shadow-lg shadow-emerald-200 transition-all flex items-center gap-2"
            >
              🖨️ Imprimir Romaneio
            </button>
          </div>
        </div>

        <div id="romaneio-print" className="max-w-4xl mx-auto bg-white p-8 md:p-12 border border-slate-100 shadow-sm mt-8">
          {/* CABEÇALHO */}
          <div className="flex flex-col md:flex-row justify-between items-start gap-6 border-b-2 border-slate-900 pb-8">
            <div className="space-y-2">
              {companyData?.logo ? (
                <img src={companyData.logo} alt={companyData.name} className="h-16 object-contain" referrerPolicy="no-referrer" />
              ) : (
                <h1 className="text-2xl font-black tracking-tighter text-slate-900 uppercase italic">{companyData?.name || 'GRANIX'}</h1>
              )}
              <div className="text-[10px] font-bold text-slate-500 uppercase tracking-widest leading-relaxed">
                <p>{companyData?.address}</p>
                <p>{companyData?.contact}</p>
              </div>
            </div>
            <div className="text-right space-y-1">
              <h2 className="text-xl font-black text-slate-900 uppercase tracking-tight italic">Romaneio de Entrega</h2>
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Nº {romaneioTask.id.slice(-8).toUpperCase()}</p>
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Emissão: {new Date().toLocaleDateString('pt-BR')}</p>
            </div>
          </div>

          {/* DADOS DO CLIENTE */}
          <div className="py-8 grid grid-cols-1 md:grid-cols-2 gap-8 border-b border-slate-100">
            <div className="space-y-1">
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Destinatário</p>
              <p className="text-lg font-black text-slate-900 uppercase tracking-tight">{romaneioTask.clientName}</p>
            </div>
            <div className="space-y-1">
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Contato</p>
              <p className="text-sm font-bold text-slate-700">{client?.phone || 'N/A'} | {client?.email || 'N/A'}</p>
            </div>
          </div>

          {/* ITENS ENTREGUES */}
          <div className="py-8 space-y-8">
            <h3 className="text-xs font-black text-slate-900 uppercase tracking-widest border-l-4 border-slate-900 pl-3 italic">Itens do Pedido</h3>
            
            {quote?.environments.map((env, idx) => (
              <div key={idx} className="space-y-4">
                <div className="bg-slate-50 p-3 rounded-lg">
                  <p className="text-[10px] font-black text-slate-900 uppercase tracking-widest">{env.name}</p>
                </div>
                
                <table className="w-full text-left">
                  <thead>
                    <tr className="text-[9px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100">
                      <th className="pb-2">Descrição / Material</th>
                      <th className="pb-2 text-right">Qtd / Medida</th>
                      <th className="pb-2 text-right">Unitário</th>
                      <th className="pb-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="text-[11px] font-bold text-slate-700">
                    {env.items.map((item, iIdx) => (
                      <tr key={iIdx} className="border-b border-slate-50">
                        <td className="py-3">{item.description}</td>
                        <td className="py-3 text-right">{item.area.toFixed(2)} m²</td>
                        <td className="py-3 text-right">{formatCurrency(item.finalUnitPrice || 0)}</td>
                        <td className="py-3 text-right">{formatCurrency(item.finalPrice || 0)}</td>
                      </tr>
                    ))}
                    {env.finishes.map((finish, fIdx) => (
                      <tr key={`f-${fIdx}`} className="border-b border-slate-50 italic text-slate-500">
                        <td className="py-3 pl-4">└ {finish.description}</td>
                        <td className="py-3 text-right">{finish.linearMeters.toFixed(2)} ml</td>
                        <td className="py-3 text-right">{formatCurrency(finish.finalUnitPrice || 0)}</td>
                        <td className="py-3 text-right">{formatCurrency(finish.finalPrice || 0)}</td>
                      </tr>
                    ))}
                    {env.services.map((service, sIdx) => (
                      <tr key={`s-${sIdx}`} className="border-b border-slate-50 text-emerald-600">
                        <td className="py-3 pl-4">✦ {service.description}</td>
                        <td className="py-3 text-right">{service.quantity}</td>
                        <td className="py-3 text-right">{formatCurrency(service.finalUnitPrice || 0)}</td>
                        <td className="py-3 text-right">{formatCurrency(service.finalPrice || 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>

          {/* TOTAL */}
          <div className="flex justify-end pt-8 border-t-2 border-slate-900">
            <div className="text-right space-y-1">
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Valor Total Entregue</p>
              <p className="text-3xl font-black text-slate-900 tracking-tighter">{formatCurrency(romaneioTask.totalValue)}</p>
            </div>
          </div>

          {/* RODAPÉ */}
          <div className="mt-16 space-y-12">
            <div className="space-y-2 no-print">
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Observações de Entrega</p>
              <textarea
                value={romaneioNotes}
                onChange={(e) => setRomaneioNotes(e.target.value)}
                placeholder="Ex: Entregue sem avarias, conferido pelo cliente..."
                className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-slate-900 outline-none transition-all"
                rows={3}
              />
            </div>
            
            {romaneioNotes && (
              <div className="hidden print:block space-y-2">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Observações</p>
                <p className="text-sm font-medium text-slate-700">{romaneioNotes}</p>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-12 pt-12">
              <div className="space-y-8">
                <p className="text-[10px] font-black text-slate-900 uppercase tracking-widest text-center">Declaração</p>
                <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                  Recebi os itens descritos neste romaneio em perfeita condição de acabamento e integridade, 
                  conforme o pedido original.
                </p>
              </div>
              <div className="space-y-8">
                <div className="border-b border-slate-900 w-full h-12"></div>
                <div className="flex justify-between text-[9px] font-black text-slate-400 uppercase tracking-widest">
                  <span>Assinatura do Cliente</span>
                  <span>Data: ___/___/___</span>
                </div>
                <div className="pt-4">
                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest italic">Nome Legível:</p>
                  <div className="border-b border-slate-100 w-full h-6"></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [allTasks, allQuotes, allClients, allUsers, allMaterials] = await Promise.all([
        DataService.getCollection<ProductionTask>(STORAGE_KEYS.PRODUCTION),
        DataService.getCollection<Quote>(STORAGE_KEYS.QUOTES),
        DataService.getCollection<Client>(STORAGE_KEYS.CLIENTS),
        DataService.getCollection<User>(STORAGE_KEYS.USERS),
        DataService.getCollection<Material>(STORAGE_KEYS.MATERIALS)
      ]);

      // Auto-create tasks for approved quotes without a task
      const approvedQuotes = allQuotes.filter(q => q.status === QuoteStatus.APPROVED);
      const tasksToCreate: ProductionTask[] = [];

      for (const quote of approvedQuotes) {
        const exists = allTasks.find(t => t.quoteId === quote.id);
        if (!exists) {
          const client = allClients.find(c => c.id === quote.clientId);
          const seller = allUsers.find(u => u.id === quote.sellerId);

          const newTask: ProductionTask = {
            id: `prod_${quote.id}_${Date.now()}`,
            quoteId: quote.id,
            clientId: quote.clientId,
            clientName: client?.name || 'Cliente Desconhecido',
            totalValue: quote.totalValue,
            status: ProductionStatus.CLOSED_SALE,
            updatedAt: new Date().toISOString(),
            sellerName: seller?.name || 'N/A',
            notes: '',
            tasks: [],
            deliveryDate: quote.deliveryDate || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
          };
          await DataService.syncItem(STORAGE_KEYS.PRODUCTION, newTask);
          tasksToCreate.push(newTask);
        }
      }

      setTasks([...allTasks, ...tasksToCreate]);
      setQuotes(allQuotes);
      setClients(allClients);
      setMaterials(allMaterials);
      setUsers(allUsers);
    } catch (error) {
      console.error('Erro ao carregar dados de produção:', error);
      alert('Erro ao carregar dados de produção. Verifique sua conexão e recarregue a página.');
    } finally {
      setLoading(false);
    }
  };

  const handleAdvanceStatus = async (task: ProductionTask) => {
    const config = STATUS_CONFIG[task.status];
    if (!config || !config.next) return;

    if (config.next === ProductionStatus.DELIVERY) {
      setConfirmDelivery(task);
      return;
    }

    await updateTaskStatus(task, config.next);
  };

  const handleRegressStatus = async (task: ProductionTask) => {
    const config = STATUS_CONFIG[task.status];
    if (!config || !config.prev) return;

    await updateTaskStatus(task, config.prev);
  };

  const handleEditTask = (task: ProductionTask) => {
    setEditTaskModal(task);
    setEditSellerName(task.sellerName || '');
    setEditTotalValue(task.totalValue || 0);
    setEditDeliveryDate(task.deliveryDate || '');
  };

  const handleSaveEdit = async () => {
    if (!editTaskModal) return;

    const updatedTask: ProductionTask = {
      ...editTaskModal,
      sellerName: editSellerName,
      totalValue: editTotalValue,
      deliveryDate: editDeliveryDate,
      updatedAt: new Date().toISOString()
    };

    try {
      await DataService.syncItem(STORAGE_KEYS.PRODUCTION, updatedTask);
      setTasks(prev => prev.map(t => t.id === updatedTask.id ? updatedTask : t));
      setEditTaskModal(null);
    } catch (error) {
      console.error('Erro ao salvar edição do card:', error);
      alert('Erro ao salvar as alterações do card. Verifique sua conexão e tente novamente.');
    }
  };

  const handleReturnToQuote = async (task: ProductionTask) => {
    if (!window.confirm(`Deseja realmente retornar esta venda fechada para orçamento? O card de produção será removido e o orçamento voltará a ser um Rascunho para edição na aba de Orçamentos.`)) {
      return;
    }
    
    try {
      const quote = quotes.find(q => q.id === task.quoteId);
      if (quote) {
        const updatedQuote: Quote = {
          ...quote,
          status: QuoteStatus.DRAFT
        };
        await DataService.syncItem(STORAGE_KEYS.QUOTES, updatedQuote);
        setQuotes(prev => prev.map(q => q.id === quote.id ? updatedQuote : q));
      }

      await DataService.deleteItem(STORAGE_KEYS.PRODUCTION, task.id);
      setTasks(prev => prev.filter(t => t.id !== task.id));
      
      alert("Venda retornada para Orçamento com sucesso! Agora você pode editá-la e re-aprovar na aba de Orçamentos.");
    } catch (error) {
      console.error("Erro ao retornar venda para orçamento:", error);
      alert("Ocorreu um erro ao retornar a venda para orçamento.");
    }
  };

  const handleViewQuote = (task: ProductionTask) => {
    if (task.quoteId.startsWith('import-')) {
      setUnavailableQuoteMessage({
        title: "Orçamento não disponível",
        text: "Este pedido foi importado do sistema anterior (Trello). Consulte o orçamento no Drive da empresa."
      });
      return;
    }

    const quote = quotes.find(q => q.id === task.quoteId);
    if (!quote) {
      setUnavailableQuoteMessage({
        title: "Orçamento não disponível",
        text: "Orçamento não encontrado no sistema."
      });
      return;
    }

    setViewingQuote(quote);
  };

  const handleOpenPieceMemory = (task: ProductionTask) => {
    if (task.quoteId.startsWith('import-')) {
      setUnavailableQuoteMessage({
        title: "Memória das peças não disponível",
        text: "Este pedido foi importado do sistema anterior (Trello). Consulte os detalhes das peças no Drive da empresa."
      });
      return;
    }

    const quote = quotes.find(q => q.id === task.quoteId);
    if (!quote) {
      setUnavailableQuoteMessage({
        title: "Memória das peças não disponível",
        text: "Orçamento vinculado não encontrado no sistema."
      });
      return;
    }

    setPieceMemoryJob({ task, quote });
  };

  const updateTaskStatus = async (task: ProductionTask, newStatus: ProductionStatus) => {
    const updatedTask: ProductionTask = {
      ...task,
      status: newStatus,
      updatedAt: new Date().toISOString()
    };

    try {
      await DataService.syncItem(STORAGE_KEYS.PRODUCTION, updatedTask);
      setTasks(prev => prev.map(t => t.id === task.id ? updatedTask : t));
      
      if (newStatus === ProductionStatus.DELIVERY) {
        setRomaneioTask(updatedTask);
      }
      
      setConfirmDelivery(null);
    } catch (error) {
      console.error('Erro ao atualizar status:', error);
      alert('Erro ao atualizar o status. Verifique sua conexão e tente novamente.');
    }
  };

  const handleArchiveTask = async (task: ProductionTask) => {
    if (!window.confirm(`Deseja arquivar o compromisso de "${task.clientName}"?`)) {
      return;
    }

    const updatedTask: ProductionTask = {
      ...task,
      status: ProductionStatus.ARCHIVED,
      dataArquivamento: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    try {
      await DataService.syncItem(STORAGE_KEYS.PRODUCTION, updatedTask);
      setTasks(prev => prev.map(t => t.id === task.id ? updatedTask : t));
      if (selectedTask?.id === task.id) {
        setSelectedTask(null);
      }
      alert('Compromisso arquivado com sucesso!');
    } catch (error) {
      console.error('Erro ao arquivar compromisso:', error);
      alert('Erro ao arquivar compromisso. Tente novamente.');
    }
  };

  const handleUnarchiveTask = async (task: ProductionTask) => {
    if (!window.confirm(`Deseja desarquivar o compromisso de "${task.clientName}"? Ele voltará para a lista de entregues.`)) {
      return;
    }

    const updatedTask: ProductionTask = {
      ...task,
      status: ProductionStatus.DELIVERED,
      updatedAt: new Date().toISOString()
    };

    try {
      await DataService.syncItem(STORAGE_KEYS.PRODUCTION, updatedTask);
      setTasks(prev => prev.map(t => t.id === task.id ? updatedTask : t));
      if (selectedTask?.id === task.id) {
        setSelectedTask(updatedTask);
      }
      alert('Compromisso desarquivado com sucesso!');
    } catch (error) {
      console.error('Erro ao desarquivar compromisso:', error);
      alert('Erro ao desarquivar compromisso. Tente novamente.');
    }
  };

  const renderArchivedTab = () => {
    const archivedTasks = tasks.filter(t => t.status === ProductionStatus.ARCHIVED);
    
    // Filtra por busca se houver
    const filteredArchived = archivedTasks.filter(t => {
      if (!filterSearch) return true;
      const q = filterSearch.toLowerCase();
      return (
        t.clientName.toLowerCase().includes(q) ||
        t.quoteId.toLowerCase().includes(q) ||
        (t.sellerName && t.sellerName.toLowerCase().includes(q))
      );
    });

    const totalArchivedValue = filteredArchived.reduce((acc, t) => acc + (t.totalValue || 0), 0);

    return (
      <div className="space-y-6 animate-in fade-in duration-500">
        {/* Banner Informativo */}
        <div className="bg-slate-900 rounded-3xl p-6 text-white flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-xl">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xl">📁</span>
              <h3 className="text-xl font-black uppercase tracking-tight italic">Compromissos Arquivados</h3>
            </div>
            <p className="text-xs text-slate-400 font-medium">
              Histórico de compromissos finalizados e arquivados no sistema.
            </p>
          </div>
          <div className="flex items-center gap-6 bg-slate-800/80 px-6 py-3 rounded-2xl border border-slate-700/60">
            <div>
              <p className="text-[9px] font-black uppercase tracking-widest text-slate-400 italic">Total Arquivados</p>
              <p className="text-lg font-black text-emerald-400">{filteredArchived.length} compromisso(s)</p>
            </div>
            <div className="w-px h-8 bg-slate-700"></div>
            <div>
              <p className="text-[9px] font-black uppercase tracking-widest text-slate-400 italic">Valor Acumulado</p>
              <p className="text-lg font-black text-white">{formatCurrency(totalArchivedValue)}</p>
            </div>
          </div>
        </div>

        {/* Tabela de Arquivados */}
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
          {filteredArchived.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto text-slate-400 text-2xl">
                📁
              </div>
              <p className="text-sm font-black text-slate-400 uppercase tracking-widest italic">
                Nenhum compromisso arquivado encontrado.
              </p>
              <p className="text-xs text-slate-400">
                Os compromissos que estão na lista de entregues podem ser arquivados clicando no botão "📦 Arquivar".
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 text-[10px] font-black uppercase tracking-widest text-slate-400 bg-slate-50/50">
                    <th className="py-4 px-6">Cliente / ID Orçamento</th>
                    <th className="py-4 px-6">Vendedor</th>
                    <th className="py-4 px-6">Data Arquivamento</th>
                    <th className="py-4 px-6 text-right">Valor Total</th>
                    <th className="py-4 px-6 text-center">Observações</th>
                    <th className="py-4 px-6 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredArchived.map(task => {
                    const obsCount = parseNotes(task.notes).length;
                    return (
                      <tr key={task.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="py-4 px-6">
                          <p className="font-black text-slate-900 text-sm uppercase tracking-tight">
                            {task.clientName}
                          </p>
                          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">
                            ID #{task.quoteId.slice(-6)}
                          </p>
                        </td>
                        <td className="py-4 px-6 text-xs font-bold text-slate-600">
                          {task.sellerName || 'N/A'}
                        </td>
                        <td className="py-4 px-6 text-xs font-semibold text-slate-600">
                          {formatDate(task.dataArquivamento || task.updatedAt)}
                        </td>
                        <td className="py-4 px-6 text-right font-black text-slate-900 text-sm">
                          {formatCurrency(task.totalValue)}
                        </td>
                        <td className="py-4 px-6 text-center">
                          <button
                            onClick={() => setObsModal(task)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border transition-all hover:bg-slate-100 ${
                              obsCount > 0 
                                ? 'bg-amber-50 text-amber-700 border-amber-200 font-bold' 
                                : 'bg-slate-50 text-slate-400 border-slate-200'
                            }`}
                          >
                            <span className="text-[11px]">💬</span>
                            <span className="text-[10px] uppercase tracking-wider">{obsCount} obs</span>
                          </button>
                        </td>
                        <td className="py-4 px-6 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={() => setSelectedTask(task)}
                              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95"
                              title="Ver dados do compromisso arquivado"
                            >
                              🔍 Detalhes
                            </button>
                            <button
                              onClick={() => handleViewQuote(task)}
                              className="px-3 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-700 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95"
                              title="Ver Orçamento"
                            >
                              📄 Orçamento
                            </button>
                            <button
                              onClick={() => handleOpenPieceMemory(task)}
                              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95"
                              title="Consultar Memória de Cálculo e Construção das Peças"
                            >
                              📐 Peças
                            </button>
                            <button
                              onClick={() => handleUnarchiveTask(task)}
                              className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95"
                              title="Restaurar para a lista de entregues"
                            >
                              ↩️ Desarquivar
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  };

  const getUrgencyColor = (dateStr: string | undefined, status: ProductionStatus) => {
    if (status === ProductionStatus.DELIVERED || !dateStr) return 'border-slate-200';
    
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const deliveryDate = new Date(dateStr);
    deliveryDate.setHours(0, 0, 0, 0);
    
    const diffTime = deliveryDate.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays < 0) return 'border-red-500';
    if (diffDays <= 1) return 'border-amber-500';
    return 'border-emerald-500';
  };

  const formatDate = (dateStr: string | undefined) => {
    if (!dateStr) return 'N/A';
    return new Date(dateStr).toLocaleDateString('pt-BR');
  };

  const columns = [
    ProductionStatus.CLOSED_SALE,
    ProductionStatus.CUTTING,
    ProductionStatus.PRODUCTION,
    ProductionStatus.FINISHED,
    ProductionStatus.PENDING,
    ProductionStatus.DELIVERED
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-slate-900"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {renderRomaneio()}
      {renderOS()}
      {renderObservationModal()}
      
      {/* TEMPORARY EDIT MODAL */}
      {editTaskModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[400] flex items-center justify-center p-4">
          <div className="bg-white rounded-[32px] w-full max-w-[500px] shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-black uppercase tracking-widest text-slate-900 italic">
                Editar Job — {editTaskModal.clientName}
              </h3>
              <button
                onClick={() => setEditTaskModal(null)}
                className="p-2 hover:bg-slate-100 rounded-xl transition-all"
              >
                <svg className="w-5 h-5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="p-8 space-y-6">
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic pl-1">Vendedor:</label>
                <input
                  type="text"
                  value={editSellerName}
                  onChange={(e) => setEditSellerName(e.target.value)}
                  className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-slate-900 outline-none transition-all"
                />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic pl-1">Valor Total (R$):</label>
                <input
                  type="number"
                  value={editTotalValue}
                  onChange={(e) => setEditTotalValue(Number(e.target.value))}
                  className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-slate-900 outline-none transition-all"
                />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic pl-1">Data de Entrega:</label>
                <input
                  type="date"
                  value={editDeliveryDate}
                  onChange={(e) => setEditDeliveryDate(e.target.value)}
                  className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-slate-900 outline-none transition-all"
                />
              </div>

              <button
                onClick={handleSaveEdit}
                className="w-full py-4 rounded-2xl font-black text-xs uppercase tracking-widest text-white bg-slate-900 hover:bg-slate-800 transition-all active:scale-[0.98] shadow-lg shadow-slate-200"
              >
                Salvar Alterações
              </button>
            </div>
          </div>
        </div>
      )}
      
      {/* HEADER & TABS COMPACTOS */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex bg-slate-100 p-1 rounded-xl w-full sm:w-auto overflow-x-auto no-scrollbar">
          <button
            onClick={() => setActiveTab('kanban')}
            className={`px-3 sm:px-5 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wider transition-all whitespace-nowrap ${
              activeTab === 'kanban' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            📋 Kanban
          </button>
          <button
            onClick={() => setActiveTab('calendar')}
            className={`px-3 sm:px-5 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wider transition-all whitespace-nowrap ${
              activeTab === 'calendar' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            📅 Calendário
          </button>
          <button
            onClick={() => setActiveTab('list')}
            className={`px-3 sm:px-5 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wider transition-all whitespace-nowrap ${
              activeTab === 'list' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            📝 Lista
          </button>
          <button
            onClick={() => setActiveTab('archived')}
            className={`px-3 sm:px-5 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wider transition-all flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'archived' ? 'bg-slate-900 text-white shadow-2xs' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <span>📁 Arquivados</span>
            {tasks.filter(t => t.status === ProductionStatus.ARCHIVED).length > 0 && (
              <span className={`px-1.5 py-0.2 rounded-full text-[9px] font-extrabold ${
                activeTab === 'archived' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
              }`}>
                {tasks.filter(t => t.status === ProductionStatus.ARCHIVED).length}
              </span>
            )}
          </button>
        </div>

        <button 
          onClick={loadData}
          className="self-end sm:self-auto flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-slate-500 hover:text-slate-900 transition-all py-1 px-2 rounded-lg hover:bg-slate-100"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
          Atualizar
        </button>
      </div>

      {/* BARRA DE FILTROS AVANÇADOS ULTRA-COMPACTA */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden mb-1">
        <button 
          onClick={() => setIsFiltersExpanded(!isFiltersExpanded)}
          className="w-full flex items-center justify-between p-2.5 px-3.5 hover:bg-slate-50 transition-colors"
        >
          <div className="flex items-center gap-2">
            <svg className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-300 ${isFiltersExpanded ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" /></svg>
            <h4 className="text-[11px] font-bold text-slate-700 uppercase tracking-wider text-left">Filtros de Produção</h4>
          </div>
          {!isFiltersExpanded && (
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar max-w-[60%] justify-end">
              {filterSearch && <span className="bg-slate-100 px-1.5 py-0.5 rounded text-[9px] font-bold text-slate-600 uppercase border border-slate-200 truncate max-w-[100px]">🔍 {filterSearch}</span>}
              {filterSellerName && <span className="bg-slate-100 px-1.5 py-0.5 rounded text-[9px] font-bold text-slate-600 uppercase border border-slate-200 truncate max-w-[100px]">👤 {filterSellerName}</span>}
              {filterProductionStatus !== 'ALL' && <span className="bg-slate-100 px-1.5 py-0.5 rounded text-[9px] font-bold text-slate-600 uppercase border border-slate-200 truncate">{STATUS_CONFIG[filterProductionStatus]?.label}</span>}
              {filterDeliveryMonth && <span className="bg-slate-100 px-1.5 py-0.5 rounded text-[9px] font-bold text-slate-600 uppercase border border-slate-200">📅 {filterDeliveryMonth}</span>}
            </div>
          )}
        </button>
        
        {isFiltersExpanded && (
          <div className="px-4 pb-4 space-y-3 animate-in fade-in slide-in-from-top-2 duration-200 border-t border-slate-100 pt-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {/* Filtro por Busca */}
              <div className="space-y-1">
                <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block text-left">Buscar Cliente / ID / Vendedor</label>
                <input 
                  type="text" 
                  placeholder="Ex: Nome do cliente ou ID"
                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900 transition-all text-left"
                  value={filterSearch}
                  onChange={e => setFilterSearch(e.target.value)}
                />
              </div>

              {/* Filtro por Vendedor */}
              <div className="space-y-1">
                <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block text-left">Vendedor</label>
                <select 
                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900 transition-all appearance-none cursor-pointer text-left"
                  value={filterSellerName}
                  onChange={e => setFilterSellerName(e.target.value)}
                >
                  <option value="">Todos os Vendedores</option>
                  {uniqueSellers.map(seller => (
                    <option key={seller} value={seller}>{seller}</option>
                  ))}
                </select>
              </div>

              {/* Filtro por Estágio de Produção */}
              <div className="space-y-1">
                <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block text-left">Estágio de Produção</label>
                <select 
                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900 transition-all appearance-none cursor-pointer text-left"
                  value={filterProductionStatus}
                  onChange={e => setFilterProductionStatus(e.target.value)}
                >
                  <option value="ALL">Todos os Estágios</option>
                  {Object.keys(STATUS_CONFIG).map(status => (
                    <option key={status} value={status}>{STATUS_CONFIG[status].label}</option>
                  ))}
                </select>
              </div>

              {/* Filtro por Mês de Entrega */}
              <div className="space-y-1">
                <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block text-left">Mês de Entrega</label>
                <input 
                  type="month" 
                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900 transition-all text-left"
                  value={filterDeliveryMonth}
                  onChange={e => {
                    setFilterDeliveryMonth(e.target.value);
                    if (e.target.value) {
                      setFilterDeliveryStartDate('');
                      setFilterDeliveryEndDate('');
                    }
                  }}
                />
              </div>

              {/* Botão Limpar */}
              <div className="flex items-end">
                <button 
                  onClick={() => {
                    setFilterSearch('');
                    setFilterSellerName('');
                    setFilterProductionStatus('ALL');
                    setFilterDeliveryStartDate('');
                    setFilterDeliveryEndDate('');
                    setFilterDeliveryMonth('');
                  }}
                  className="w-full bg-slate-100 text-slate-600 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider hover:bg-slate-200 transition-all border border-slate-200"
                >
                  Limpar Filtros
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <div className="space-y-1">
                <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block text-left">Período de Entrega (Início)</label>
                <input 
                  type="date" 
                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900 transition-all text-left"
                  value={filterDeliveryStartDate}
                  onChange={e => {
                    setFilterDeliveryStartDate(e.target.value);
                    if (e.target.value) setFilterDeliveryMonth('');
                  }}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block text-left">Período de Entrega (Término)</label>
                <input 
                  type="date" 
                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900 transition-all text-left"
                  value={filterDeliveryEndDate}
                  onChange={e => {
                    setFilterDeliveryEndDate(e.target.value);
                    if (e.target.value) setFilterDeliveryMonth('');
                  }}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* CONTENT AREA */}
      {activeTab === 'kanban' ? (
        <div className="min-w-0">
          {/* Navegação de Colunas e Kanban Responsivo Trello */}
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 italic">
              Visão Kanban Mobile (Puxe p/ o lado)
            </span>
            <div className="flex gap-1.5">
              <button
                 onClick={() => kanbanRef.current?.scrollBy({ left: -280, behavior: 'smooth' })}
                 className="bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg px-2.5 py-1 text-xs font-bold transition-all border border-slate-200"
                 title="Rolar Coluna para Esquerda"
              >
                ‹
              </button>
              <button
                 onClick={() => kanbanRef.current?.scrollBy({ left: 280, behavior: 'smooth' })}
                 className="bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg px-2.5 py-1 text-xs font-bold transition-all border border-slate-200"
                 title="Rolar Coluna para Direita"
              >
                ›
              </button>
            </div>
          </div>

          <div 
            ref={kanbanRef} 
            className="flex overflow-x-auto snap-x snap-mandatory pb-4 gap-3 custom-scrollbar min-h-[68vh] select-none"
          >
            {columns.map(status => {
              const config = STATUS_CONFIG[status];
              const columnTasks = filteredTasks.filter(t => t.status === status);

              return (
                <div key={status} className="flex-shrink-0 w-[82vw] max-w-[285px] sm:w-72 md:w-80 snap-center flex flex-col gap-2 bg-slate-100/70 p-2.5 rounded-2xl border border-slate-200/80 h-fit max-h-[calc(100vh-210px)] overflow-y-auto">
                  {/* COLUMN HEADER */}
                  <div className={`sticky top-0 bg-white/90 backdrop-blur-xs z-10 p-2.5 px-3 rounded-xl border-b-2 ${config.border} flex items-center justify-between shadow-2xs mb-0.5`}>
                    <h3 className={`font-black uppercase tracking-wider text-[11px] ${config.text}`}>
                      {config.label}
                    </h3>
                    <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-slate-100 border ${config.border} ${config.text}`}>
                      {columnTasks.length}
                    </span>
                  </div>

                  {/* COLUMN CARDS (TRELLO STYLE COMPACT CARDS) */}
                  <div className="flex flex-col gap-2">
                    {columnTasks.map(task => {
                      const urgencyBorder = getUrgencyColor(task.deliveryDate, task.status);
                      
                      const today = new Date();
                      today.setHours(0, 0, 0, 0);
                      let isOverdue = false;
                      let isToday = false;
                      
                      if (task.status !== ProductionStatus.DELIVERED && task.deliveryDate) {
                        const dDate = new Date(task.deliveryDate);
                        dDate.setHours(0, 0, 0, 0);
                        const diffDays = Math.ceil((dDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
                        if (diffDays < 0) isOverdue = true;
                        else if (diffDays === 0) isToday = true;
                      }
                      
                      const notesCount = parseNotes(task.notes).length;

                      return (
                        <div 
                          key={task.id}
                          onClick={() => setSelectedTask(task)}
                          className={`bg-white rounded-xl p-3 shadow-2xs border-l-4 ${urgencyBorder} border-t border-r border-b border-slate-200 hover:border-slate-300 hover:shadow-sm transition-all cursor-pointer group flex flex-col gap-2 relative active:scale-[0.99]`}
                        >
                          {/* Nome do Cliente & ID */}
                          <div className="flex items-start justify-between gap-1.5">
                            <h4 className="font-bold text-slate-900 text-xs sm:text-sm uppercase tracking-tight leading-tight line-clamp-1 flex-1">
                              {task.clientName}
                            </h4>
                            <span className="text-[10px] font-mono font-bold text-slate-400 shrink-0">
                              #{task.quoteId.slice(-4)}
                            </span>
                          </div>

                          {/* Badges: Prazo / Vendedor / Comentários */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            {/* Etiqueta Vendedor */}
                            {task.sellerName && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-semibold border border-slate-200/80">
                                <span>👤</span>
                                <span className="truncate max-w-[85px]">{task.sellerName}</span>
                              </span>
                            )}

                            {/* Prazo & Sinalização em cores de Atrasado */}
                            {task.deliveryDate ? (
                              isOverdue ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-red-100 text-red-700 text-[10px] font-bold border border-red-200">
                                  <span className="animate-pulse">⚠️</span>
                                  <span>{formatDate(task.deliveryDate)} (Atrasado)</span>
                                </span>
                              ) : isToday ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold border border-amber-200">
                                  <span>📅</span>
                                  <span>Hoje ({formatDate(task.deliveryDate)})</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-medium border border-slate-200/80">
                                  <span>📅</span>
                                  <span>{formatDate(task.deliveryDate)}</span>
                                </span>
                              )
                            ) : (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-50 text-slate-400 text-[10px] font-medium border border-slate-200/60">
                                <span>📅</span>
                                <span>Sem prazo</span>
                              </span>
                            )}

                            {/* Existência de Comentário */}
                            {notesCount > 0 && (
                              <span 
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setObsModal(task);
                                }}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-sky-50 text-sky-700 hover:bg-sky-100 text-[10px] font-bold border border-sky-200 transition-colors"
                                title="Ver/Adicionar Observações"
                              >
                                <span>💬</span>
                                <span>{notesCount}</span>
                              </span>
                            )}
                          </div>

                          {/* Valor e Setas de enviar para frente ou para trás */}
                          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 mt-0.5">
                            <span className="text-xs font-black text-slate-900 tracking-tight">
                              {formatCurrency(task.totalValue)}
                            </span>

                            <div className="flex items-center gap-1">
                              {config.prev && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleRegressStatus(task);
                                  }}
                                  title={`Voltar para ${config.prevLabel}`}
                                  className="p-1 px-2 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black transition-all active:scale-90 border border-slate-200/80 flex items-center justify-center"
                                >
                                  ←
                                </button>
                              )}
                              {config.next && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleAdvanceStatus(task);
                                  }}
                                  title={`Avançar para ${config.nextLabel}`}
                                  className="p-1 px-2.5 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition-all active:scale-90 flex items-center gap-1"
                                >
                                  <span>→</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    {columnTasks.length === 0 && (
                      <div className="border-2 border-dashed border-slate-200 rounded-xl h-24 flex items-center justify-center bg-white/40">
                        <p className="text-[10px] font-black text-slate-300 uppercase tracking-widest italic">Sem jobs</p>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : activeTab === 'calendar' ? (
        renderCalendar()
      ) : activeTab === 'list' ? (
        renderList()
      ) : (
        renderArchivedTab()
      )}

      {/* MODAL DE DETALHES E AÇÕES DO CARD (TRELLO CARD MODAL) */}
      {selectedTask && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-[110] flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200 my-auto border border-slate-100">
            <div className="p-5 sm:p-6 space-y-5">
              {/* Header do Modal */}
              <div className="flex justify-between items-start gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic"># Orçamento: {selectedTask.quoteId}</span>
                    <div className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border ${STATUS_CONFIG[selectedTask.status].border} ${STATUS_CONFIG[selectedTask.status].color} ${STATUS_CONFIG[selectedTask.status].text}`}>
                      {STATUS_CONFIG[selectedTask.status].label}
                    </div>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-black text-slate-900 uppercase tracking-tight italic">{selectedTask.clientName}</h3>
                </div>
                <button 
                  onClick={() => setSelectedTask(null)} 
                  className="p-2 hover:bg-slate-100 rounded-xl transition-all text-slate-400 hover:text-slate-600"
                >
                  <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>

              {/* Grid de Informações */}
              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200/80">
                <div>
                  <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider italic">Valor Total</p>
                  <p className="text-base font-black text-slate-900 tracking-tight">{formatCurrency(selectedTask.totalValue)}</p>
                </div>
                <div>
                  <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider italic">Vendedor</p>
                  <p className="text-sm font-bold text-slate-800 truncate">{selectedTask.sellerName || 'N/A'}</p>
                </div>
                <div>
                  <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider italic">Data de Entrega</p>
                  <p className="text-sm font-bold text-slate-800">{formatDate(selectedTask.deliveryDate)}</p>
                </div>
                <div>
                  <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider italic">Observações</p>
                  <p className="text-sm font-bold text-slate-800">{parseNotes(selectedTask.notes).length} comentários</p>
                </div>
                {selectedTask.dataArquivamento && (
                  <div className="col-span-2 pt-2 border-t border-slate-200/60">
                    <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider italic">Data do Arquivamento</p>
                    <p className="text-xs font-bold text-slate-800">{formatDate(selectedTask.dataArquivamento)}</p>
                  </div>
                )}
              </div>

              {/* Botões de Ações do Card */}
              <div className="space-y-2">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Ações do Job</p>
                <div className="grid grid-cols-2 gap-2">
                  {/* OS de Corte */}
                  {selectedTask.status === ProductionStatus.CUTTING && (
                    <button
                      onClick={() => {
                        const task = selectedTask;
                        setSelectedTask(null);
                        setOsJob({ task, type: 'corte' });
                      }}
                      className="col-span-2 bg-blue-50 text-blue-700 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider hover:bg-blue-100 transition-all border border-blue-200 flex items-center justify-center gap-2 active:scale-98 shadow-2xs"
                    >
                      🪨 Emitir OS de Corte
                    </button>
                  )}

                  {/* OS de Acabamento */}
                  {selectedTask.status === ProductionStatus.PRODUCTION && (
                    <button
                      onClick={() => {
                        const task = selectedTask;
                        setSelectedTask(null);
                        setOsJob({ task, type: 'acabamento' });
                      }}
                      className="col-span-2 bg-amber-50 text-amber-700 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider hover:bg-amber-100 transition-all border border-amber-200 flex items-center justify-center gap-2 active:scale-98 shadow-2xs"
                    >
                      ⚙️ Emitir OS de Acabamento
                    </button>
                  )}

                  <button
                    onClick={() => {
                      const task = selectedTask;
                      setSelectedTask(null);
                      setObsModal(task);
                    }}
                    className="bg-slate-100 text-slate-700 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-slate-200 transition-all border border-slate-200 flex items-center justify-center gap-2 active:scale-98"
                  >
                    💬 Observações ({parseNotes(selectedTask.notes).length})
                  </button>

                  <button
                    onClick={() => {
                      handleViewQuote(selectedTask);
                    }}
                    className="bg-slate-100 text-slate-700 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-slate-200 transition-all border border-slate-200 flex items-center justify-center gap-2 active:scale-98"
                  >
                    📄 Ver Orçamento
                  </button>

                  <button
                    onClick={() => {
                      const task = selectedTask;
                      setSelectedTask(null);
                      handleOpenPieceMemory(task);
                    }}
                    className="col-span-2 bg-slate-900 text-white py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-slate-800 transition-all flex items-center justify-center gap-2 active:scale-98 shadow-2xs"
                  >
                    📐 Memória das Peças (Pedido / Corte)
                  </button>

                  <button
                    onClick={() => {
                      const task = selectedTask;
                      setSelectedTask(null);
                      setReceiptTask(task);
                    }}
                    className="bg-sky-50 text-sky-700 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-sky-100 transition-all border border-sky-200 flex items-center justify-center gap-2 active:scale-98"
                  >
                    🧾 Emitir Recibo
                  </button>

                  <button
                    onClick={() => {
                      const task = selectedTask;
                      setSelectedTask(null);
                      handleEditTask(task);
                    }}
                    className="bg-slate-100 text-slate-700 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-slate-200 transition-all border border-slate-200 flex items-center justify-center gap-2 active:scale-98"
                  >
                    ✏️ Editar Card
                  </button>

                  {selectedTask.status === ProductionStatus.CLOSED_SALE && !selectedTask.quoteId.startsWith('import-') && quotes.find(q => q.id === selectedTask.quoteId) && (
                    <button
                      onClick={() => {
                        const task = selectedTask;
                        setSelectedTask(null);
                        handleReturnToQuote(task);
                      }}
                      className="col-span-2 bg-red-50 text-red-700 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-red-100 transition-all border border-red-200 flex items-center justify-center gap-2 active:scale-98"
                    >
                      ↩️ Retornar para Orçamento
                    </button>
                  )}

                  {selectedTask.status === ProductionStatus.DELIVERED && (
                    <button
                      onClick={() => {
                        const task = selectedTask;
                        setSelectedTask(null);
                        handleArchiveTask(task);
                      }}
                      className="col-span-2 bg-slate-900 text-white py-3 rounded-xl text-xs font-black uppercase tracking-wider hover:bg-slate-800 transition-all flex items-center justify-center gap-2 active:scale-98 shadow-md"
                    >
                      📦 Arquivar Job
                    </button>
                  )}

                  {selectedTask.status === ProductionStatus.ARCHIVED && (
                    <button
                      onClick={() => {
                        const task = selectedTask;
                        setSelectedTask(null);
                        handleUnarchiveTask(task);
                      }}
                      className="col-span-2 bg-emerald-50 text-emerald-700 py-3 rounded-xl text-xs font-black uppercase tracking-wider hover:bg-emerald-100 transition-all border border-emerald-200 flex items-center justify-center gap-2 active:scale-98"
                    >
                      ↩️ Desarquivar Job
                    </button>
                  )}
                </div>
              </div>

              {/* Avançar / Voltar de Estágio */}
              <div className="pt-3 border-t border-slate-100 flex items-center gap-2">
                {STATUS_CONFIG[selectedTask.status].prev && (
                  <button
                    onClick={() => {
                      handleRegressStatus(selectedTask);
                      setSelectedTask(null);
                    }}
                    className="flex-1 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider text-slate-600 bg-slate-100 hover:bg-slate-200 transition-all active:scale-98"
                  >
                    ← {STATUS_CONFIG[selectedTask.status].prevLabel}
                  </button>
                )}

                {STATUS_CONFIG[selectedTask.status].next && (
                  <button
                    onClick={() => {
                      handleAdvanceStatus(selectedTask);
                      setSelectedTask(null);
                    }}
                    className="flex-1 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider text-white bg-slate-900 hover:bg-slate-800 transition-all active:scale-98 shadow-md"
                  >
                    {STATUS_CONFIG[selectedTask.status].nextLabel} →
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM DELIVERY MODAL */}
      {confirmDelivery && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl animate-in zoom-in-95 duration-300">
            <div className="p-8 text-center space-y-6">
              <div className="w-20 h-20 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-4">
                <svg className="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <div className="space-y-2">
                <h3 className="text-xl font-black text-slate-900 uppercase tracking-tight italic">Emitir Romaneio?</h3>
                <p className="text-slate-500 text-sm font-medium">
                  Isso envia o pedido de <span className="font-bold text-slate-900">{confirmDelivery.clientName}</span> para a tela de Logística. A confirmação final de entrega é feita por lá.
                </p>
              </div>
              <div className="flex gap-3 pt-4">
                <button
                  onClick={() => setConfirmDelivery(null)}
                  className="flex-1 px-6 py-4 rounded-2xl font-black text-xs uppercase tracking-widest text-slate-500 bg-slate-100 hover:bg-slate-200 transition-all"
                >
                  Cancelar
                </button>
                <button
                  onClick={() => updateTaskStatus(confirmDelivery, ProductionStatus.DELIVERY)}
                  className="flex-1 px-6 py-4 rounded-2xl font-black text-xs uppercase tracking-widest text-white bg-emerald-600 hover:bg-emerald-500 border-b-4 border-emerald-800 active:scale-95 transition-all"
                >
                  Confirmar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* UNAVAILABLE QUOTE MODAL */}
      {unavailableQuoteMessage && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-[400] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-sm overflow-hidden shadow-2xl animate-in zoom-in-95 duration-300 text-center relative">
            <div className="p-8 space-y-6">
              <div className="text-6xl mb-4">📁</div>
              <div className="space-y-2">
                <h3 className="text-xl font-black text-slate-900 uppercase tracking-tight italic">{unavailableQuoteMessage.title}</h3>
                <p className="text-slate-500 text-sm font-medium">{unavailableQuoteMessage.text}</p>
              </div>
              <button
                onClick={() => setUnavailableQuoteMessage(null)}
                className="w-full px-6 py-4 rounded-2xl font-black text-xs uppercase tracking-widest text-white bg-slate-900 hover:bg-slate-800 transition-all active:scale-[0.98]"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QUOTE PREVIEW OVERLAY */}
      {viewingQuote && (
        <div className="fixed inset-0 bg-slate-950/95 backdrop-blur-sm z-[300] overflow-y-auto no-scrollbar">
          <div className="max-w-[1200px] mx-auto min-h-screen p-4 sm:p-8">
             <div className="flex justify-end flex-wrap gap-3 mb-4 sticky top-4 z-[310]">
                <button
                  onClick={() => {
                    const linkedTask = tasks.find(t => t.quoteId === viewingQuote.id);
                    setPieceMemoryJob({ task: linkedTask, quote: viewingQuote });
                  }}
                  className="bg-slate-900 hover:bg-slate-800 text-white px-5 py-2.5 rounded-full text-xs font-black uppercase tracking-widest transition-all shadow-lg border border-white/15 flex items-center gap-2 active:scale-95"
                  title="Abrir Memória de Cálculo e Construção das Peças"
                >
                  📐 Memória das Peças
                </button>
                <button 
                  onClick={() => setPrintingProposal(viewingQuote)}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-2.5 rounded-full text-xs font-black uppercase tracking-widest transition-all shadow-lg flex items-center gap-2 active:scale-95"
                  title="Imprimir Proposta do Cliente"
                >
                  🖨️ Imprimir PDF do Cliente
                </button>
                <button 
                  onClick={() => setViewingQuote(null)}
                  className="bg-white/10 hover:bg-white/20 text-white p-3 rounded-full backdrop-blur-md transition-all shadow-lg border border-white/10"
                  title="Fechar"
                >
                  <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
             </div>
             
             <div className="bg-white rounded-3xl shadow-2xl overflow-hidden mb-20 animate-in slide-in-from-bottom-8 duration-500">
               <div className="p-6 sm:p-10 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
                  <div className="space-y-1 text-left">
                     <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Orçamento Vinculado</p>
                     <h2 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-slate-900 italic">#{viewingQuote.id.slice(-6)}</h2>
                  </div>
               </div>
               
               <div className="p-4 sm:p-8">
                  <QuotePreview 
                    quote={viewingQuote} 
                    onUpdateQuote={(updatedQ) => {
                      // Note: usually we don't save quote changes from here unless strictly requested.
                      // We'll update the local state to satisfy the QuotePreview prop constraint.
                      setViewingQuote(updatedQ);
                    }} 
                  />
               </div>
             </div>
          </div>
        </div>
      )}

      {/* EDIT QUOTE OVERLAY */}
      {editingQuoteId !== null && (
        <div className="fixed inset-0 z-50 bg-white overflow-auto">
          <div className="p-4 border-b flex items-center gap-3 bg-white sticky top-0 z-10 shadow-sm justify-between">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setEditingQuoteId(null)}
                className="py-2 px-4 rounded-xl text-xs font-black uppercase tracking-widest transition-all bg-slate-900 text-white hover:bg-slate-800 active:scale-95"
              >
                ← Voltar ao Centro de Produção
              </button>
              <span className="text-slate-600 text-sm hidden sm:inline-block">
                Editando orçamento — as alterações serão salvas automaticamente no sistema.
              </span>
            </div>
          </div>
          <QuoteManager
            user={user}
            companyData={companyData}
            initialEditQuoteId={editingQuoteId}
            onClearEditQuote={() => {
              // não limpar editingQuoteId aqui — manter aberto até o usuário fechar
            }}
          />
        </div>
      )}

      {/* PRINT QUOTE OVERLAY */}
      {printingQuote !== null && (
        <div className="fixed inset-0 z-50 bg-slate-100 overflow-auto flex flex-col">
          <style>{`
            @media print {
              body * { visibility: hidden; }
              #quote-print-area,
              #quote-print-area * { visibility: visible; }
              #quote-print-area {
                position: absolute;
                left: 0; top: 0; width: 100%;
              }
            }
          `}</style>
          
          <div className="p-6 border-b flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white sticky top-0 z-10 shadow-sm shrink-0">
            <div>
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">Orçamento Atualizado — Pronto para Impressão</h2>
              <p className="text-slate-500 text-sm mt-1">Revise o orçamento abaixo e clique em imprimir para gerar o PDF.</p>
            </div>
            
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <button
                onClick={() => window.print()}
                className="flex-1 sm:flex-none px-6 py-2.5 rounded-xl font-black text-xs uppercase tracking-widest text-slate-700 bg-slate-100 hover:bg-slate-200 transition-all border border-slate-200 shadow-sm flex items-center justify-center gap-2 active:scale-95"
              >
                🖨️ Imprimir
              </button>
              
              <button
                onClick={() => setPrintingQuote(null)}
                className="flex-1 sm:flex-none px-6 py-2.5 rounded-xl font-black text-xs uppercase tracking-widest text-white bg-slate-900 hover:bg-slate-800 transition-all shadow-sm flex items-center justify-center gap-2 active:scale-95"
              >
                ✓ Concluir
              </button>
            </div>
          </div>
          
          <div className="p-4 sm:p-8 flex-1">
            <div id="quote-print-area" className="bg-white max-w-[1200px] mx-auto rounded-xl shadow-sm border border-slate-200 p-8">
              <QuotePreview
                quote={printingQuote}
                onUpdateQuote={(q) => setPrintingQuote(q)}
                onValidationChange={() => {}}
                onAddQuickArchitect={() => {}}
              />
            </div>
          </div>
        </div>
      )}

      {/* MODAL GLOBAL PARA EMISSÃO DE RECIBOS */}
      <ReceiptModal 
        isOpen={receiptTask !== null}
        onClose={() => setReceiptTask(null)}
        initialTask={receiptTask}
        companyData={companyData}
        clients={clients}
        quotes={quotes}
        tasks={tasks}
        onUpdateTask={(updated) => {
          setTasks(prev => prev.map(t => t.id === updated.id ? updated : t));
          if (receiptTask && receiptTask.id === updated.id) {
            setReceiptTask(updated);
          }
        }}
      />

      {/* PRINT PROPOSAL OVERLAY (CLIENT STANDARD PDF) */}
      {printingProposal && (
        <ProfessionalProposal 
          quote={printingProposal}
          client={clients.find(c => c.id === printingProposal.clientId)}
          seller={users.find(u => u.id === printingProposal.sellerId)}
          pricing={printingProposal.pricingDetails}
          onClose={() => setPrintingProposal(null)}
        />
      )}

      {/* PIECE CALCULATION MEMORY & CONSTRUCTION SHEET MODAL */}
      {pieceMemoryJob && (
        <PieceMemoryModal
          quote={pieceMemoryJob.quote}
          materials={materials}
          clientName={
            pieceMemoryJob.task?.clientName ||
            clients.find(c => c.id === pieceMemoryJob.quote.clientId)?.name
          }
          sellerName={
            pieceMemoryJob.task?.sellerName ||
            users.find(u => u.id === pieceMemoryJob.quote.sellerId)?.name
          }
          deliveryDate={pieceMemoryJob.task?.deliveryDate || pieceMemoryJob.quote.deliveryDate}
          companyData={companyData}
          onClose={() => setPieceMemoryJob(null)}
        />
      )}
    </div>
  );
};

export default CentroProducao;
