
import React, { useState, useEffect, useMemo } from 'react';
import { User, UserRole, BankAccount, ChartOfAccount, PayableAccount, ReceivableAccount } from '../types';
import { DataService, STORAGE_KEYS } from '../services/dataService';
import { formatCurrency } from '../utils/currency';
import { calcularSaldos, splitInstallmentAmounts, addMonthsClamped } from '../utils/finance';
import ConciliacaoBancaria from './ConciliacaoBancaria';
import DiarioCaixa, { checkDateBlocked } from './DiarioCaixa';

interface FinanceiroManagerProps {
  user: User;
  initialTab?: 'config' | 'accounts' | 'payable' | 'receivable' | 'reconciliation' | 'diary';
}

const FinanceiroManager: React.FC<FinanceiroManagerProps> = ({ user, initialTab = 'config' }) => {
  const [activeTab, setActiveTab] = useState<'config' | 'accounts' | 'payable' | 'receivable' | 'reconciliation' | 'diary'>(initialTab);
  const [configSubTab, setConfigSubTab] = useState<'bank' | 'chart'>('bank');

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);
  
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [chartOfAccounts, setChartOfAccounts] = useState<ChartOfAccount[]>([]);
  const [payables, setPayables] = useState<PayableAccount[]>([]);
  const [receivables, setReceivables] = useState<ReceivableAccount[]>([]);
  const [diaryClosings, setDiaryClosings] = useState<any[]>([]);
  const [users, setUsers] = useState<User[]>([]);

  const saldosCalculados = useMemo(() => {
    if (bankAccounts.length === 0) return null;
    return calcularSaldos(
      bankAccounts, payables, receivables
    );
  }, [bankAccounts, payables, receivables]);

  // ConciliacaoBancaria sinaliza exclusão passando status: 'deleted' (o item já foi
  // removido do Firestore por lá) — precisa remover da lista local, não fazer upsert,
  // senão o item excluído reaparece "fantasma" até a próxima recarga da página.
  const handleUpdatePayable = (item: PayableAccount) => {
    if ((item.status as any) === 'deleted') {
      setPayables(prev => prev.filter(p => p.id !== item.id));
      return;
    }
    setPayables(prev => {
      const exists = prev.find(p => p.id === item.id);
      if (exists) {
        return prev.map(p => p.id === item.id ? item : p);
      }
      return [...prev, item];
    });
  };

  const handleUpdateReceivable = (item: ReceivableAccount) => {
    if ((item.status as any) === 'deleted') {
      setReceivables(prev => prev.filter(r => r.id !== item.id));
      return;
    }
    setReceivables(prev => {
      const exists = prev.find(r => r.id === item.id);
      if (exists) {
        return prev.map(r => r.id === item.id ? item : r);
      }
      return [...prev, item];
    });
  };
  
  const [isEditingBank, setIsEditingBank] = useState<BankAccount | null>(null);
  const [isEditingChart, setIsEditingChart] = useState<ChartOfAccount | null>(null);
  const [isEditingPayable, setIsEditingPayable] = useState<Partial<PayableAccount> | null>(null);
  const [showPayableModal, setShowPayableModal] = useState(false);
  const [isEditingReceivable, setIsEditingReceivable] = useState<Partial<ReceivableAccount> | null>(null);
  const [showReceivableModal, setShowReceivableModal] = useState(false);

  const [selectedPayables, setSelectedPayables] = useState<string[]>([]);
  const [selectedReceivables, setSelectedReceivables] = useState<string[]>([]);
  const [isFiltersExpanded, setIsFiltersExpanded] = useState(false);
  const [filters, setFilters] = useState({
    description: '',
    provider: '',
    client: '',
    status: 'ALL',
    startDate: '',
    endDate: '',
    bankAccountId: '',
    chartOfAccountId: ''
  });

  const isFinanceAuthorized = user.role === UserRole.ADMIN || user.role === UserRole.FINANCE;

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    const banks = await DataService.getCollection<BankAccount>(STORAGE_KEYS.BANK_ACCOUNTS);
    let charts = await DataService.getCollection<ChartOfAccount>(STORAGE_KEYS.CHART_OF_ACCOUNTS);
    const payableList = await DataService.getCollection<PayableAccount>(STORAGE_KEYS.PAYABLES);
    const receivableList = await DataService.getCollection<ReceivableAccount>(STORAGE_KEYS.RECEIVABLES);
    const closingsData = await DataService.getCollection<any>('cash_diary_closings');
    const allUsers = await DataService.getCollection<User>(STORAGE_KEYS.USERS);

    // Seed default chart of accounts if empty
    if (charts.length === 0) {
      const defaultChart: Omit<ChartOfAccount, 'id'>[] = [
        // RECEITAS
        { type: 'Receita', group: 'RECEITA BRUTA', category: 'Venda de Produtos (Mármores/Granitos)' },
        { type: 'Receita', group: 'RECEITA BRUTA', category: 'Prestação de Serviços (Instalação)' },
        
        // DEDUÇÕES
        { type: 'Despesa', group: 'DEDUÇÕES DE VENDAS', category: 'Impostos (Simples Nacional - DAS)' },
        { type: 'Despesa', group: 'DEDUÇÕES DE VENDAS', category: 'Cancelamentos e Devoluções' },
        
        // CUSTOS (CPV)
        { type: 'Despesa', group: 'CUSTOS DOS PRODUTOS VENDIDOS (CPV)', category: 'Compra de Chapas' },
        { type: 'Despesa', group: 'CUSTOS DOS PRODUTOS VENDIDOS (CPV)', category: 'Insumos de Produção (Discos, Colas, Polimento)' },
        { type: 'Despesa', group: 'CUSTOS DOS PRODUTOS VENDIDOS (CPV)', category: 'Mão de Obra Direta (Produção)' },
        { type: 'Despesa', group: 'CUSTOS DOS PRODUTOS VENDIDOS (CPV)', category: 'Fretes de Compra' },
        
        // DESPESAS OPERACIONAIS - COMERCIAIS
        { type: 'Despesa', group: 'DESPESAS OPERACIONAIS - COMERCIAIS', category: 'Comissões de Vendedores' },
        { type: 'Despesa', group: 'DESPESAS OPERACIONAIS - COMERCIAIS', category: 'Comissões de Arquitetos (RT)' },
        { type: 'Despesa', group: 'DESPESAS OPERACIONAIS - COMERCIAIS', category: 'Marketing e Publicidade' },
        
        // DESPESAS OPERACIONAIS - ADMINISTRATIVAS
        { type: 'Despesa', group: 'DESPESAS OPERACIONAIS - ADMINISTRATIVAS', category: 'Aluguel e Condomínio' },
        { type: 'Despesa', group: 'DESPESAS OPERACIONAIS - ADMINISTRATIVAS', category: 'Energia, Água e Internet' },
        { type: 'Despesa', group: 'DESPESAS OPERACIONAIS - ADMINISTRATIVAS', category: 'Salários e Encargos (Adm)' },
        { type: 'Despesa', group: 'DESPESAS OPERACIONAIS - ADMINISTRATIVAS', category: 'Material de Escritório e Limpeza' },
        { type: 'Despesa', group: 'DESPESAS OPERACIONAIS - ADMINISTRATIVAS', category: 'Softwares e Assinaturas' },
        
        // RESULTADO FINANCEIRO
        { type: 'Receita', group: 'RESULTADO FINANCEIRO', category: 'Rendimentos de Aplicações' },
        { type: 'Despesa', group: 'RESULTADO FINANCEIRO', category: 'Taxas Bancárias e Tarifas' },
        { type: 'Despesa', group: 'RESULTADO FINANCEIRO', category: 'Juros e Multas Pagos' },
        
        // RESULTADO NÃO OPERACIONAL
        { type: 'Receita', group: 'RESULTADO NÃO OPERACIONAL', category: 'Venda de Ativos (Máquinas/Veículos)' },
        { type: 'Despesa', group: 'RESULTADO NÃO OPERACIONAL', category: 'Outras Despesas Não Operacionais' }
      ];

      for (const item of defaultChart) {
        await DataService.syncItem(STORAGE_KEYS.CHART_OF_ACCOUNTS, { ...item, id: Math.random().toString(36).substr(2, 9) });
      }
      charts = await DataService.getCollection<ChartOfAccount>(STORAGE_KEYS.CHART_OF_ACCOUNTS);
    }

    setBankAccounts(banks);
    setChartOfAccounts(charts);
    setPayables(payableList);
    setReceivables(receivableList);
    setDiaryClosings(closingsData);
    setUsers(allUsers);
  };

  const filteredPayables = useMemo(() => {
    return payables.filter(p => {
      const matchDescription = p.description.toLowerCase().includes(filters.description.toLowerCase());
      const matchProvider = p.provider.toLowerCase().includes(filters.provider.toLowerCase());
      const matchStatus = filters.status === 'ALL' || p.status === filters.status;
      const matchBank = !filters.bankAccountId || p.bankAccountId === filters.bankAccountId;
      const matchChart = !filters.chartOfAccountId || p.chartOfAccountId === filters.chartOfAccountId;
      
      let matchDate = true;
      if (filters.startDate) matchDate = matchDate && p.dueDate >= filters.startDate;
      if (filters.endDate) matchDate = matchDate && p.dueDate <= filters.endDate;
      
      return matchDescription && matchProvider && matchStatus && matchBank && matchChart && matchDate;
    }).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [payables, filters]);

  const handleSavePayable = async (payableData: Partial<PayableAccount>, installmentsCount: number = 1) => {
    // Verificar se a data de pagamento está bloqueada
    const paymentDateToCheck = isEditingPayable?.paymentDate || payableData.paymentDate || '';
    const bankAccountToCheck = isEditingPayable?.bankAccountId || payableData.bankAccountId || 'all';

    if (paymentDateToCheck &&
        checkDateBlocked(
          paymentDateToCheck,
          bankAccountToCheck,
          diaryClosings
        )) {
      alert(
        `⚠️ Data bloqueada\n\n` +
        `O dia ${new Date(paymentDateToCheck + 'T12:00:00').toLocaleDateString('pt-BR')} já foi fechado no Diário de Caixa.\n\n` +
        `Reabra o diário para realizar alterações nesta data.`
      );
      return;
    }

    if (payableData.status === 'Pago' &&
        payableData.dueDate &&
        checkDateBlocked(
          payableData.dueDate,
          bankAccountToCheck,
          diaryClosings
        )) {
      alert(
        `⚠️ Data bloqueada\n\n` +
        `O dia ${new Date(payableData.dueDate + 'T12:00:00').toLocaleDateString('pt-BR')} já foi fechado no Diário de Caixa.\n\n` +
        `Reabra o diário para realizar alterações nesta data.`
      );
      return;
    }

    const groupId = Date.now().toString();
    const installmentAmounts = splitInstallmentAmounts(payableData.amount || 0, installmentsCount);

    for (let i = 1; i <= installmentsCount; i++) {
      const dueDate = addMonthsClamped(new Date((payableData.dueDate || '') + 'T12:00:00'), i - 1);

      const item: PayableAccount = {
        id: payableData.id && installmentsCount === 1 ? payableData.id : Math.random().toString(36).substr(2, 9),
        description: payableData.description || '',
        provider: payableData.provider || '',
        bankAccountId: payableData.bankAccountId || '',
        chartOfAccountId: payableData.chartOfAccountId || '',
        dueDate: dueDate.toISOString().split('T')[0],
        amount: installmentAmounts[i - 1],
        status: payableData.status || 'Pendente',
        notes: payableData.notes || '',
        createdAt: payableData.createdAt || new Date().toISOString(),
        installments: installmentsCount > 1 ? {
          current: i,
          total: installmentsCount,
          groupId
        } : undefined
      };

      await DataService.syncItem(STORAGE_KEYS.PAYABLES, item);
    }
    
    setShowPayableModal(false);
    setIsEditingPayable(null);
    loadData();
  };

  const handleDeletePayable = async (id: string) => {
    const itemToDelete = payables.find(p => p.id === id);
    if (itemToDelete?.status === 'Pago' &&
        itemToDelete.paymentDate &&
        checkDateBlocked(
          itemToDelete.paymentDate,
          itemToDelete.bankAccountId || 'all',
          diaryClosings
        )) {
      alert(
        `⚠️ Exclusão bloqueada\n\n` +
        `Este lançamento pertence a um dia já fechado no Diário de Caixa.\n\n` +
        `Reabra o diário para excluir.`
      );
      return;
    }

    if (confirm('Deseja realmente excluir este lançamento?')) {
      await DataService.deleteItem(STORAGE_KEYS.PAYABLES, id);
      loadData();
    }
  };

  const handleBatchDelete = async () => {
    if (selectedPayables.length === 0) return;
    if (confirm(`Deseja excluir os ${selectedPayables.length} lançamentos selecionados?`)) {
      for (const id of selectedPayables) {
        await DataService.deleteItem(STORAGE_KEYS.PAYABLES, id);
      }
      setSelectedPayables([]);
      loadData();
    }
  };

  const handleToggleStatus = async (payable: PayableAccount) => {
    const newStatus = payable.status === 'Pago' ? 'Pendente' : 'Pago';
    const updated = { 
      ...payable, 
      status: newStatus as any,
      paymentDate: newStatus === 'Pago' ? new Date().toISOString().split('T')[0] : undefined
    };
    await DataService.syncItem(STORAGE_KEYS.PAYABLES, updated);
    loadData();
  };

  const handleBatchStatus = async (status: 'Pago' | 'Pendente') => {
    if (selectedPayables.length === 0) return;
    if (confirm(`Deseja alterar o status de ${selectedPayables.length} lançamentos para ${status}?`)) {
      for (const id of selectedPayables) {
        const payable = payables.find(p => p.id === id);
        if (payable) {
          const updated = { 
            ...payable, 
            status,
            paymentDate: status === 'Pago' ? new Date().toISOString().split('T')[0] : undefined
          };
          await DataService.syncItem(STORAGE_KEYS.PAYABLES, updated);
        }
      }
      setSelectedPayables([]);
      loadData();
    }
  };

  const filteredReceivables = useMemo(() => {
    return receivables.filter(r => {
      const matchDescription = r.description.toLowerCase().includes(filters.description.toLowerCase());
      const matchClient = r.client.toLowerCase().includes(filters.client.toLowerCase());
      const matchStatus = filters.status === 'ALL' || r.status === filters.status;
      const matchBank = !filters.bankAccountId || r.bankAccountId === filters.bankAccountId;
      const matchChart = !filters.chartOfAccountId || r.chartOfAccountId === filters.chartOfAccountId;
      
      let matchDate = true;
      if (filters.startDate) matchDate = matchDate && r.dueDate >= filters.startDate;
      if (filters.endDate) matchDate = matchDate && r.dueDate <= filters.endDate;
      
      return matchDescription && matchClient && matchStatus && matchBank && matchChart && matchDate;
    }).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [receivables, filters]);

  const handleSaveReceivable = async (receivableData: Partial<ReceivableAccount>, installmentsCount: number = 1) => {
    // Verificar se a data de rendimento está bloqueada
    const receivedDateToCheck = isEditingReceivable?.receivedDate || receivableData.receivedDate || '';
    const bankAccountToCheck = isEditingReceivable?.bankAccountId || receivableData.bankAccountId || 'all';

    if (receivedDateToCheck &&
        checkDateBlocked(
          receivedDateToCheck,
          bankAccountToCheck,
          diaryClosings
        )) {
      alert(
        `⚠️ Data bloqueada\n\n` +
        `O dia ${new Date(receivedDateToCheck + 'T12:00:00').toLocaleDateString('pt-BR')} já foi fechado no Diário de Caixa.\n\n` +
        `Reabra o diário para realizar alterações nesta data.`
      );
      return;
    }

    if (receivableData.status === 'Recebido' &&
        receivableData.dueDate &&
        checkDateBlocked(
          receivableData.dueDate,
          bankAccountToCheck,
          diaryClosings
        )) {
      alert(
        `⚠️ Data bloqueada\n\n` +
        `O dia ${new Date(receivableData.dueDate + 'T12:00:00').toLocaleDateString('pt-BR')} já foi fechado no Diário de Caixa.\n\n` +
        `Reabra o diário para realizar alterações nesta data.`
      );
      return;
    }

    const groupId = Date.now().toString();
    const installmentAmounts = splitInstallmentAmounts(receivableData.amount || 0, installmentsCount);

    for (let i = 1; i <= installmentsCount; i++) {
      const dueDate = addMonthsClamped(new Date((receivableData.dueDate || '') + 'T12:00:00'), i - 1);

      const item: ReceivableAccount = {
        id: receivableData.id && installmentsCount === 1 ? receivableData.id : Math.random().toString(36).substr(2, 9),
        description: receivableData.description || '',
        client: receivableData.client || '',
        bankAccountId: receivableData.bankAccountId || '',
        chartOfAccountId: receivableData.chartOfAccountId || '',
        dueDate: dueDate.toISOString().split('T')[0],
        amount: installmentAmounts[i - 1],
        status: receivableData.status || 'Pendente',
        notes: receivableData.notes || '',
        createdAt: receivableData.createdAt || new Date().toISOString(),
        installments: installmentsCount > 1 ? {
          current: i,
          total: installmentsCount,
          groupId
        } : undefined
      };

      await DataService.syncItem(STORAGE_KEYS.RECEIVABLES, item);
    }
    
    setShowReceivableModal(false);
    setIsEditingReceivable(null);
    loadData();
  };

  const handleDeleteReceivable = async (id: string) => {
    const itemToDelete = receivables.find(r => r.id === id);
    if (itemToDelete?.status === 'Recebido' &&
        itemToDelete.receivedDate &&
        checkDateBlocked(
          itemToDelete.receivedDate,
          itemToDelete.bankAccountId || 'all',
          diaryClosings
        )) {
      alert(
        `⚠️ Exclusão bloqueada\n\n` +
        `Este lançamento pertence a um dia já fechado no Diário de Caixa.\n\n` +
        `Reabra o diário para excluir.`
      );
      return;
    }

    if (confirm('Deseja realmente excluir este lançamento?')) {
      await DataService.deleteItem(STORAGE_KEYS.RECEIVABLES, id);
      loadData();
    }
  };

  const handleBatchDeleteReceivables = async () => {
    if (selectedReceivables.length === 0) return;
    if (confirm(`Deseja excluir os ${selectedReceivables.length} lançamentos selecionados?`)) {
      for (const id of selectedReceivables) {
        await DataService.deleteItem(STORAGE_KEYS.RECEIVABLES, id);
      }
      setSelectedReceivables([]);
      loadData();
    }
  };

  const handleToggleReceivableStatus = async (receivable: ReceivableAccount) => {
    const newStatus = receivable.status === 'Recebido' ? 'Pendente' : 'Recebido';
    const updated = { 
      ...receivable, 
      status: newStatus as any,
      receivedDate: newStatus === 'Recebido' ? new Date().toISOString().split('T')[0] : undefined
    };
    await DataService.syncItem(STORAGE_KEYS.RECEIVABLES, updated);
    loadData();
  };

  const handleBatchReceivableStatus = async (status: 'Recebido' | 'Pendente') => {
    if (selectedReceivables.length === 0) return;
    if (confirm(`Deseja alterar o status de ${selectedReceivables.length} lançamentos para ${status}?`)) {
      for (const id of selectedReceivables) {
        const receivable = receivables.find(r => r.id === id);
        if (receivable) {
          const updated = { 
            ...receivable, 
            status,
            receivedDate: status === 'Recebido' ? new Date().toISOString().split('T')[0] : undefined
          };
          await DataService.syncItem(STORAGE_KEYS.RECEIVABLES, updated);
        }
      }
      setSelectedReceivables([]);
      loadData();
    }
  };

  const handleSaveBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEditingBank) return;
    
    if (!isEditingBank.initialBalanceDate) {
      alert('A data do saldo inicial é obrigatória.');
      return;
    }

    const bankData = {
      ...isEditingBank,
      id: isEditingBank.id || Date.now().toString(),
      currentBalance: isEditingBank.id ? isEditingBank.currentBalance : isEditingBank.initialBalance
    };

    await DataService.syncItem(STORAGE_KEYS.BANK_ACCOUNTS, bankData);
    setIsEditingBank(null);
    loadData();
  };

  const handleSaveChart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEditingChart) return;
    
    const chartData = {
      ...isEditingChart,
      id: isEditingChart.id || Date.now().toString()
    };

    await DataService.syncItem(STORAGE_KEYS.CHART_OF_ACCOUNTS, chartData);
    setIsEditingChart(null);
    loadData();
  };

  const handleDeleteBank = async (id: string) => {
    if (confirm('Deseja realmente excluir esta conta bancária?')) {
      await DataService.deleteItem(STORAGE_KEYS.BANK_ACCOUNTS, id);
      loadData();
    }
  };

  const handleDeleteChart = async (id: string) => {
    if (confirm('Deseja realmente excluir este item do plano de contas?')) {
      await DataService.deleteItem(STORAGE_KEYS.CHART_OF_ACCOUNTS, id);
      loadData();
    }
  };

  if (!isFinanceAuthorized) {
    return (
      <div className="bg-red-50 p-8 rounded-2xl border border-red-200 text-center">
        <svg className="w-16 h-16 text-red-400 mx-auto mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m0 0v2m0-2h2m-2 0H10m11 3a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <h3 className="text-xl font-bold text-red-900">Acesso Restrito</h3>
        <p className="text-red-700 mt-2">Você não tem permissão para acessar o módulo financeiro. Entre em contato com o administrador.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* TABS PRINCIPAIS */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-4">
        {initialTab === 'config' ? (
          <button 
            className="px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all bg-emerald-600 text-white shadow-md"
          >
            Configurações Financeiras
          </button>
        ) : (
          <>
            <button 
              onClick={() => setActiveTab('payable')}
              className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all ${activeTab === 'payable' ? 'bg-emerald-600 text-white shadow-md' : 'bg-white text-slate-500 hover:bg-slate-100'}`}
            >
              Contas a Pagar
            </button>
            <button 
              onClick={() => setActiveTab('receivable')}
              className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all ${activeTab === 'receivable' ? 'bg-emerald-600 text-white shadow-md' : 'bg-white text-slate-500 hover:bg-slate-100 opacity-60 cursor-not-allowed'}`}
            >
              Contas a Receber
            </button>
            <button 
              onClick={() => setActiveTab('reconciliation')}
              className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all ${activeTab === 'reconciliation' ? 'bg-emerald-600 text-white shadow-md' : 'bg-white text-slate-500 hover:bg-slate-100'}`}
            >
              Conciliação Bancária
            </button>
            <button 
              onClick={() => setActiveTab('diary')}
              className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all ${activeTab === 'diary' ? 'bg-emerald-600 text-white shadow-md' : 'bg-white text-slate-500 hover:bg-slate-100'}`}
            >
              Diário de Caixa
            </button>
          </>
        )}
      </div>

      {activeTab === 'config' && (
        <div className="space-y-6">
          <div className="flex gap-4">
            <button 
              onClick={() => setConfigSubTab('bank')}
              className={`flex-1 p-4 rounded-xl border transition-all text-left ${configSubTab === 'bank' ? 'bg-emerald-50 border-emerald-500 ring-1 ring-emerald-500' : 'bg-white border-slate-200 hover:border-slate-300'}`}
            >
              <h4 className="font-bold text-slate-900">Contas Bancárias</h4>
              <p className="text-xs text-slate-500">Gerencie bancos, caixas e saldos</p>
            </button>
            <button 
              onClick={() => setConfigSubTab('chart')}
              className={`flex-1 p-4 rounded-xl border transition-all text-left ${configSubTab === 'chart' ? 'bg-emerald-50 border-emerald-500 ring-1 ring-emerald-500' : 'bg-white border-slate-200 hover:border-slate-300'}`}
            >
              <h4 className="font-bold text-slate-900">Plano de Contas</h4>
              <p className="text-xs text-slate-500">Estruture suas receitas e despesas</p>
            </button>
          </div>

          {configSubTab === 'bank' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-1">
                <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 sticky top-4">
                  <h3 className="text-lg font-bold text-slate-900 mb-4">{isEditingBank?.id ? 'Editar Conta' : 'Nova Conta Bancária'}</h3>
                  <form onSubmit={handleSaveBank} className="space-y-4">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Nome da Conta (Ex: Itaú Principal)</label>
                      <input 
                        type="text" 
                        required
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-emerald-500 outline-none"
                        value={isEditingBank?.name || ''}
                        onChange={e => setIsEditingBank({ ...isEditingBank as any, name: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Banco</label>
                      <input 
                        type="text" 
                        required
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-emerald-500 outline-none"
                        value={isEditingBank?.bankName || ''}
                        onChange={e => setIsEditingBank({ ...isEditingBank as any, bankName: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Número da Conta / PIX</label>
                      <input 
                        type="text" 
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-emerald-500 outline-none"
                        value={isEditingBank?.accountNumber || ''}
                        onChange={e => setIsEditingBank({ ...isEditingBank as any, accountNumber: e.target.value })}
                      />
                    </div>
                    {!isEditingBank?.id && (
                      <div>
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Saldo Inicial (R$)</label>
                        <input 
                          type="number" 
                          step="0.01"
                          required
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-emerald-500 outline-none"
                          value={isEditingBank?.initialBalance || ''}
                          onChange={e => setIsEditingBank({ ...isEditingBank as any, initialBalance: parseFloat(e.target.value) })}
                        />
                        <div className="space-y-1 mt-4">
                          <label className="text-[10px] font-black
                            text-slate-400 uppercase tracking-widest">
                            Data do Saldo Inicial *
                          </label>
                          <input
                            type="date"
                            required
                            value={isEditingBank?.initialBalanceDate || ''}
                            onChange={e => setIsEditingBank({
                              ...isEditingBank,
                              initialBalanceDate: e.target.value
                            } as any)}
                            className="w-full bg-slate-50 border-2
                              border-slate-100 rounded-xl px-4 py-3
                              font-bold text-slate-900 outline-none
                              focus:border-emerald-500 focus:bg-white
                              transition-all"
                          />
                          <p className="text-[10px] text-slate-400 ml-1">
                            Informe a data a partir da qual o saldo
                            inicial é válido. Ex: 31/03/2026 significa
                            que o saldo registrado representa o encerramento
                            deste dia.
                          </p>
                        </div>
                      </div>
                    )}
                    <div className="flex gap-2 pt-2">
                      <button 
                        type="submit"
                        className="flex-1 bg-emerald-600 text-white py-2 rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-emerald-700 transition-all"
                      >
                        {isEditingBank?.id ? 'Atualizar' : 'Cadastrar'}
                      </button>
                      {isEditingBank && (
                        <button 
                          type="button"
                          onClick={() => setIsEditingBank(null)}
                          className="px-4 bg-slate-100 text-slate-600 py-2 rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-slate-200 transition-all"
                        >
                          X
                        </button>
                      )}
                    </div>
                  </form>
                </div>
              </div>

              <div className="lg:col-span-2">
                {saldosCalculados !== null && (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
                      <p className="text-xs text-emerald-600 font-bold uppercase tracking-wider">
                        Saldo Consolidado
                      </p>
                      <p className="text-xl font-black text-emerald-700 mt-1">
                        {new Intl.NumberFormat('pt-BR', {
                          style: 'currency', currency: 'BRL'
                        }).format(
                          saldosCalculados?.totalSaldoAtual || 0
                        )}
                      </p>
                      <p className="text-[10px] text-emerald-500 mt-1">
                        Regime de caixa
                      </p>
                    </div>

                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
                      <p className="text-xs text-blue-600 font-bold uppercase tracking-wider">
                        Entradas Futuras
                      </p>
                      <p className="text-xl font-black text-blue-700 mt-1">
                        {new Intl.NumberFormat('pt-BR', {
                          style: 'currency', currency: 'BRL'
                        }).format(
                          saldosCalculados?.totalEntradasFuturas || 0
                        )}
                      </p>
                      <p className="text-[10px] text-blue-500 mt-1">
                        A receber pendente
                      </p>
                    </div>

                    <div className="bg-red-50 border border-red-200 rounded-xl p-4">
                      <p className="text-xs text-red-600 font-bold uppercase tracking-wider">
                        Saídas Futuras
                      </p>
                      <p className="text-xl font-black text-red-700 mt-1">
                        {new Intl.NumberFormat('pt-BR', {
                          style: 'currency', currency: 'BRL'
                        }).format(
                          saldosCalculados?.totalSaidasFuturas || 0
                        )}
                      </p>
                      <p className="text-[10px] text-red-500 mt-1">
                        A pagar pendente
                      </p>
                    </div>

                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                      <p className="text-xs text-slate-600 font-bold uppercase tracking-wider">
                        Saldo Projetado
                      </p>
                      <p className={`text-xl font-black mt-1 ${(saldosCalculados?.totalSaldoProjetado || 0) >= 0 ? 'text-slate-700' : 'text-red-600'}`}>
                        {new Intl.NumberFormat('pt-BR', {
                          style: 'currency', currency: 'BRL'
                        }).format(
                          saldosCalculados?.totalSaldoProjetado || 0
                        )}
                      </p>
                      <p className="text-[10px] text-slate-400 mt-1">
                        Caixa + pendentes
                      </p>
                    </div>
                  </div>
                )}
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Conta / Banco</th>
                        <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Identificação</th>
                        <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-wider text-right">Saldo Atual</th>
                        <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-wider text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bankAccounts.map(bank => {
                        const saldoConta = saldosCalculados?.contas.find(s => s.bankAccountId === bank.id);
                        return (
                        <tr key={bank.id} className="hover:bg-slate-50/50 transition-all">
                          <td className="px-6 py-4">
                            <p className="text-sm font-bold text-slate-900">{bank.name}</p>
                            <p className="text-[10px] text-slate-500 uppercase font-medium">{bank.bankName}</p>
                          </td>
                          <td className="px-6 py-4 text-xs font-medium text-slate-600">{bank.accountNumber || '-'}</td>
                          <td className="px-6 py-4 text-right">
                            <div className="space-y-1 flex flex-col items-end">
                              {/* Saldo Atual — regime de caixa */}
                              <div className="flex items-center gap-2">
                                <span className="text-xs text-slate-400">
                                  Saldo atual:
                                </span>
                                <span className={`font-black text-sm ${(saldoConta?.saldoAtual || 0) >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                                  {new Intl.NumberFormat('pt-BR', {
                                    style: 'currency',
                                    currency: 'BRL'
                                  }).format(saldoConta?.saldoAtual ?? bank.currentBalance)}
                                </span>
                              </div>

                              {/* Saldo Projetado */}
                              <div className="flex items-center gap-2">
                                <span className="text-xs text-slate-400">
                                  Projetado:
                                </span>
                                <span className={`text-xs font-semibold ${(saldoConta?.saldoProjetado || 0) >= 0 ? 'text-blue-600' : 'text-red-500'}`}>
                                  {new Intl.NumberFormat('pt-BR', {
                                    style: 'currency',
                                    currency: 'BRL'
                                  }).format(saldoConta?.saldoProjetado ?? bank.currentBalance)}
                                </span>
                              </div>

                              {/* Data de corte */}
                              {bank.initialBalanceDate && (
                                <div className="text-[10px] text-slate-400">
                                  Base: {new Date(bank.initialBalanceDate + 'T12:00:00').toLocaleDateString('pt-BR')}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4 text-right">
                            <div className="flex justify-end gap-2">
                              <button 
                                onClick={() => setIsEditingBank(bank)}
                                className="p-2 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-all"
                              >
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                                </svg>
                              </button>
                              <button 
                                onClick={() => handleDeleteBank(bank.id)}
                                className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all"
                              >
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );})}
                      {bankAccounts.length === 0 && (
                        <tr>
                          <td colSpan={4} className="px-6 py-12 text-center text-slate-400 text-xs uppercase tracking-widest font-medium">Nenhuma conta cadastrada</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {configSubTab === 'chart' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-1">
                <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 sticky top-4">
                  <h3 className="text-lg font-bold text-slate-900 mb-4">{isEditingChart?.id ? 'Editar Item' : 'Novo Item no Plano'}</h3>
                  <form onSubmit={handleSaveChart} className="space-y-4">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Tipo</label>
                      <select 
                        required
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-emerald-500 outline-none"
                        value={isEditingChart?.type || ''}
                        onChange={e => setIsEditingChart({ ...isEditingChart as any, type: e.target.value as any, group: '' })}
                      >
                        <option value="">Selecione...</option>
                        <option value="Receita">Receita</option>
                        <option value="Despesa">Despesa</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Grupo</label>
                      <select 
                        required
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-emerald-500 outline-none"
                        value={isEditingChart?.group || ''}
                        onChange={e => setIsEditingChart({ ...isEditingChart as any, group: e.target.value })}
                        disabled={!isEditingChart?.type}
                      >
                        <option value="">Selecione o grupo...</option>
                        {isEditingChart?.type === 'Receita' ? (
                          <>
                            <option value="RECEITA BRUTA">RECEITA BRUTA</option>
                            <option value="RECEITAS NÃO OPERACIONAIS">RECEITAS NÃO OPERACIONAIS</option>
                            <option value="OUTRAS RECEITAS">OUTRAS RECEITAS</option>
                            <option value="TRANSFERÊNCIAS ENTRE CONTAS">TRANSFERÊNCIAS ENTRE CONTAS</option>
                          </>
                        ) : isEditingChart?.type === 'Despesa' ? (
                          <>
                            <option value="DEDUÇÕES DE VENDAS">DEDUÇÕES DE VENDAS</option>
                            <option value="CUSTOS DOS PRODUTOS VENDIDOS (CPV)">CUSTOS DOS PRODUTOS VENDIDOS (CPV)</option>
                            <option value="DESPESAS OPERACIONAIS - COMERCIAIS">DESPESAS OPERACIONAIS - COMERCIAIS</option>
                            <option value="DESPESAS OPERACIONAIS - ADMINISTRATIVAS">DESPESAS OPERACIONAIS - ADMINISTRATIVAS</option>
                            <option value="DESPESAS NÃO OPERACIONAIS">DESPESAS NÃO OPERACIONAIS</option>
                            <option value="OUTRAS DESPESAS">OUTRAS DESPESAS</option>
                            <option value="TRANSFERÊNCIAS ENTRE CONTAS">TRANSFERÊNCIAS ENTRE CONTAS</option>
                          </>
                        ) : null}
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Categoria (Ex: Aluguel)</label>
                      <input 
                        type="text" 
                        required
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-emerald-500 outline-none"
                        value={isEditingChart?.category || ''}
                        onChange={e => setIsEditingChart({ ...isEditingChart as any, category: e.target.value })}
                      />
                    </div>
                    <div className="flex gap-2 pt-2">
                      <button 
                        type="submit"
                        className="flex-1 bg-emerald-600 text-white py-2 rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-emerald-700 transition-all"
                      >
                        {isEditingChart?.id ? 'Atualizar' : 'Cadastrar'}
                      </button>
                      {isEditingChart && (
                        <button 
                          type="button"
                          onClick={() => setIsEditingChart(null)}
                          className="px-4 bg-slate-100 text-slate-600 py-2 rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-slate-200 transition-all"
                        >
                          X
                        </button>
                      )}
                    </div>
                  </form>
                </div>
              </div>

              <div className="lg:col-span-2">
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Tipo</th>
                        <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Grupo</th>
                        <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Categoria</th>
                        <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-wider text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {chartOfAccounts.sort((a, b) => a.type.localeCompare(b.type)).map(item => (
                        <tr key={item.id} className="hover:bg-slate-50/50 transition-all">
                          <td className="px-6 py-4">
                            <span className={`px-2 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider ${item.type === 'Receita' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                              {item.type}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-xs font-bold text-slate-700 uppercase tracking-tight">{item.group}</td>
                          <td className="px-6 py-4 text-xs font-medium text-slate-600">{item.category}</td>
                          <td className="px-6 py-4 text-right">
                            <div className="flex justify-end gap-2">
                              <button 
                                onClick={() => setIsEditingChart(item)}
                                className="p-2 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-all"
                              >
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                                </svg>
                              </button>
                              <button 
                                onClick={() => handleDeleteChart(item.id)}
                                className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all"
                              >
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {chartOfAccounts.length === 0 && (
                        <tr>
                          <td colSpan={4} className="px-6 py-12 text-center text-slate-400 text-xs uppercase tracking-widest font-medium">Nenhum item cadastrado</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'payable' && (
        <div className="space-y-6">
          {/* FILTROS RETRÁTEIS */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <button 
              onClick={() => setIsFiltersExpanded(!isFiltersExpanded)}
              className="w-full px-6 py-4 flex items-center justify-between hover:bg-slate-50 transition-all"
            >
              <div className="flex items-center gap-3">
                <div className="p-2 bg-slate-100 rounded-lg">
                  <svg className="w-4 h-4 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
                  </svg>
                </div>
                <span className="text-sm font-bold text-slate-900 uppercase tracking-wider">Filtros de Busca</span>
              </div>
              <svg className={`w-5 h-5 text-slate-400 transition-transform ${isFiltersExpanded ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
            
            {isFiltersExpanded && (
              <div className="p-6 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 animate-in slide-in-from-top duration-300">
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">Descrição / Fornecedor</label>
                  <input 
                    type="text" 
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-emerald-500"
                    placeholder="Buscar..."
                    value={filters.description}
                    onChange={e => setFilters({ ...filters, description: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">Status</label>
                  <select 
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-emerald-500"
                    value={filters.status}
                    onChange={e => setFilters({ ...filters, status: e.target.value })}
                  >
                    <option value="ALL">Todos</option>
                    <option value="Pendente">Pendente</option>
                    <option value="Pago">Pago</option>
                    <option value="Atrasado">Atrasado</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">Início</label>
                  <input 
                    type="date" 
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-emerald-500"
                    value={filters.startDate}
                    onChange={e => setFilters({ ...filters, startDate: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">Fim</label>
                  <input 
                    type="date" 
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-emerald-500"
                    value={filters.endDate}
                    onChange={e => setFilters({ ...filters, endDate: e.target.value })}
                  />
                </div>
              </div>
            )}
          </div>

          {/* AÇÕES EM LOTE E NOVO */}
          <div className="flex justify-between items-center">
            <div className="flex gap-2">
              {selectedPayables.length > 0 && (
                <>
                  <button 
                    onClick={() => handleBatchStatus('Pago')}
                    className="bg-emerald-50 text-emerald-600 px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest border border-emerald-100 hover:bg-emerald-100 transition-all"
                  >
                    Baixa em Lote ({selectedPayables.length})
                  </button>
                  <button 
                    onClick={handleBatchDelete}
                    className="bg-red-50 text-red-600 px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest border border-red-100 hover:bg-red-100 transition-all"
                  >
                    Excluir Selecionados ({selectedPayables.length})
                  </button>
                </>
              )}
            </div>
            <button 
              onClick={() => {
                setIsEditingPayable({
                  description: '',
                  provider: '',
                  amount: 0,
                  dueDate: new Date().toISOString().split('T')[0],
                  status: 'Pendente',
                  bankAccountId: bankAccounts[0]?.id || '',
                  chartOfAccountId: chartOfAccounts[0]?.id || ''
                });
                setShowPayableModal(true);
              }}
              className="bg-slate-950 text-white px-6 py-2.5 rounded-lg text-[10px] font-black uppercase tracking-widest shadow-md hover:bg-slate-900 transition-all active:scale-95"
            >
              + Novo Lançamento
            </button>
          </div>

          {/* TABELA DE CONTAS A PAGAR */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-4 w-10">
                      <input 
                        type="checkbox" 
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        checked={selectedPayables.length === filteredPayables.length && filteredPayables.length > 0}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedPayables(filteredPayables.map((p: PayableAccount) => p.id));
                          else setSelectedPayables([]);
                        }}
                      />
                    </th>
                    <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Vencimento</th>
                    <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Descrição / Fornecedor</th>
                    <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Plano de Contas</th>
                    <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-wider text-right">Valor</th>
                    <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-wider text-center">Status</th>
                    <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-wider text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPayables.map((payable: PayableAccount) => {
                    const chart = chartOfAccounts.find(c => c.id === payable.chartOfAccountId);
                    const bank = bankAccounts.find(b => b.id === payable.bankAccountId);
                    const isOverdue = payable.status === 'Pendente' && new Date(payable.dueDate) < new Date(new Date().setHours(0,0,0,0));
                    
                    return (
                      <tr key={payable.id} className={`hover:bg-slate-50/50 transition-all ${selectedPayables.includes(payable.id) ? 'bg-emerald-50/30' : ''}`}>
                        <td className="px-6 py-4">
                          <input 
                            type="checkbox" 
                            className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                            checked={selectedPayables.includes(payable.id)}
                            onChange={() => {
                              if (selectedPayables.includes(payable.id)) setSelectedPayables(selectedPayables.filter(id => id !== payable.id));
                              else setSelectedPayables([...selectedPayables, payable.id]);
                            }}
                          />
                        </td>
                        <td className="px-6 py-4">
                          <p className={`text-sm font-bold ${isOverdue ? 'text-red-600' : 'text-slate-900'}`}>
                            {new Date(payable.dueDate).toLocaleDateString('pt-BR')}
                          </p>
                          {payable.installments && (
                            <p className="text-[9px] font-black text-slate-400 uppercase">Parc. {payable.installments.current}/{payable.installments.total}</p>
                          )}
                        </td>
                        <td className="px-6 py-4">
                          <p className="text-sm font-bold text-slate-900">{payable.description}</p>
                          <p className="text-[10px] text-slate-500 uppercase font-medium">{payable.provider}</p>
                        </td>
                        <td className="px-6 py-4">
                          <p className="text-xs font-bold text-slate-700 uppercase tracking-tight">{chart?.category || 'N/A'}</p>
                          <p className="text-[9px] text-slate-400 uppercase">{bank?.name || 'N/A'}</p>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <p className="text-sm font-black text-slate-900">{formatCurrency(payable.amount)}</p>
                        </td>
                        <td className="px-6 py-4 text-center">
                          <button 
                            onClick={() => handleToggleStatus(payable)}
                            className={`px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-wider transition-all ${
                              payable.status === 'Pago' ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' : 
                              isOverdue ? 'bg-red-100 text-red-700 hover:bg-red-200' : 'bg-amber-100 text-amber-700 hover:bg-amber-200'
                            }`}
                          >
                            {payable.status === 'Pago' ? 'Pago' : isOverdue ? 'Atrasado' : 'Pendente'}
                          </button>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex justify-end gap-2">
                            <button 
                              onClick={() => {
                                setIsEditingPayable(payable);
                                setShowPayableModal(true);
                              }}
                              className="p-2 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-all"
                            >
                              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                              </svg>
                            </button>
                            <button 
                              onClick={() => handleDeletePayable(payable.id)}
                              className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all"
                            >
                              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredPayables.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-6 py-12 text-center text-slate-400 text-xs uppercase tracking-widest font-medium">Nenhum lançamento encontrado</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'receivable' && (
        <div className="space-y-6">
          {/* FILTROS RETRÁTEIS */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <button 
              onClick={() => setIsFiltersExpanded(!isFiltersExpanded)}
              className="w-full px-6 py-4 flex items-center justify-between hover:bg-slate-50 transition-all"
            >
              <div className="flex items-center gap-3">
                <div className="p-2 bg-slate-100 rounded-lg">
                  <svg className="w-4 h-4 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
                  </svg>
                </div>
                <span className="text-sm font-bold text-slate-900 uppercase tracking-wider">Filtros de Busca</span>
              </div>
              <svg className={`w-5 h-5 text-slate-400 transition-transform ${isFiltersExpanded ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
            
            {isFiltersExpanded && (
              <div className="p-6 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 animate-in slide-in-from-top duration-300">
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">Descrição / Cliente</label>
                  <input 
                    type="text" 
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-emerald-500"
                    placeholder="Buscar..."
                    value={filters.description}
                    onChange={e => setFilters({ ...filters, description: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">Status</label>
                  <select 
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-emerald-500"
                    value={filters.status}
                    onChange={e => setFilters({ ...filters, status: e.target.value })}
                  >
                    <option value="ALL">Todos</option>
                    <option value="Pendente">Pendente</option>
                    <option value="Recebido">Recebido</option>
                    <option value="Atrasado">Atrasado</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">Início</label>
                  <input 
                    type="date" 
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-emerald-500"
                    value={filters.startDate}
                    onChange={e => setFilters({ ...filters, startDate: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">Fim</label>
                  <input 
                    type="date" 
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-emerald-500"
                    value={filters.endDate}
                    onChange={e => setFilters({ ...filters, endDate: e.target.value })}
                  />
                </div>
              </div>
            )}
          </div>

          {/* AÇÕES EM LOTE E NOVO */}
          <div className="flex justify-between items-center">
            <div className="flex gap-2">
              {selectedReceivables.length > 0 && (
                <>
                  <button 
                    onClick={() => handleBatchReceivableStatus('Recebido')}
                    className="bg-emerald-50 text-emerald-600 px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest border border-emerald-100 hover:bg-emerald-100 transition-all"
                  >
                    Recebimento em Lote ({selectedReceivables.length})
                  </button>
                  <button 
                    onClick={handleBatchDeleteReceivables}
                    className="bg-red-50 text-red-600 px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest border border-red-100 hover:bg-red-100 transition-all"
                  >
                    Excluir Selecionados ({selectedReceivables.length})
                  </button>
                </>
              )}
            </div>
            <button 
              onClick={() => {
                setIsEditingReceivable({
                  description: '',
                  client: '',
                  amount: 0,
                  dueDate: new Date().toISOString().split('T')[0],
                  status: 'Pendente',
                  bankAccountId: bankAccounts[0]?.id || '',
                  chartOfAccountId: chartOfAccounts[0]?.id || ''
                });
                setShowReceivableModal(true);
              }}
              className="bg-slate-950 text-white px-6 py-2.5 rounded-lg text-[10px] font-black uppercase tracking-widest shadow-md hover:bg-slate-900 transition-all active:scale-95"
            >
              + Novo Recebimento
            </button>
          </div>

          {/* TABELA DE CONTAS A RECEBER */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-4 w-10">
                      <input 
                        type="checkbox" 
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        checked={selectedReceivables.length === filteredReceivables.length && filteredReceivables.length > 0}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedReceivables(filteredReceivables.map((r: ReceivableAccount) => r.id));
                          else setSelectedReceivables([]);
                        }}
                      />
                    </th>
                    <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Vencimento</th>
                    <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Descrição / Cliente</th>
                    <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Plano de Contas</th>
                    <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-wider text-right">Valor</th>
                    <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-wider text-center">Status</th>
                    <th className="px-6 py-4 text-[10px] font-bold text-slate-500 uppercase tracking-wider text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredReceivables.map((receivable: ReceivableAccount) => {
                    const chart = chartOfAccounts.find(c => c.id === receivable.chartOfAccountId);
                    const bank = bankAccounts.find(b => b.id === receivable.bankAccountId);
                    const isOverdue = receivable.status === 'Pendente' && new Date(receivable.dueDate) < new Date(new Date().setHours(0,0,0,0));
                    
                    return (
                      <tr key={receivable.id} className={`hover:bg-slate-50/50 transition-all ${selectedReceivables.includes(receivable.id) ? 'bg-emerald-50/30' : ''}`}>
                        <td className="px-6 py-4">
                          <input 
                            type="checkbox" 
                            className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                            checked={selectedReceivables.includes(receivable.id)}
                            onChange={() => {
                              if (selectedReceivables.includes(receivable.id)) setSelectedReceivables(selectedReceivables.filter(id => id !== receivable.id));
                              else setSelectedReceivables([...selectedReceivables, receivable.id]);
                            }}
                          />
                        </td>
                        <td className="px-6 py-4">
                          <p className={`text-sm font-bold ${isOverdue ? 'text-red-600' : 'text-slate-900'}`}>
                            {new Date(receivable.dueDate).toLocaleDateString('pt-BR')}
                          </p>
                          {receivable.installments && (
                            <p className="text-[9px] font-black text-slate-400 uppercase">Parc. {receivable.installments.current}/{receivable.installments.total}</p>
                          )}
                        </td>
                        <td className="px-6 py-4">
                          <p className="text-sm font-bold text-slate-900">{receivable.description}</p>
                          <p className="text-[10px] text-slate-500 uppercase font-medium">{receivable.client}</p>
                        </td>
                        <td className="px-6 py-4">
                          <p className="text-xs font-bold text-slate-700 uppercase tracking-tight">{chart?.category || 'N/A'}</p>
                          <p className="text-[9px] text-slate-400 uppercase">{bank?.name || 'N/A'}</p>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <p className="text-sm font-black text-slate-900">{formatCurrency(receivable.amount)}</p>
                        </td>
                        <td className="px-6 py-4 text-center">
                          <button 
                            onClick={() => handleToggleReceivableStatus(receivable)}
                            className={`px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-wider transition-all ${
                              receivable.status === 'Recebido' ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' : 
                              isOverdue ? 'bg-red-100 text-red-700 hover:bg-red-200' : 'bg-amber-100 text-amber-700 hover:bg-amber-200'
                            }`}
                          >
                            {receivable.status === 'Recebido' ? 'Recebido' : isOverdue ? 'Atrasado' : 'Pendente'}
                          </button>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex justify-end gap-2">
                            <button 
                              onClick={() => {
                                setIsEditingReceivable(receivable);
                                setShowReceivableModal(true);
                              }}
                              className="p-2 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-all"
                            >
                              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                              </svg>
                            </button>
                            <button 
                              onClick={() => handleDeleteReceivable(receivable.id)}
                              className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all"
                            >
                              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredReceivables.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-6 py-12 text-center text-slate-400 text-xs uppercase tracking-widest font-medium">Nenhum lançamento encontrado</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'reconciliation' && (
        <ConciliacaoBancaria
          bankAccounts={bankAccounts}
          payables={payables}
          receivables={receivables}
          chartOfAccounts={chartOfAccounts}
          sellers={users.filter(u =>
            u.role === UserRole.SELLER ||
            u.role === UserRole.ADMIN
          )}
          onUpdatePayable={handleUpdatePayable}
          onUpdateReceivable={handleUpdateReceivable}
        />
      )}

      {activeTab === 'diary' && (
        <DiarioCaixa
          payables={payables}
          receivables={receivables}
          bankAccounts={bankAccounts}
          currentUserName="Admin Granix"
        />
      )}

      {activeTab !== 'config' &&
       activeTab !== 'accounts' &&
       activeTab !== 'payable' &&
       activeTab !== 'receivable' &&
       activeTab !== 'reconciliation' &&
       activeTab !== 'diary' && (
        <div className="bg-white p-12 rounded-2xl shadow-sm border border-slate-200 text-center">
          <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4 border border-slate-100">
            <svg className="w-8 h-8 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h3 className="text-lg font-bold text-slate-900">Módulo em Desenvolvimento</h3>
          <p className="text-slate-500 text-sm mt-2">Esta funcionalidade será liberada conforme o cronograma de implantação.</p>
        </div>
      )}

      {showReceivableModal && isEditingReceivable && (
        <ReceivableModal 
          receivable={isEditingReceivable}
          bankAccounts={bankAccounts}
          chartOfAccounts={chartOfAccounts}
          setChartOfAccounts={setChartOfAccounts}
          onClose={() => {
            setShowReceivableModal(false);
            setIsEditingReceivable(null);
          }}
          onSave={handleSaveReceivable}
        />
      )}

      {showPayableModal && isEditingPayable && (
        <PayableModal 
          payable={isEditingPayable}
          bankAccounts={bankAccounts}
          chartOfAccounts={chartOfAccounts}
          setChartOfAccounts={setChartOfAccounts}
          onClose={() => {
            setShowPayableModal(false);
            setIsEditingPayable(null);
          }}
          onSave={handleSavePayable}
        />
      )}
    </div>
  );
};

interface ReceivableModalProps {
  receivable: Partial<ReceivableAccount>;
  bankAccounts: BankAccount[];
  chartOfAccounts: ChartOfAccount[];
  setChartOfAccounts: React.Dispatch<React.SetStateAction<ChartOfAccount[]>>;
  onClose: () => void;
  onSave: (data: Partial<ReceivableAccount>, installments: number) => void;
}

const ReceivableModal: React.FC<ReceivableModalProps> = ({ receivable, bankAccounts, chartOfAccounts, setChartOfAccounts, onClose, onSave }) => {
  const [formData, setFormData] = useState<Partial<ReceivableAccount>>(receivable);
  const [installments, setInstallments] = useState(1);
  const [showQuickChart, setShowQuickChart] = useState<'receita' | 'despesa' | null>(null);
  const [quickChartData, setQuickChartData] = useState({ group: '', category: '' });

  const selectedChart = chartOfAccounts.find((c: ChartOfAccount) => c.id === formData.chartOfAccountId);
  const selectedBank = bankAccounts.find((b: BankAccount) => b.id === formData.bankAccountId);

  return (
    <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl w-full max-w-5xl overflow-hidden shadow-2xl animate-in zoom-in-95 duration-300 flex flex-col md:flex-row h-[90vh] md:h-auto max-h-[90vh]">
        
        {/* SIDEBAR DE RESUMO (DESKTOP) */}
        <div className="w-full md:w-80 bg-slate-900 p-8 text-white flex flex-col justify-between border-r border-slate-800">
          <div>
            <div className="flex items-center gap-3 mb-8">
              <div className="p-2 bg-blue-500/20 rounded-xl">
                <svg className="w-6 h-6 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="font-black uppercase tracking-widest text-xs italic">Resumo do Recebimento</h3>
            </div>

            <div className="space-y-6">
              <div>
                <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1 italic">Valor Total</p>
                <p className="text-3xl font-black text-blue-400 tracking-tighter">{formatCurrency(formData.amount || 0)}</p>
              </div>

              {installments > 1 && (
                <div className="p-4 bg-slate-800/50 rounded-2xl border border-slate-700">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 italic">Plano de Parcelas</p>
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs font-bold">
                      <span className="text-slate-500">Nº Parcelas:</span>
                      <span>{installments}x</span>
                    </div>
                    <div className="flex justify-between text-xs font-bold">
                      <span className="text-slate-500">Valor Parcela:</span>
                      <span className="text-blue-400">{formatCurrency((formData.amount || 0) / installments)}</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-4 pt-4 border-t border-slate-800">
                <div className="flex items-start gap-3">
                  <div className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-1.5 shadow-[0_0_8px_rgba(59,130,246,0.6)]"></div>
                  <div>
                    <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest italic">Categoria</p>
                    <p className="text-xs font-bold text-slate-200">{selectedChart?.category || 'Não selecionada'}</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shadow-[0_0_8px_rgba(16,185,129,0.6)]"></div>
                  <div>
                    <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest italic">Destino</p>
                    <p className="text-xs font-bold text-slate-200">{selectedBank?.name || 'Não selecionada'}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-800 hidden md:block">
            <p className="text-[9px] text-slate-500 font-bold italic leading-relaxed">
              * Certifique-se de que os dados estão corretos. Lançamentos parcelados serão gerados automaticamente como previsões.
            </p>
          </div>
        </div>

        {/* FORMULÁRIO PRINCIPAL */}
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-8 py-6 flex justify-between items-center border-b border-slate-100">
            <h3 className="text-slate-900 font-black uppercase tracking-widest text-sm italic">
              {receivable.id ? 'Editar Recebimento' : 'Novo Recebimento a Receber'}
            </h3>
            <button onClick={onClose} className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-xl transition-all">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>
          
          <form 
            onSubmit={(e) => { e.preventDefault(); onSave(formData, installments); }} 
            className="p-8 space-y-8 overflow-y-auto flex-1 custom-scrollbar"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1 flex items-center gap-2">
                  <span className="w-1 h-1 bg-blue-500 rounded-full"></span>
                  Descrição da Receita
                </label>
                <input 
                  type="text" 
                  required
                  className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-4 font-bold text-slate-900 outline-none focus:border-blue-500 focus:bg-white transition-all shadow-sm"
                  value={formData.description || ''}
                  onChange={e => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Ex: Venda de Bancada Cozinha"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1 flex items-center gap-2">
                  <span className="w-1 h-1 bg-blue-500 rounded-full"></span>
                  Cliente / Pagador
                </label>
                <input 
                  type="text" 
                  required
                  className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-4 font-bold text-slate-900 outline-none focus:border-blue-500 focus:bg-white transition-all shadow-sm"
                  value={formData.client || ''}
                  onChange={e => setFormData({ ...formData, client: e.target.value })}
                  placeholder="Nome do Cliente"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1 flex items-center gap-2">
                  <span className="w-1 h-1 bg-blue-500 rounded-full"></span>
                  Conta Bancária de Destino
                </label>
                <div className="relative">
                  <select 
                    required
                    className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-4 font-bold text-slate-900 outline-none focus:border-blue-500 focus:bg-white appearance-none transition-all shadow-sm"
                    value={formData.bankAccountId || ''}
                    onChange={e => setFormData({ ...formData, bankAccountId: e.target.value })}
                  >
                    {bankAccounts.map((b: BankAccount) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                  <div className="absolute right-5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                  </div>
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1 flex items-center gap-2">
                  <span className="w-1 h-1 bg-blue-500 rounded-full"></span>
                  Classificação (Plano de Contas)
                </label>
                <div className="relative">
                  <select 
                    required
                    className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-4 font-bold text-slate-900 outline-none focus:border-blue-500 focus:bg-white appearance-none transition-all shadow-sm"
                    value={formData.chartOfAccountId || ''}
                    onChange={e => setFormData({ ...formData, chartOfAccountId: e.target.value })}
                  >
                    {chartOfAccounts.filter((c: ChartOfAccount) => c.type === 'Receita').map((c: ChartOfAccount) => (
                      <option key={c.id} value={c.id}>{c.category} ({c.group})</option>
                    ))}
                  </select>
                  <div className="absolute right-5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setQuickChartData({ group: '', category: '' });
                    setShowQuickChart('receita');
                  }}
                  className="text-xs text-blue-600 hover:text-blue-800 flex items-center gap-1 mt-1 ml-1"
                >
                  <span>+</span> Nova categoria de receita
                </button>

                {showQuickChart === 'receita' && (
                  <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 mt-2 space-y-2">
                    <p className="text-xs font-bold text-blue-700">Nova Categoria de Receita</p>
                    <select
                      value={quickChartData.group}
                      onChange={e => setQuickChartData({...quickChartData, group: e.target.value})}
                      className="w-full bg-white border border-blue-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
                    >
                      <option value="">Selecione o grupo...</option>
                      <option value="RECEITA BRUTA">RECEITA BRUTA</option>
                      <option value="RECEITAS NÃO OPERACIONAIS">RECEITAS NÃO OPERACIONAIS</option>
                      <option value="OUTRAS RECEITAS">OUTRAS RECEITAS</option>
                      <option value="TRANSFERÊNCIAS ENTRE CONTAS">TRANSFERÊNCIAS ENTRE CONTAS</option>
                    </select>
                    <input
                      type="text"
                      placeholder="Nome da categoria..."
                      value={quickChartData.category}
                      onChange={e => setQuickChartData({...quickChartData, category: e.target.value})}
                      className="w-full bg-white border border-blue-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-blue-500"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          if (!quickChartData.group || !quickChartData.category.trim()) {
                            alert('Preencha o grupo e o nome da categoria.');
                            return;
                          }
                          const newChart: ChartOfAccount = {
                            id: Date.now().toString(),
                            type: 'Receita',
                            group: quickChartData.group,
                            category: quickChartData.category.trim()
                          };
                          await DataService.syncItem(STORAGE_KEYS.CHART_OF_ACCOUNTS, newChart);
                          setChartOfAccounts(prev => [...prev, newChart]);
                          setFormData({...formData, chartOfAccountId: newChart.id});
                          setShowQuickChart(null);
                          setQuickChartData({ group: '', category: '' });
                        }}
                        className="flex-1 bg-blue-600 text-white rounded-lg py-1.5 text-xs font-bold hover:bg-blue-700"
                      >
                        Salvar categoria
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowQuickChart(null)}
                        className="px-3 bg-white border border-blue-200 text-blue-600 rounded-lg py-1.5 text-xs hover:bg-blue-50"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1 flex items-center gap-2">
                  <span className="w-1 h-1 bg-blue-500 rounded-full"></span>
                  Data de Previsão
                </label>
                <input 
                  type="date" 
                  required
                  className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-4 font-bold text-slate-900 outline-none focus:border-blue-500 focus:bg-white transition-all shadow-sm"
                  value={formData.dueDate || ''}
                  onChange={e => setFormData({ ...formData, dueDate: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1 flex items-center gap-2">
                  <span className="w-1 h-1 bg-blue-500 rounded-full"></span>
                  Valor Total a Receber
                </label>
                <div className="relative">
                  <span className="absolute left-5 top-1/2 -translate-y-1/2 font-black text-slate-400 text-sm">R$</span>
                  <input 
                    type="number" 
                    step="0.01"
                    required
                    className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl pl-12 pr-5 py-4 font-black text-lg text-slate-900 outline-none focus:border-blue-500 focus:bg-white transition-all shadow-sm"
                    value={formData.amount || ''}
                    onChange={e => setFormData({ ...formData, amount: parseFloat(e.target.value) })}
                    placeholder="0,00"
                  />
                </div>
              </div>
              {!formData.id && (
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1 flex items-center gap-2">
                    <span className="w-1 h-1 bg-blue-500 rounded-full"></span>
                    Número de Parcelas
                  </label>
                  <input 
                    type="number" 
                    min="1"
                    max="48"
                    className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-4 font-bold text-slate-900 outline-none focus:border-blue-500 focus:bg-white transition-all shadow-sm"
                    value={installments}
                    onChange={e => setInstallments(parseInt(e.target.value))}
                  />
                </div>
              )}
              <div className="space-y-2 md:col-span-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1 flex items-center gap-2">
                  <span className="w-1 h-1 bg-blue-500 rounded-full"></span>
                  Observações Internas
                </label>
                <textarea 
                  rows={3}
                  className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-4 font-medium text-sm text-slate-700 outline-none focus:border-blue-500 focus:bg-white transition-all shadow-sm resize-none"
                  value={formData.notes || ''}
                  onChange={e => setFormData({ ...formData, notes: e.target.value })}
                  placeholder="Informações adicionais sobre este recebimento..."
                />
              </div>
            </div>
            
            <div className="pt-4 pb-2">
              <button 
                type="submit"
                className="w-full bg-blue-600 text-white px-8 py-5 rounded-2xl font-black text-sm uppercase tracking-[0.2em] shadow-xl hover:bg-blue-500 border-b-4 border-blue-800 active:scale-[0.98] transition-all flex items-center justify-center gap-3"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>
                Confirmar Lançamento de Receita
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

interface PayableModalProps {
  payable: Partial<PayableAccount>;
  bankAccounts: BankAccount[];
  chartOfAccounts: ChartOfAccount[];
  setChartOfAccounts: React.Dispatch<React.SetStateAction<ChartOfAccount[]>>;
  onClose: () => void;
  onSave: (data: Partial<PayableAccount>, installments: number) => void;
}

const PayableModal: React.FC<PayableModalProps> = ({ payable, bankAccounts, chartOfAccounts, setChartOfAccounts, onClose, onSave }) => {
  const [formData, setFormData] = useState<Partial<PayableAccount>>(payable);
  const [installments, setInstallments] = useState(1);
  const [showQuickChart, setShowQuickChart] = useState<'receita' | 'despesa' | null>(null);
  const [quickChartData, setQuickChartData] = useState({ group: '', category: '' });

  const selectedChart = chartOfAccounts.find((c: ChartOfAccount) => c.id === formData.chartOfAccountId);
  const selectedBank = bankAccounts.find((b: BankAccount) => b.id === formData.bankAccountId);

  return (
    <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl w-full max-w-5xl overflow-hidden shadow-2xl animate-in zoom-in-95 duration-300 flex flex-col md:flex-row h-[90vh] md:h-auto max-h-[90vh]">
        
        {/* SIDEBAR DE RESUMO (DESKTOP) */}
        <div className="w-full md:w-80 bg-slate-900 p-8 text-white flex flex-col justify-between border-r border-slate-800">
          <div>
            <div className="flex items-center gap-3 mb-8">
              <div className="p-2 bg-emerald-500/20 rounded-xl">
                <svg className="w-6 h-6 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                </svg>
              </div>
              <h3 className="font-black uppercase tracking-widest text-xs italic">Resumo do Lançamento</h3>
            </div>

            <div className="space-y-6">
              <div>
                <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1 italic">Valor Total</p>
                <p className="text-3xl font-black text-emerald-400 tracking-tighter">{formatCurrency(formData.amount || 0)}</p>
              </div>

              {installments > 1 && (
                <div className="p-4 bg-slate-800/50 rounded-2xl border border-slate-700">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 italic">Plano de Parcelas</p>
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs font-bold">
                      <span className="text-slate-500">Nº Parcelas:</span>
                      <span>{installments}x</span>
                    </div>
                    <div className="flex justify-between text-xs font-bold">
                      <span className="text-slate-500">Valor Parcela:</span>
                      <span className="text-emerald-400">{formatCurrency((formData.amount || 0) / installments)}</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-4 pt-4 border-t border-slate-800">
                <div className="flex items-start gap-3">
                  <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shadow-[0_0_8px_rgba(16,185,129,0.6)]"></div>
                  <div>
                    <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest italic">Categoria</p>
                    <p className="text-xs font-bold text-slate-200">{selectedChart?.category || 'Não selecionada'}</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <div className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-1.5 shadow-[0_0_8px_rgba(59,130,246,0.6)]"></div>
                  <div>
                    <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest italic">Origem</p>
                    <p className="text-xs font-bold text-slate-200">{selectedBank?.name || 'Não selecionada'}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-800 hidden md:block">
            <p className="text-[9px] text-slate-500 font-bold italic leading-relaxed">
              * Certifique-se de que os dados estão corretos antes de confirmar. Lançamentos parcelados serão gerados automaticamente.
            </p>
          </div>
        </div>

        {/* FORMULÁRIO PRINCIPAL */}
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-8 py-6 flex justify-between items-center border-b border-slate-100">
            <h3 className="text-slate-900 font-black uppercase tracking-widest text-sm italic">
              {payable.id ? 'Editar Lançamento' : 'Novo Lançamento a Pagar'}
            </h3>
            <button onClick={onClose} className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-xl transition-all">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>
          
          <form 
            onSubmit={(e) => { e.preventDefault(); onSave(formData, installments); }} 
            className="p-8 space-y-8 overflow-y-auto flex-1 custom-scrollbar"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1 flex items-center gap-2">
                  <span className="w-1 h-1 bg-emerald-500 rounded-full"></span>
                  Descrição do Gasto
                </label>
                <input 
                  type="text" 
                  required
                  className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-4 font-bold text-slate-900 outline-none focus:border-emerald-500 focus:bg-white transition-all shadow-sm"
                  value={formData.description || ''}
                  onChange={e => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Ex: Compra de Chapas de Mármore"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1 flex items-center gap-2">
                  <span className="w-1 h-1 bg-emerald-500 rounded-full"></span>
                  Fornecedor / Beneficiário
                </label>
                <input 
                  type="text" 
                  required
                  className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-4 font-bold text-slate-900 outline-none focus:border-emerald-500 focus:bg-white transition-all shadow-sm"
                  value={formData.provider || ''}
                  onChange={e => setFormData({ ...formData, provider: e.target.value })}
                  placeholder="Nome da Empresa ou Pessoa"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1 flex items-center gap-2">
                  <span className="w-1 h-1 bg-emerald-500 rounded-full"></span>
                  Conta Bancária de Saída
                </label>
                <div className="relative">
                  <select 
                    required
                    className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-4 font-bold text-slate-900 outline-none focus:border-emerald-500 focus:bg-white appearance-none transition-all shadow-sm"
                    value={formData.bankAccountId || ''}
                    onChange={e => setFormData({ ...formData, bankAccountId: e.target.value })}
                  >
                    {bankAccounts.map((b: BankAccount) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                  <div className="absolute right-5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                  </div>
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1 flex items-center gap-2">
                  <span className="w-1 h-1 bg-emerald-500 rounded-full"></span>
                  Classificação (Plano de Contas)
                </label>
                <div className="relative">
                  <select 
                    required
                    className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-4 font-bold text-slate-900 outline-none focus:border-emerald-500 focus:bg-white appearance-none transition-all shadow-sm"
                    value={formData.chartOfAccountId || ''}
                    onChange={e => setFormData({ ...formData, chartOfAccountId: e.target.value })}
                  >
                    {chartOfAccounts.filter((c: ChartOfAccount) => c.type === 'Despesa').map((c: ChartOfAccount) => (
                      <option key={c.id} value={c.id}>{c.category} ({c.group})</option>
                    ))}
                  </select>
                  <div className="absolute right-5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setQuickChartData({ group: '', category: '' });
                    setShowQuickChart('despesa');
                  }}
                  className="text-xs text-emerald-600 hover:text-emerald-800 flex items-center gap-1 mt-1 ml-1"
                >
                  <span>+</span> Nova categoria de despesa
                </button>

                {showQuickChart === 'despesa' && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 mt-2 space-y-2">
                    <p className="text-xs font-bold text-emerald-700">Nova Categoria de Despesa</p>
                    <select
                      value={quickChartData.group}
                      onChange={e => setQuickChartData({...quickChartData, group: e.target.value})}
                      className="w-full bg-white border border-emerald-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-emerald-500"
                    >
                      <option value="">Selecione o grupo...</option>
                      <option value="DEDUÇÕES DE VENDAS">DEDUÇÕES DE VENDAS</option>
                      <option value="CUSTOS DOS PRODUTOS VENDIDOS (CPV)">CUSTOS DOS PRODUTOS VENDIDOS (CPV)</option>
                      <option value="DESPESAS OPERACIONAIS - COMERCIAIS">DESPESAS OPERACIONAIS - COMERCIAIS</option>
                      <option value="DESPESAS OPERACIONAIS - ADMINISTRATIVAS">DESPESAS OPERACIONAIS - ADMINISTRATIVAS</option>
                      <option value="DESPESAS NÃO OPERACIONAIS">DESPESAS NÃO OPERACIONAIS</option>
                      <option value="OUTRAS DESPESAS">OUTRAS DESPESAS</option>
                      <option value="TRANSFERÊNCIAS ENTRE CONTAS">TRANSFERÊNCIAS ENTRE CONTAS</option>
                    </select>
                    <input
                      type="text"
                      placeholder="Nome da categoria..."
                      value={quickChartData.category}
                      onChange={e => setQuickChartData({...quickChartData, category: e.target.value})}
                      className="w-full bg-white border border-emerald-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-emerald-500"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          if (!quickChartData.group || !quickChartData.category.trim()) {
                            alert('Preencha o grupo e o nome da categoria.');
                            return;
                          }
                          const newChart: ChartOfAccount = {
                            id: Date.now().toString(),
                            type: 'Despesa',
                            group: quickChartData.group,
                            category: quickChartData.category.trim()
                          };
                          await DataService.syncItem(STORAGE_KEYS.CHART_OF_ACCOUNTS, newChart);
                          setChartOfAccounts(prev => [...prev, newChart]);
                          setFormData({...formData, chartOfAccountId: newChart.id});
                          setShowQuickChart(null);
                          setQuickChartData({ group: '', category: '' });
                        }}
                        className="flex-1 bg-emerald-600 text-white rounded-lg py-1.5 text-xs font-bold hover:bg-emerald-700"
                      >
                        Salvar categoria
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowQuickChart(null)}
                        className="px-3 bg-white border border-emerald-200 text-emerald-600 rounded-lg py-1.5 text-xs hover:bg-emerald-50"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1 flex items-center gap-2">
                  <span className="w-1 h-1 bg-emerald-500 rounded-full"></span>
                  Data de Vencimento
                </label>
                <input 
                  type="date" 
                  required
                  className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-4 font-bold text-slate-900 outline-none focus:border-emerald-500 focus:bg-white transition-all shadow-sm"
                  value={formData.dueDate || ''}
                  onChange={e => setFormData({ ...formData, dueDate: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1 flex items-center gap-2">
                  <span className="w-1 h-1 bg-emerald-500 rounded-full"></span>
                  Valor Total do Lançamento
                </label>
                <div className="relative">
                  <span className="absolute left-5 top-1/2 -translate-y-1/2 font-black text-slate-400 text-sm">R$</span>
                  <input 
                    type="number" 
                    step="0.01"
                    required
                    className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl pl-12 pr-5 py-4 font-black text-lg text-slate-900 outline-none focus:border-emerald-500 focus:bg-white transition-all shadow-sm"
                    value={formData.amount || ''}
                    onChange={e => setFormData({ ...formData, amount: parseFloat(e.target.value) })}
                    placeholder="0,00"
                  />
                </div>
              </div>
              {!formData.id && (
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1 flex items-center gap-2">
                    <span className="w-1 h-1 bg-emerald-500 rounded-full"></span>
                    Número de Parcelas
                  </label>
                  <input 
                    type="number" 
                    min="1"
                    max="48"
                    className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-4 font-bold text-slate-900 outline-none focus:border-emerald-500 focus:bg-white transition-all shadow-sm"
                    value={installments}
                    onChange={e => setInstallments(parseInt(e.target.value))}
                  />
                </div>
              )}
              <div className="space-y-2 md:col-span-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1 flex items-center gap-2">
                  <span className="w-1 h-1 bg-emerald-500 rounded-full"></span>
                  Observações Internas
                </label>
                <textarea 
                  rows={3}
                  className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-5 py-4 font-medium text-sm text-slate-700 outline-none focus:border-emerald-500 focus:bg-white transition-all shadow-sm resize-none"
                  value={formData.notes || ''}
                  onChange={e => setFormData({ ...formData, notes: e.target.value })}
                  placeholder="Informações adicionais sobre este pagamento..."
                />
              </div>
            </div>
            
            <div className="pt-4 pb-2">
              <button 
                type="submit"
                className="w-full bg-emerald-600 text-white px-8 py-5 rounded-2xl font-black text-sm uppercase tracking-[0.2em] shadow-xl hover:bg-emerald-500 border-b-4 border-emerald-800 active:scale-[0.98] transition-all flex items-center justify-center gap-3"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>
                Confirmar Lançamento Financeiro
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default FinanceiroManager;
