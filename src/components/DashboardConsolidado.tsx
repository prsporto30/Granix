import React, { useState, useEffect, useMemo } from 'react';
import { DataService, STORAGE_KEYS } from '../services/dataService';
import { Quote, QuoteStatus, ProductionTask, ProductionStatus, Material, isCopyQuote } from '../types';
import { formatCurrency } from '../utils/currency';

const DashboardConsolidado: React.FC = () => {
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [tasks, setTasks] = useState<ProductionTask[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      try {
        const [quotesData, tasksData, materialsData] = await Promise.all([
          DataService.getCollection<Quote>(STORAGE_KEYS.QUOTES),
          DataService.getCollection<ProductionTask>(STORAGE_KEYS.PRODUCTION),
          DataService.getCollection<Material>(STORAGE_KEYS.MATERIALS)
        ]);
        setQuotes(quotesData);
        setTasks(tasksData);
        setMaterials(materialsData);
      } catch (error) {
        console.error("Erro ao carregar dados do dashboard:", error);
      } finally {
        setIsLoading(false);
      }
    };
    fetchData();
  }, []);

  // KPIs de Topo
  const topKpis = useMemo(() => {
    const now = new Date();
    
    const openQuotes = quotes.filter(q => {
      if (isCopyQuote(q)) return false;
      const quoteDate = new Date(q.createdAt);
      const diffTime = Math.abs(now.getTime() - quoteDate.getTime());
      const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
      
      return (q.status === QuoteStatus.DRAFT || 
              q.status === QuoteStatus.PENDING || 
              q.status === QuoteStatus.APPROVED) && diffDays < 30;
    });
    const closedQuotes = quotes.filter(q => 
      q.status === QuoteStatus.CLOSED || 
      q.status === QuoteStatus.ARCHIVED
    );
    const archivedQuotes = quotes.filter(q => q.status === QuoteStatus.ARCHIVED);

    const totalOpenValue = openQuotes.reduce((acc, q) => acc + q.totalValue, 0);
    const totalClosedValue = closedQuotes.reduce((acc, q) => acc + q.totalValue, 0);
    const totalArchivedValue = archivedQuotes.reduce((acc, q) => acc + q.totalValue, 0);

    return {
      openCount: openQuotes.length,
      totalOpenValue,
      closedCount: closedQuotes.length,
      totalClosedValue,
      totalArchivedValue
    };
  }, [quotes]);

  // Status da Oficina
  const workshopStatus = useMemo(() => {
    const cutting = tasks.filter(t => t.status === ProductionStatus.CUTTING).length;
    const finishing = tasks.filter(t => t.status === ProductionStatus.PRODUCTION).length;
    const ready = tasks.filter(t => t.status === ProductionStatus.DELIVERY || t.status === ProductionStatus.FINISHED).length;

    return { cutting, finishing, ready };
  }, [tasks]);

  // Ranking de Materiais (Baseado em orçamentos fechados/arquivados)
  const topMaterials = useMemo(() => {
    const materialCounts: Record<string, number> = {};
    
    const closedQuotes = quotes.filter(q => 
      q.status === QuoteStatus.CLOSED || 
      q.status === QuoteStatus.ARCHIVED
    );

    closedQuotes.forEach(quote => {
      quote.environments?.forEach(env => {
        env.items?.forEach(item => {
          if (item.materialId) {
            materialCounts[item.materialId] = (materialCounts[item.materialId] || 0) + 1;
          }
        });
      });
    });

    const sortedMaterials = Object.entries(materialCounts)
      .map(([id, count]) => {
        const material = materials.find(m => m.id === id);
        return {
          id,
          name: material ? material.name : 'Material Desconhecido',
          count
        };
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    return sortedMaterials;
  }, [quotes, materials]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      
      {/* HEADER */}
      <div className="border-l-[12px] border-slate-900 pl-5">
        <h3 className="text-3xl font-black text-slate-950 tracking-tighter uppercase italic leading-none">Dashboard Consolidado</h3>
        <p className="text-xs text-slate-400 font-bold uppercase tracking-[0.2em] italic mt-1">Visão Geral da Empresa</p>
      </div>

      {/* KPIs GRID */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Orçamentos Abertos */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-32 h-32 bg-amber-50 rounded-bl-full -z-10 transition-transform group-hover:scale-110"></div>
          <div className="flex justify-between items-start mb-4">
            <div>
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Orçamentos Abertos</p>
              <h4 className="text-3xl font-black text-slate-900 tracking-tight">{formatCurrency(topKpis.totalOpenValue)}</h4>
            </div>
            <div className="p-3 bg-amber-100 text-amber-600 rounded-xl">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
            </div>
          </div>
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">{topKpis.openCount} Negociações em Andamento</p>
        </div>

        {/* Vendas Fechadas */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-50 rounded-bl-full -z-10 transition-transform group-hover:scale-110"></div>
          <div className="flex justify-between items-start mb-4">
            <div>
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Vendas Fechadas</p>
              <h4 className="text-3xl font-black text-slate-900 tracking-tight">{formatCurrency(topKpis.totalClosedValue)}</h4>
            </div>
            <div className="p-3 bg-emerald-100 text-emerald-600 rounded-xl">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            </div>
          </div>
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">{topKpis.closedCount} Projetos Vendidos</p>
        </div>

        {/* Faturamento Acumulado */}
        <div className="bg-slate-900 p-6 rounded-2xl shadow-lg relative overflow-hidden group text-white">
          <div className="absolute top-0 right-0 w-32 h-32 bg-slate-800 rounded-bl-full -z-10 transition-transform group-hover:scale-110"></div>
          <div className="flex justify-between items-start mb-4">
            <div>
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Faturamento Acumulado</p>
              <h4 className="text-3xl font-black text-white tracking-tight">{formatCurrency(topKpis.totalArchivedValue)}</h4>
            </div>
            <div className="p-3 bg-slate-800 text-emerald-400 rounded-xl">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            </div>
          </div>
          <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Vendas Finalizadas e Entregues</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* STATUS DA OFICINA */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-2 bg-slate-100 rounded-lg text-slate-600">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>
            </div>
            <h4 className="text-lg font-black text-slate-900 uppercase tracking-tight">Status da Oficina</h4>
          </div>
          
          <div className="space-y-4">
            <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 rounded-full bg-blue-500"></div>
                <span className="text-sm font-bold text-slate-700 uppercase tracking-wider">Em Corte</span>
              </div>
              <span className="text-xl font-black text-slate-900">{workshopStatus.cutting}</span>
            </div>
            
            <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 rounded-full bg-amber-500"></div>
                <span className="text-sm font-bold text-slate-700 uppercase tracking-wider">Em Acabamento</span>
              </div>
              <span className="text-xl font-black text-slate-900">{workshopStatus.finishing}</span>
            </div>

            <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 rounded-full bg-emerald-500"></div>
                <span className="text-sm font-bold text-slate-700 uppercase tracking-wider">Prontas p/ Entrega</span>
              </div>
              <span className="text-xl font-black text-slate-900">{workshopStatus.ready}</span>
            </div>
          </div>
        </div>

        {/* RANKING DE MATERIAIS */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-2 bg-slate-100 rounded-lg text-slate-600">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" /></svg>
            </div>
            <h4 className="text-lg font-black text-slate-900 uppercase tracking-tight">Top 5 Materiais Vendidos</h4>
          </div>

          <div className="space-y-3">
            {topMaterials.length > 0 ? (
              topMaterials.map((mat, index) => (
                <div key={mat.id} className="flex items-center justify-between p-3 hover:bg-slate-50 rounded-lg transition-colors">
                  <div className="flex items-center gap-4">
                    <span className={`text-sm font-black w-6 text-center ${index === 0 ? 'text-amber-500' : index === 1 ? 'text-slate-400' : index === 2 ? 'text-amber-700' : 'text-slate-300'}`}>
                      #{index + 1}
                    </span>
                    <span className="text-sm font-bold text-slate-700 uppercase">{mat.name}</span>
                  </div>
                  <span className="text-xs font-bold text-slate-500 bg-slate-100 px-2 py-1 rounded-md">{mat.count} projetos</span>
                </div>
              ))
            ) : (
              <div className="text-center py-8 text-slate-400">
                <p className="text-sm font-medium">Nenhum dado de venda disponível ainda.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default DashboardConsolidado;
