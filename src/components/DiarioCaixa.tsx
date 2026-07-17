import React, { useState, useEffect, useMemo } from 'react';
import { PayableAccount, ReceivableAccount, BankAccount } from '../types';
import { DataService } from '../services/dataService';

export interface CashDiaryClosing {
  id: string;
  bankAccountId: string; // 'all' = consolidado
  date: string;          // YYYY-MM-DD
  closedAt: string;      // ISO datetime
  closedBy: string;      // nome do usuário
  openingBalance: number;
  totalCredits: number;
  totalDebits: number;
  closingBalance: number;
  status: 'fechado' | 'reaberto';
}

const DIARY_COLLECTION = 'cash_diary_closings';

export interface DayEntry {
  date: string;           // YYYY-MM-DD
  credits: ReceivableAccount[];
  debits: PayableAccount[];
  totalCredits: number;
  totalDebits: number;
  openingBalance: number;
  closingBalance: number;
  closing?: CashDiaryClosing; // se existir
  isClosed: boolean;
}

interface DiarioCaixaProps {
  payables: PayableAccount[];
  receivables: ReceivableAccount[];
  bankAccounts: BankAccount[];
  currentUserName: string;
}

export const checkDateBlocked = (
  date: string,
  accountId: string,
  closings: CashDiaryClosing[]
): boolean => {
  return closings.some(c =>
    c.date === date &&
    c.bankAccountId === accountId &&
    c.status === 'fechado'
  );
};

const DiarioCaixa: React.FC<DiarioCaixaProps> = ({ payables, receivables, bankAccounts, currentUserName }) => {
  const [selectedAccountId, setSelectedAccountId] = useState<string>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>(
    new Date().toISOString().substring(0, 7)
  ); // YYYY-MM
  const [closings, setClosings] = useState<CashDiaryClosing[]>([]);
  const [expandedDays, setExpandedDays] = useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const loadClosings = async () => {
      try {
        const data = await DataService.getCollection<CashDiaryClosing>(DIARY_COLLECTION);
        setClosings(data);
      } catch (error) {
        console.error('Erro ao carregar fechamentos:', error);
      }
    };
    loadClosings();
  }, []);

  const dayEntries = useMemo((): DayEntry[] => {
    // 1. Filtrar lançamentos do mês e conta
    const filterByAccountAndMonth = (date: string): boolean => {
      if (!date) return false;
      return date.startsWith(selectedMonth);
    };

    // Filtrar receivables pagos/recebidos
    const filteredCredits = receivables.filter(r =>
      r.status === 'Recebido' &&
      r.receivedDate &&
      filterByAccountAndMonth(r.receivedDate) &&
      (selectedAccountId === 'all' || r.bankAccountId === selectedAccountId)
    );

    // Filtrar payables pagos
    const filteredDebits = payables.filter(p =>
      p.status === 'Pago' &&
      p.paymentDate &&
      filterByAccountAndMonth(p.paymentDate) &&
      (selectedAccountId === 'all' || p.bankAccountId === selectedAccountId)
    );

    // 2. Coletar todas as datas únicas do mês
    const allDates = new Set<string>();
    filteredCredits.forEach(r => allDates.add(r.receivedDate!));
    filteredDebits.forEach(p => allDates.add(p.paymentDate!));

    // Adicionar todos os dias do mês selecionado
    // até hoje para mostrar dias sem movimento
    const today = new Date().toISOString().substring(0, 10);
    const [year, month] = selectedMonth.split('-').map(Number);
    const daysInMonth = new Date(year, month, 0).getDate();
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${selectedMonth}-${String(d).padStart(2, '0')}`;
      if (dateStr <= today) allDates.add(dateStr);
    }

    const sortedDates = Array.from(allDates).sort();

    // 3. Calcular saldo de abertura inicial
    // Para o primeiro dia do mês: usar saldo
    // calculado até o dia anterior ao mês
    // Para simplificar: usar initialBalance
    // da conta selecionada, ou soma de todas
    const getInitialBalance = (): number => {
      if (selectedAccountId === 'all') {
        return bankAccounts.reduce((sum, b) => sum + (b.initialBalance || 0), 0);
      }
      return bankAccounts.find(b => b.id === selectedAccountId)?.initialBalance || 0;
    };

    // 4. Construir entries dia a dia
    let runningBalance = getInitialBalance();

    // Adicionar movimentações anteriores ao mês
    // para calcular saldo correto de abertura
    const prevCredits = receivables.filter(r => {
      if (r.status !== 'Recebido' || !r.receivedDate) return false;
      const initialDate = selectedAccountId === 'all'
        ? (bankAccounts[0]?.initialBalanceDate || '')
        : (bankAccounts.find(b => b.id === selectedAccountId)?.initialBalanceDate || bankAccounts[0]?.initialBalanceDate || '');
      return r.receivedDate < `${selectedMonth}-01` &&
             r.receivedDate >= initialDate &&
             (selectedAccountId === 'all' || r.bankAccountId === selectedAccountId);
    });

    const prevDebits = payables.filter(p => {
      if (p.status !== 'Pago' || !p.paymentDate) return false;
      const initialDate = selectedAccountId === 'all'
        ? (bankAccounts[0]?.initialBalanceDate || '')
        : (bankAccounts.find(b => b.id === selectedAccountId)?.initialBalanceDate || bankAccounts[0]?.initialBalanceDate || '');
      return p.paymentDate < `${selectedMonth}-01` &&
             p.paymentDate >= initialDate &&
             (selectedAccountId === 'all' || p.bankAccountId === selectedAccountId);
    });

    prevCredits.forEach(r => runningBalance += r.amount);
    prevDebits.forEach(p => runningBalance -= p.amount);

    // 5. Construir DayEntry para cada data
    return sortedDates.map(date => {
      const dayCredits = filteredCredits.filter(r => r.receivedDate === date);
      const dayDebits = filteredDebits.filter(p => p.paymentDate === date);
      
      const totalCredits = dayCredits.reduce((sum, r) => sum + r.amount, 0);
      const totalDebits = dayDebits.reduce((sum, p) => sum + p.amount, 0);
      
      const openingBalance = runningBalance;
      const closingBalance = openingBalance + totalCredits - totalDebits;
      runningBalance = closingBalance;

      const closing = closings.find(c => c.date === date && c.bankAccountId === selectedAccountId);

      return {
        date,
        credits: dayCredits,
        debits: dayDebits,
        totalCredits,
        totalDebits,
        openingBalance,
        closingBalance,
        closing,
        isClosed: closing?.status === 'fechado'
      };
    });

  }, [payables, receivables, bankAccounts, selectedAccountId, selectedMonth, closings]);

  console.log('dayEntries', dayEntries);

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const handleFecharDia = async (entry: DayEntry) => {
    const confirmar = window.confirm(
      `Fechar o caixa do dia ${new Date(entry.date + 'T12:00:00').toLocaleDateString('pt-BR')}?\n\n` +
      `Saldo de fechamento: R$ ${entry.closingBalance.toLocaleString('pt-BR', {minimumFractionDigits: 2})}\n\n` +
      `Após fechar, novos lançamentos com esta data não serão permitidos.`
    );
    if (!confirmar) return;

    setIsLoading(true);
    try {
      const closing: CashDiaryClosing = {
        id: `${selectedAccountId}_${entry.date}`,
        bankAccountId: selectedAccountId,
        date: entry.date,
        closedAt: new Date().toISOString(),
        closedBy: currentUserName,
        openingBalance: entry.openingBalance,
        totalCredits: entry.totalCredits,
        totalDebits: entry.totalDebits,
        closingBalance: entry.closingBalance,
        status: 'fechado'
      };
      await DataService.syncItem(DIARY_COLLECTION, closing);
      setClosings(prev => {
        const filtered = prev.filter(c => c.id !== closing.id);
        return [...filtered, closing];
      });
    } catch (error) {
      alert('Erro ao fechar o caixa.');
    } finally {
      setIsLoading(false);
    }
  };

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const handleReabrirDia = async (entry: DayEntry) => {
    if (!entry.closing) return;
    const confirmar = window.confirm(
      `Reabrir o caixa do dia ${new Date(entry.date + 'T12:00:00').toLocaleDateString('pt-BR')}?\n\n` +
      `Lançamentos desta data poderão ser editados novamente.`
    );
    if (!confirmar) return;

    setIsLoading(true);
    try {
      const updated: CashDiaryClosing = {
        ...entry.closing,
        status: 'reaberto',
        closedBy: currentUserName
      };
      await DataService.syncItem(DIARY_COLLECTION, updated);
      setClosings(prev => prev.map(c => c.id === updated.id ? updated : c));
    } catch (error) {
      alert('Erro ao reabrir o caixa.');
    } finally {
      setIsLoading(false);
    }
  };

  /*
  const isDateBlocked = (date: string): boolean => {
    return closings.some(c =>
      c.date === date &&
      c.bankAccountId === selectedAccountId &&
      c.status === 'fechado'
    );
  };
  */

  const formatBRL = (value: number): string =>
    new Intl.NumberFormat('pt-BR', {
      style: 'currency', currency: 'BRL'
    }).format(value);

  const formatDate = (date: string): string =>
    new Date(date + 'T12:00:00')
      .toLocaleDateString('pt-BR', {
        weekday: 'short',
        day: '2-digit',
        month: '2-digit'
      });

  const toggleDay = (date: string) => {
    setExpandedDays(prev => {
      const next = new Set(prev);
      next.has(date)
        ? next.delete(date)
        : next.add(date);
      return next;
    });
  };

  return (
    <div className="space-y-4">

      {/* CABEÇALHO */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-slate-800">Diário de Caixa</h2>
          <p className="text-xs text-slate-500">
            Regime de caixa — lançamentos efetivamente pagos/recebidos
          </p>
        </div>

        {/* FILTROS */}
        <div className="flex items-center gap-3 flex-wrap">

          {/* SELECT MÊS */}
          <select
            value={selectedMonth}
            onChange={e => setSelectedMonth(e.target.value)}
            className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 outline-none focus:border-emerald-500"
          >
            {Array.from({length: 12}, (_, i) => {
              const d = new Date();
              d.setMonth(d.getMonth() - i);
              const val = d.toISOString().substring(0, 7);
              const label = d.toLocaleDateString('pt-BR', {month: 'long', year: 'numeric'});
              return (
                <option key={val} value={val}>
                  {label}
                </option>
              );
            })}
          </select>

          {/* SELECT CONTA */}
          <select
            value={selectedAccountId}
            onChange={e => setSelectedAccountId(e.target.value)}
            className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 outline-none focus:border-emerald-500"
          >
            <option value="all">Todas as Contas</option>
            {bankAccounts.map(b => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* RESUMO DO MÊS */}
      {dayEntries.length > 0 && (() => {
        const totalCredits = dayEntries.reduce((s, d) => s + d.totalCredits, 0);
        const totalDebits = dayEntries.reduce((s, d) => s + d.totalDebits, 0);
        const closedDays = dayEntries.filter(d => d.isClosed).length;
        return (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
              <p className="text-xs text-emerald-600 font-bold uppercase tracking-wider">
                Entradas do Mês
              </p>
              <p className="text-lg font-black text-emerald-700 mt-1">
                {formatBRL(totalCredits)}
              </p>
            </div>
            <div className="bg-red-50 border border-red-200 rounded-xl p-3">
              <p className="text-xs text-red-600 font-bold uppercase tracking-wider">
                Saídas do Mês
              </p>
              <p className="text-lg font-black text-red-700 mt-1">
                {formatBRL(totalDebits)}
              </p>
            </div>
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-3">
              <p className="text-xs text-blue-600 font-bold uppercase tracking-wider">
                Saldo do Período
              </p>
              <p className={`text-lg font-black mt-1 ${(totalCredits - totalDebits) >= 0 ? 'text-blue-700' : 'text-red-700'}`}>
                {formatBRL(totalCredits - totalDebits)}
              </p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <p className="text-xs text-slate-600 font-bold uppercase tracking-wider">
                Dias Fechados
              </p>
              <p className="text-lg font-black text-slate-700 mt-1">
                {closedDays} / {dayEntries.length}
              </p>
            </div>
          </div>
        );
      })()}

      {/* ESTADO VAZIO */}
      {dayEntries.length === 0 && (
        <div className="text-center py-16 text-slate-400">
          <div className="text-4xl mb-3">📋</div>
          <p className="font-bold">Nenhum lançamento encontrado</p>
          <p className="text-sm mt-1">Não há pagamentos ou recebimentos registrados neste período.</p>
        </div>
      )}

      {/* LISTA DE DIAS */}
      <div className="space-y-2">
        {dayEntries.map(entry => {
          const isExpanded = expandedDays.has(entry.date);
          const hasMovement = entry.credits.length > 0 || entry.debits.length > 0;

          return (
            <div key={entry.date}
              className={`border rounded-2xl overflow-hidden transition-all ${entry.isClosed ? 'border-emerald-200 bg-emerald-50/30' : 'border-slate-200 bg-white'}`}>

              {/* LINHA DO DIA */}
              <div
                className={`flex items-center justify-between px-4 py-3 ${hasMovement ? 'cursor-pointer hover:bg-slate-50' : ''}`}
                onClick={() => hasMovement && toggleDay(entry.date)}
              >
                {/* DATA E STATUS */}
                <div className="flex items-center gap-3 min-w-0">
                  {hasMovement && (
                    <span className="text-slate-400 text-xs font-bold">
                      {isExpanded ? '▼' : '▶'}
                    </span>
                  )}
                  <div>
                    <p className="font-black text-slate-800 text-sm">
                      {formatDate(entry.date)}
                    </p>
                    <div className="flex items-center gap-2 mt-0.5">
                      {entry.isClosed ? (
                        <span className="text-[10px] bg-emerald-100 text-emerald-700 font-bold px-2 py-0.5 rounded-full">
                          ✓ FECHADO
                        </span>
                      ) : (
                        <span className="text-[10px] bg-slate-100 text-slate-500 font-bold px-2 py-0.5 rounded-full">
                          ABERTO
                        </span>
                      )}
                      {entry.closing?.status === 'reaberto' && (
                        <span className="text-[10px] bg-amber-100 text-amber-700 font-bold px-2 py-0.5 rounded-full">
                          REABERTO
                        </span>
                      )}
                      {!hasMovement && (
                        <span className="text-[10px] text-slate-400">
                          sem movimento
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* SALDOS E MOVIMENTO */}
                <div className="flex items-center gap-6 text-right">
                  <div className="hidden md:block">
                    <p className="text-[10px] text-slate-400">Abertura</p>
                    <p className="text-xs font-bold text-slate-600">
                      {formatBRL(entry.openingBalance)}
                    </p>
                  </div>
                  {hasMovement && (
                    <>
                      <div>
                        <p className="text-[10px] text-emerald-600">Entradas</p>
                        <p className="text-xs font-bold text-emerald-700">
                          +{formatBRL(entry.totalCredits)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-red-500">Saídas</p>
                        <p className="text-xs font-bold text-red-600">
                          -{formatBRL(entry.totalDebits)}
                        </p>
                      </div>
                    </>
                  )}
                  <div>
                    <p className="text-[10px] text-slate-400">Fechamento</p>
                    <p className={`text-sm font-black ${entry.closingBalance >= 0 ? 'text-slate-800' : 'text-red-600'}`}>
                      {formatBRL(entry.closingBalance)}
                    </p>
                  </div>

                  {/* BOTÕES FECHAR/REABRIR */}
                  <div onClick={e => e.stopPropagation()}>
                    {entry.isClosed ? (
                      <button
                        onClick={() => handleReabrirDia(entry)}
                        disabled={isLoading}
                        className="text-xs bg-amber-100 hover:bg-amber-200 text-amber-700 font-bold px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap"
                      >
                        ↩ Reabrir
                      </button>
                    ) : (
                      <button
                        onClick={() => handleFecharDia(entry)}
                        disabled={isLoading || !hasMovement}
                        className={`text-xs font-bold px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${hasMovement ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-slate-100 text-slate-300 cursor-not-allowed'}`}
                      >
                        ✓ Fechar Dia
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* LANÇAMENTOS EXPANDIDOS */}
              {isExpanded && hasMovement && (
                <div className="border-t border-slate-100 divide-y divide-slate-50">

                  {/* ENTRADAS */}
                  {entry.credits.map(r => (
                    <div key={r.id} className="flex items-center justify-between px-6 py-2 bg-emerald-50/50">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-700 truncate">
                          {r.description}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {r.client} • {r.bankAccountId ? bankAccounts.find(b => b.id === r.bankAccountId)?.name || '' : ''}
                        </p>
                      </div>
                      <span className="text-sm font-black text-emerald-600 ml-4 whitespace-nowrap">
                        +{formatBRL(r.amount)}
                      </span>
                    </div>
                  ))}

                  {/* SAÍDAS */}
                  {entry.debits.map(p => (
                    <div key={p.id} className="flex items-center justify-between px-6 py-2 bg-red-50/50">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-700 truncate">
                          {p.description}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {p.provider} • {p.bankAccountId ? bankAccounts.find(b => b.id === p.bankAccountId)?.name || '' : ''}
                        </p>
                      </div>
                      <span className="text-sm font-black text-red-600 ml-4 whitespace-nowrap">
                        -{formatBRL(p.amount)}
                      </span>
                    </div>
                  ))}

                  {/* INFO FECHAMENTO */}
                  {entry.closing && (
                    <div className="px-6 py-2 bg-slate-50 text-[10px] text-slate-400 text-right">
                      {entry.closing.status === 'fechado'
                        ? `Fechado por ${entry.closing.closedBy} em ${new Date(entry.closing.closedAt).toLocaleString('pt-BR')}`
                        : `Reaberto por ${entry.closing.closedBy} em ${new Date(entry.closing.closedAt).toLocaleString('pt-BR')}`
                      }
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default DiarioCaixa;
