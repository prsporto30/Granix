
import React, { useState, useEffect } from 'react';
import { 
  BankAccount, 
  PayableAccount, 
  ReceivableAccount, 
  ChartOfAccount,
  User 
} from '../types';
import { DataService, STORAGE_KEYS } from '../services/dataService';
import { formatCurrency } from '../utils/currency';
import { checkDateBlocked } from './DiarioCaixa';

interface OFXTransaction {
  fitid: string;        // ID único da transação no OFX
  date: string;         // formato YYYY-MM-DD
  amount: number;       // positivo = entrada, negativo = saída
  description: string;  // memo/histórico do banco
  type: 'CREDIT' | 'DEBIT';
  reconciled?: boolean;
  reconciliationType?: 'novo_lancamento' | 'match' | 'transferencia' | 'ignorar';
  otherAccountId?: string;
}

interface ImportedStatement {
  id: string;           // Date.now().toString()
  bankAccountId: string;
  bankAccountName: string;
  startDate: string;    // primeira data do extrato
  endDate: string;      // última data do extrato
  importedAt: string;   // new Date().toISOString()
  transactions: OFXTransaction[];
  totalCredits: number;
  totalDebits: number;
  status: 'pendente' | 'em_conciliacao' | 'concluida';
}

interface ConciliacaoBancariaProps {
  bankAccounts: BankAccount[];
  payables: PayableAccount[];
  receivables: ReceivableAccount[];
  chartOfAccounts: ChartOfAccount[];
  sellers: User[];
  onUpdatePayable: (item: PayableAccount) => void;
  onUpdateReceivable: (item: ReceivableAccount) => void;
}

const parseOFX = (content: string): OFXTransaction[] => {
  const transactions: OFXTransaction[] = [];
  
  // Suporte ao formato SGML (padrão brasileiro: Nubank, C6)
  // Extrair bloco STMTTRN
  const stmtRegex = /<STMTTRN>([\s\S]*?)<\/STMTTRN>/g;
  let match;
  
  const decodeISO = (str: string): string => {
    try {
      return decodeURIComponent(escape(str));
    } catch {
      return str;
    }
  };
  
  while ((match = stmtRegex.exec(content)) !== null) {
    const block = match[1];
    
    const getValue = (tag: string): string => {
      const tagRegex = new RegExp(
        `<${tag}>([^<\\n\\r]+)`, 'i'
      );
      const m = tagRegex.exec(block);
      return m ? m[1].trim() : '';
    };
    
    const fitid = getValue('FITID');
    const dtposted = getValue('DTPOSTED');
    const trnamt = getValue('TRNAMT');
    const memo = decodeISO(getValue('MEMO') || getValue('NAME') || '');
    // const trntype = getValue('TRNTYPE'); // Not explicitly needed but extracted if required
    
    if (!fitid || !dtposted || !trnamt) continue;
    
    // Converter data OFX (YYYYMMDD ou YYYYMMDDHHMMSS) para 
    // YYYY-MM-DD
    const rawDate = dtposted.substring(0, 8);
    const formattedDate = `${rawDate.substring(0,4)}-${rawDate.substring(4,6)}-${rawDate.substring(6,8)}`;
    
    // Converter valor (substituir vírgula por ponto se houver)
    const amount = parseFloat(
      trnamt.replace(',', '.')
    );
    
    if (isNaN(amount)) continue;
    
    transactions.push({
      fitid,
      date: formattedDate,
      amount,
      description: memo,
      type: amount >= 0 ? 'CREDIT' : 'DEBIT'
    });
  }
  
  return transactions;
};

const ConciliacaoBancaria: React.FC<ConciliacaoBancariaProps> = ({ 
  bankAccounts,
  payables,
  receivables,
  chartOfAccounts,
  sellers,
  onUpdatePayable,
  onUpdateReceivable
}) => {
  const [statements, setStatements] = useState<ImportedStatement[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [activeStatement, setActiveStatement] = useState<ImportedStatement | null>(null);
  const [reconcileFilter, setReconcileFilter] = useState<'all' | 'pending' | 'done'>('all');
  const [actionModal, setActionModal] = useState<{
    transaction: OFXTransaction;
    type: 'novo_lancamento' | 'match' | 'transferencia';
  } | null>(null);

  // States for Novo Lançamento Form
  const [novoLancamentoForm, setNovoLancamentoForm] = useState({
    description: '',
    chartOfAccountId: '',
    notes: '',
    sellerId: '',
    commissionRate: 0,
    applyCommission: false
  });

  // State for Match Search
  const [matchSearch, setMatchSearch] = useState('');

  // State for Match Commission
  const [matchCommission, setMatchCommission] = useState({
    sellerId: '',
    commissionRate: 0,
    applyCommission: false
  });
  
  // States to extend Planos de Contas
  const [localChartOfAccounts, setLocalChartOfAccounts] = useState<ChartOfAccount[]>(chartOfAccounts);
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [newCategoryGroup, setNewCategoryGroup] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');

  // States for Transfer
  const [transferForm, setTransferForm] = useState({
    otherBankAccountId: '',
    description: ''
  });

  const gerarLancamentoComissao = async (
    valor: number,
    sellerId: string,
    commissionRate: number,
    referenciaDesc: string,
    bankAccountId: string
  ) => {
    if (!sellerId || commissionRate <= 0) return;

    const seller = sellers.find(s => s.id === sellerId);
    if (!seller) return;

    const hoje = new Date();
    const venc = new Date(hoje.getFullYear(), hoje.getMonth(), 25);
    if (hoje.getDate() > 25) {
      venc.setMonth(venc.getMonth() + 1);
    }
    const dueDate = venc.toISOString().substring(0, 10);

    const chartComissao = chartOfAccounts.find(c => c.category === 'Comissões de Vendedores');

    const valorComissao = valor * (commissionRate / 100);

    const newPayable: PayableAccount = {
      id: 'comissao-' + Date.now().toString(),
      description: `Comissão ${seller.name} — ` + referenciaDesc,
      provider: seller.name,
      bankAccountId: bankAccountId,
      chartOfAccountId: chartComissao?.id || '',
      dueDate: dueDate,
      amount: valorComissao,
      status: 'Pendente',
      notes: `Comissão de ${commissionRate}% sobre R$ ${valor.toFixed(2)}`,
      createdAt: new Date().toISOString()
    };

    await DataService.syncItem(STORAGE_KEYS.PAYABLES, newPayable);
    onUpdatePayable(newPayable);
  };


  // State for Cutoff Date Input
  const [cutoffDateInput, setCutoffDateInput] = useState<string>('');

  useEffect(() => {
    loadStatements();
  }, []);

  useEffect(() => {
    setLocalChartOfAccounts(chartOfAccounts);
  }, [chartOfAccounts]);

  useEffect(() => {
    const account = bankAccounts.find(b => b.id === selectedAccountId);
    if (account && account.initialBalanceDate) {
      setCutoffDateInput(account.initialBalanceDate);
    } else {
      setCutoffDateInput('');
    }
  }, [selectedAccountId, bankAccounts]);

  useEffect(() => {
    if (importError || importSuccess) {
      const timer = setTimeout(() => {
        setImportError(null);
        setImportSuccess(null);
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [importError, importSuccess]);

  const loadStatements = async () => {
    setIsLoading(true);
    try {
      const data = await DataService.getCollection<ImportedStatement>('bank_statements');
      setStatements(data.sort((a, b) => b.importedAt.localeCompare(a.importedAt)));
    } catch (error) {
      console.error('Erro ao carregar extratos:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleImportOFX = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!selectedAccountId) {
      setImportError('Selecione uma conta bancária antes de importar.');
      event.target.value = '';
      return;
    }

    setIsLoading(true);
    const reader = new FileReader();
    
    reader.onload = async (e) => {
      try {
        const content = e.target?.result as string;
        const allTransactions = parseOFX(content);

        if (allTransactions.length === 0) {
          setImportError('Nenhuma transação encontrada. Verifique se o arquivo é um OFX válido.');
          setIsLoading(false);
          return;
        }

        // PROTEÇÃO CONTRA DUPLICATAS
        const accountStatements = statements.filter(s => s.bankAccountId === selectedAccountId);
        const existingFitids = new Set<string>();
        accountStatements.forEach(s => {
          s.transactions.forEach(t => existingFitids.add(t.fitid));
        });

        const newTransactions = allTransactions.filter(t => !existingFitids.has(t.fitid));
        const duplicatesCount = allTransactions.length - newTransactions.length;

        if (newTransactions.length === 0) {
          setImportError('Todas as transações deste extrato já foram importadas anteriormente.');
          setIsLoading(false);
          return;
        }

        // FILTRO POR DATA DE CORTE
        if (cutoffDateInput && !/^\d{4}-\d{2}-\d{2}$/.test(cutoffDateInput)) {
          alert('Data de corte inválida. Verifique a data selecionada.');
          setIsLoading(false);
          event.target.value = '';
          return;
        }

        let cutoffDate = cutoffDateInput.trim();

        // Separar transações anteriores ao corte
        const beforeCutoff = newTransactions.filter(
          t => cutoffDate && t.date < cutoffDate
        );
        const afterCutoff = cutoffDate
          ? newTransactions.filter(t => t.date >= cutoffDate)
          : newTransactions;

        // Se não sobrou nenhuma após o filtro
        if (afterCutoff.length === 0) {
          setImportError(
            `Nenhuma transação encontrada após a data solicitada (${cutoffDate}). ` +
            `Todas as transações do extrato são anteriores a esta data.`
          );
          setIsLoading(false);
          event.target.value = '';
          return;
        }

        // Usar apenas transações após o corte daqui em diante
        const filteredTransactions = afterCutoff;

        // Datas do extrato
        const dates = filteredTransactions.map(t => t.date).sort();
        const startDate = dates[0];
        const endDate = dates[dates.length - 1];

        // Totais
        const totalCredits = filteredTransactions
          .filter(t => t.amount > 0)
          .reduce((sum, t) => sum + t.amount, 0);
        
        const totalDebits = Math.abs(
          filteredTransactions
            .filter(t => t.amount < 0)
            .reduce((sum, t) => sum + t.amount, 0)
        );

        const newStatement: ImportedStatement = {
          id: Date.now().toString(),
          bankAccountId: selectedAccountId,
          bankAccountName: bankAccounts.find(b => b.id === selectedAccountId)?.name || '',
          startDate,
          endDate,
          importedAt: new Date().toISOString(),
          transactions: filteredTransactions,
          totalCredits,
          totalDebits,
          status: 'pendente'
        };

        await DataService.syncItem('bank_statements', newStatement);
        setStatements(prev => [newStatement, ...prev]);
        
        // Mensagem de sucesso
        const ignoredMsg = beforeCutoff.length > 0 ? ` ${beforeCutoff.length} ignoradas por serem anteriores à data de corte.` : '';
        if (duplicatesCount > 0) {
          setImportSuccess(`Extrato importado! ${filteredTransactions.length} transações adicionadas. ${duplicatesCount} ignoradas por duplicidade.${ignoredMsg}`);
        } else {
          setImportSuccess(`Extrato importado com sucesso! ${filteredTransactions.length} transações.${ignoredMsg}`);
        }
      } catch (error) {
        console.error('Erro na importação:', error);
        setImportError('Ocorreu um erro ao processar o arquivo OFX.');
      } finally {
        setIsLoading(false);
        event.target.value = '';
      }
    };

    reader.onerror = () => {
      setImportError('Erro ao ler o arquivo.');
      setIsLoading(false);
    };

    // Suporte a latin1 para caracteres brasileiros
    reader.readAsText(file, 'ISO-8859-1');
  };

  const handleDeleteStatement = async (id: string) => {
    if (!window.confirm('Tem certeza que deseja excluir este extrato? Esta ação não pode ser desfeita.')) {
      return;
    }

    try {
      await DataService.deleteItem('bank_statements', id);
      setStatements(prev => prev.filter(s => s.id !== id));
    } catch (error) {
      console.error('Erro ao excluir extrato:', error);
      alert('Erro ao excluir extrato.');
    }
  };

  const handleOpenConciliation = async (statement: ImportedStatement) => {
    setActiveStatement(statement);
    
    if (statement.status === 'pendente') {
      const updatedStatement: ImportedStatement = { ...statement, status: 'em_conciliacao' };
      try {
        await DataService.syncItem('bank_statements', updatedStatement);
        setStatements(prev => prev.map(s => s.id === statement.id ? updatedStatement : s));
      } catch (error) {
        console.error('Erro ao atualizar status do extrato:', error);
      }
    }
  };

  const handleFinishConciliation = async () => {
    if (!activeStatement) return;
    
    const updatedStatement: ImportedStatement = { ...activeStatement, status: 'concluida' };
    try {
      await DataService.syncItem('bank_statements', updatedStatement);
      setStatements(prev => prev.map(s => s.id === activeStatement.id ? updatedStatement : s));
      setActiveStatement(null);
    } catch (error) {
      console.error('Erro ao finalizar conciliação:', error);
      alert('Erro ao finalizar conciliação.');
    }
  };

  const marcarConciliada = async (
    fitid: string, 
    type: 'novo_lancamento' | 'match' | 'transferencia' | 'ignorar',
    extraData?: { otherAccountId?: string }
  ) => {
    if (!activeStatement) return;
    
    const updatedTransactions = activeStatement.transactions
      .map(t => t.fitid === fitid 
        ? { 
            ...t, 
            reconciled: true, 
            reconciliationType: type,
            ...(extraData || {})
          } 
        : t
      );
    
    const updatedStatement = {
      ...activeStatement,
      transactions: updatedTransactions
    };
    
    try {
      await DataService.syncItem('bank_statements', updatedStatement);
      setActiveStatement(updatedStatement);
      setStatements(prev => prev.map(s => 
        s.id === updatedStatement.id ? updatedStatement : s
      ));
      setActionModal(null);
    } catch (error) {
      console.error('Erro ao marcar como conciliada:', error);
      alert('Erro ao salvar conciliação.');
    }
  };

  const ensureTransferChart = async (): Promise<string> => {
    const existing = chartOfAccounts.find(c =>
      c.group === 'TRANSFERÊNCIAS ENTRE CONTAS'
    );
    if (existing) return existing.id;
    
    const newChart: ChartOfAccount = {
      id: 'transfer-' + Date.now().toString(),
      type: 'Receita', // neutro — não afeta DRE
      group: 'TRANSFERÊNCIAS ENTRE CONTAS',
      category: 'Transferência entre Contas'
    };
    await DataService.syncItem(
      STORAGE_KEYS.CHART_OF_ACCOUNTS, newChart
    );
    return newChart.id;
  };

  const desfazerConciliacao = async (
    transaction: OFXTransaction
  ) => {
    if (!activeStatement) return;

    const confirmar = window.confirm(
      `Desfazer a conciliação desta transação?\n\n` +
      `${transaction.description}\n` +
      `${formatCurrency(transaction.amount)}\n\n` +
      `Tipo: ${transaction.reconciliationType}\n\n` +
      `Esta ação reverterá todos os lançamentos associados.`
    );
    if (!confirmar) return;

    // Verificar se a data está bloqueada no diário de caixa
    // Precisamos carregar os closings do Firebase
    const closingsData = await DataService.getCollection<any>('cash_diary_closings');

    if (checkDateBlocked(transaction.date, activeStatement.bankAccountId, closingsData) || 
        checkDateBlocked(transaction.date, 'all', closingsData)) {
      alert(
        `⚠️ Operação bloqueada\n\n` +
        `O dia ${new Date(transaction.date + 'T12:00:00').toLocaleDateString('pt-BR')} já foi fechado no Diário de Caixa.\n\n` +
        `Reabra o diário para desfazer esta conciliação.`
      );
      return;
    }

    setIsLoading(true);
    try {
      const tipo = transaction.reconciliationType;
      const valor = Math.abs(transaction.amount);
      const isCredit = transaction.amount > 0;

      // REVERTER NOVO LANÇAMENTO
      if (tipo === 'novo_lancamento') {
        if (isCredit) {
          const item = receivables.find(r =>
            r.client === 'Conciliação Bancária' &&
            r.dueDate === transaction.date &&
            Math.abs(r.amount - valor) < 0.01 &&
            r.bankAccountId === activeStatement.bankAccountId
          );
          if (item) {
            await DataService.deleteItem(STORAGE_KEYS.RECEIVABLES, item.id);
            onUpdateReceivable({ ...item, status: 'deleted' as any });
          }
        } else {
          const item = payables.find(p =>
            p.provider === 'Conciliação Bancária' &&
            p.dueDate === transaction.date &&
            Math.abs(p.amount - valor) < 0.01 &&
            p.bankAccountId === activeStatement.bankAccountId
          );
          if (item) {
            await DataService.deleteItem(STORAGE_KEYS.PAYABLES, item.id);
            onUpdatePayable({ ...item, status: 'deleted' as any });
          }
        }
      }

      // REVERTER MATCH
      if (tipo === 'match') {
        if (isCredit) {
          const item = receivables.find(r =>
            r.receivedDate === transaction.date &&
            Math.abs(r.amount - valor) < 0.01 &&
            r.bankAccountId === activeStatement.bankAccountId &&
            r.status === 'Recebido'
          );
          if (item) {
            const revertido = {
              ...item,
              status: 'Pendente' as const,
              receivedDate: undefined
            };
            await DataService.syncItem(STORAGE_KEYS.RECEIVABLES, revertido);
            onUpdateReceivable(revertido);
          }
        } else {
          const item = payables.find(p =>
            p.paymentDate === transaction.date &&
            Math.abs(p.amount - valor) < 0.01 &&
            p.bankAccountId === activeStatement.bankAccountId &&
            p.status === 'Pago'
          );
          if (item) {
            const revertido = {
              ...item,
              status: 'Pendente' as const,
              paymentDate: undefined
            };
            await DataService.syncItem(STORAGE_KEYS.PAYABLES, revertido);
            onUpdatePayable(revertido);
          }
        }
      }

      // REVERTER TRANSFERÊNCIA
      if (tipo === 'transferencia') {
        const contaAtual = bankAccounts.find(
          b => b.id === activeStatement.bankAccountId
        );
        const contaOposta = transaction.otherAccountId
          ? bankAccounts.find(b => b.id === transaction.otherAccountId)
          : null;

        if (contaAtual) {
          const novoSaldo = isCredit
            ? contaAtual.currentBalance - valor
            : contaAtual.currentBalance + valor;
          await DataService.syncItem(STORAGE_KEYS.BANK_ACCOUNTS, {
            ...contaAtual,
            currentBalance: novoSaldo
          });
        }

        if (contaOposta) {
          const novoSaldoOposto = isCredit
            ? contaOposta.currentBalance + valor
            : contaOposta.currentBalance - valor;
          await DataService.syncItem(STORAGE_KEYS.BANK_ACCOUNTS, {
            ...contaOposta,
            currentBalance: novoSaldoOposto
          });
        }

        // Deletar receivable ou payable da transferência
        if (isCredit) {
          const item = receivables.find(r =>
            r.client === 'Transferência entre Contas' &&
            r.dueDate === transaction.date &&
            Math.abs(r.amount - valor) < 0.01 &&
            r.bankAccountId === activeStatement.bankAccountId
          );
          if (item) {
            await DataService.deleteItem(STORAGE_KEYS.RECEIVABLES, item.id);
            onUpdateReceivable({ ...item, status: 'deleted' as any });
          }
        } else {
          const item = payables.find(p =>
            p.provider === 'Transferência entre Contas' &&
            p.dueDate === transaction.date &&
            Math.abs(p.amount - valor) < 0.01 &&
            p.bankAccountId === activeStatement.bankAccountId
          );
          if (item) {
            await DataService.deleteItem(STORAGE_KEYS.PAYABLES, item.id);
            onUpdatePayable({ ...item, status: 'deleted' as any });
          }
        }
      }

      // DESMARCAR CONCILIAÇÃO NA TRANSAÇÃO
      const updatedTransactions = activeStatement.transactions.map(t =>
        t.fitid === transaction.fitid
          ? {
              ...t,
              reconciled: false,
              reconciliationType: undefined,
              otherAccountId: undefined
            }
          : t
      );

      const updatedStatement = {
        ...activeStatement,
        transactions: updatedTransactions,
        status: 'em_conciliacao' as const
      };

      await DataService.syncItem('bank_statements', updatedStatement);
      setActiveStatement(updatedStatement);
      setStatements(prev => prev.map(s =>
        s.id === updatedStatement.id ? updatedStatement : s
      ));

    } catch (error) {
      console.error('Erro ao desfazer:', error);
      alert('Erro ao desfazer conciliação.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmNovoLancamento = async () => {
    if (!actionModal || !activeStatement) return;
    if (!novoLancamentoForm.chartOfAccountId) {
      alert('Por favor, selecione um plano de contas.');
      return;
    }

    const { transaction } = actionModal;
    const isCredit = transaction.amount > 0;

    if (isCredit) {
      const newItem: ReceivableAccount = {
        id: Date.now().toString(),
        description: novoLancamentoForm.description,
        client: 'Conciliação Bancária',
        bankAccountId: activeStatement.bankAccountId,
        chartOfAccountId: novoLancamentoForm.chartOfAccountId,
        dueDate: transaction.date,
        receivedDate: transaction.date,
        amount: Math.abs(transaction.amount),
        status: 'Recebido',
        notes: novoLancamentoForm.notes,
        createdAt: new Date().toISOString()
      };
      await DataService.syncItem(STORAGE_KEYS.RECEIVABLES, newItem);
      onUpdateReceivable(newItem);
    } else {
      const newItem: PayableAccount = {
        id: Date.now().toString(),
        description: novoLancamentoForm.description,
        provider: 'Conciliação Bancária',
        bankAccountId: activeStatement.bankAccountId,
        chartOfAccountId: novoLancamentoForm.chartOfAccountId,
        dueDate: transaction.date,
        paymentDate: transaction.date,
        amount: Math.abs(transaction.amount),
        status: 'Pago',
        notes: novoLancamentoForm.notes,
        createdAt: new Date().toISOString()
      };
      await DataService.syncItem(STORAGE_KEYS.PAYABLES, newItem);
      onUpdatePayable(newItem);
    }

    await marcarConciliada(transaction.fitid, 'novo_lancamento');

    if (novoLancamentoForm.applyCommission &&
        novoLancamentoForm.sellerId &&
        transaction.amount > 0) {
      await gerarLancamentoComissao(
        Math.abs(transaction.amount),
        novoLancamentoForm.sellerId,
        novoLancamentoForm.commissionRate,
        novoLancamentoForm.description,
        activeStatement.bankAccountId
      );
    }
    setNovoLancamentoForm({
      description: '',
      chartOfAccountId: '',
      notes: '',
      sellerId: '',
      commissionRate: 0,
      applyCommission: false
    });
  };

  const handleConfirmMatch = async (existingItem: PayableAccount | ReceivableAccount) => {
    if (!actionModal || !activeStatement) return;
    const { transaction } = actionModal;

    if (transaction.amount > 0) {
      const updatedItem: ReceivableAccount = {
        ...(existingItem as ReceivableAccount),
        status: 'Recebido',
        receivedDate: transaction.date,
        bankAccountId: activeStatement.bankAccountId // Garante que a conta bate com a do extrato
      };
      await DataService.syncItem(STORAGE_KEYS.RECEIVABLES, updatedItem);
      onUpdateReceivable(updatedItem);
    } else {
      const updatedItem: PayableAccount = {
        ...(existingItem as PayableAccount),
        status: 'Pago',
        paymentDate: transaction.date,
        bankAccountId: activeStatement.bankAccountId // Garante que a conta bate com a do extrato
      };
      await DataService.syncItem(STORAGE_KEYS.PAYABLES, updatedItem);
      onUpdatePayable(updatedItem);
    }

    await marcarConciliada(transaction.fitid, 'match');

    if (matchCommission.applyCommission &&
        matchCommission.sellerId &&
        transaction.amount > 0) {
      await gerarLancamentoComissao(
        Math.abs(transaction.amount),
        matchCommission.sellerId,
        matchCommission.commissionRate,
        existingItem.description,
        activeStatement.bankAccountId
      );
    }
    setMatchCommission({
      sellerId: '',
      commissionRate: 0,
      applyCommission: false
    });
  };

  const renderActionModal = () => {
    if (!actionModal || !activeStatement) return null;

    const { transaction, type } = actionModal;
    const isCredit = transaction.amount > 0;

    return (
      <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-[32px] w-full max-w-lg shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
          <div className="p-6 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-black uppercase tracking-widest text-slate-900 italic">
              {type === 'novo_lancamento' ? (isCredit ? 'Novo Recebimento' : 'Novo Pagamento') :
               type === 'match' ? 'Vincular a lançamento existente' :
               'Registrar como Transferência'}
            </h3>
            <button
              onClick={() => setActionModal(null)}
              className="p-2 hover:bg-slate-100 rounded-xl transition-all"
            >
              <svg className="w-5 h-5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div className="p-6 max-h-[80vh] overflow-y-auto">
            {type === 'novo_lancamento' && (
              <div className="space-y-4">
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 flex justify-between items-center mb-6">
                  <div>
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic leading-none">Valor da Transação</p>
                    <p className={`text-xl font-black tracking-tighter mt-1 ${isCredit ? 'text-emerald-600' : 'text-red-600'}`}>
                      {formatCurrency(Math.abs(transaction.amount))}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic leading-none">Data</p>
                    <p className="text-sm font-black text-slate-900 mt-1">
                      {new Date(transaction.date + 'T12:00:00').toLocaleDateString('pt-BR')}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">Descrição</label>
                  <input
                    type="text"
                    value={novoLancamentoForm.description}
                    onChange={(e) => setNovoLancamentoForm(prev => ({ ...prev, description: e.target.value }))}
                    className="w-full h-11 bg-slate-50 border border-slate-200 rounded-xl px-4 text-sm font-bold focus:ring-2 focus:ring-slate-900 outline-none transition-all"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">Plano de Contas</label>
                  {!isCreatingCategory ? (
                    <select
                      value={novoLancamentoForm.chartOfAccountId}
                      onChange={(e) => {
                        if (e.target.value === 'NEW_CATEGORY') {
                          setIsCreatingCategory(true);
                          setNovoLancamentoForm(prev => ({ ...prev, chartOfAccountId: '' }));
                        } else {
                          setNovoLancamentoForm(prev => ({ ...prev, chartOfAccountId: e.target.value }));
                        }
                      }}
                      className="w-full h-11 bg-slate-50 border border-slate-200 rounded-xl px-4 text-sm font-bold focus:ring-2 focus:ring-slate-900 outline-none transition-all"
                    >
                      <option value="">Selecione a categoria...</option>
                      <option value="NEW_CATEGORY" className="font-bold text-blue-600">+ Criar Nova Categoria</option>
                      {[...new Set(localChartOfAccounts.filter(c => c.type === (isCredit ? 'Receita' : 'Despesa')).map(c => c.group))].map(group => (
                        <optgroup key={group} label={group}>
                          {localChartOfAccounts
                            .filter(c => c.group === group && c.type === (isCredit ? 'Receita' : 'Despesa'))
                            .map(c => (
                              <option key={c.id} value={c.id}>{c.category}</option>
                            ))
                          }
                        </optgroup>
                      ))}
                    </select>
                  ) : (
                    <div className="space-y-2 bg-slate-100 p-4 rounded-xl border border-slate-200">
                      <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest italic mb-2">Criar Nova Categoria</p>
                      <select
                        value={newCategoryGroup}
                        onChange={(e) => setNewCategoryGroup(e.target.value)}
                        className="w-full h-10 bg-white border border-slate-200 rounded-lg px-3 text-sm font-medium focus:ring-2 focus:ring-slate-900 outline-none transition-all"
                      >
                        <option value="">Selecione o grupo...</option>
                        {isCredit ? (
                          <>
                            <option value="RECEITA BRUTA">RECEITA BRUTA</option>
                            <option value="RECEITAS NÃO OPERACIONAIS">RECEITAS NÃO OPERACIONAIS</option>
                            <option value="OUTRAS RECEITAS">OUTRAS RECEITAS</option>
                          </>
                        ) : (
                          <>
                            <option value="DEDUÇÕES DE VENDAS">DEDUÇÕES DE VENDAS</option>
                            <option value="CUSTOS DOS PRODUTOS VENDIDOS (CPV)">CUSTOS DOS PRODUTOS VENDIDOS (CPV)</option>
                            <option value="DESPESAS OPERACIONAIS - COMERCIAIS">DESPESAS OPERACIONAIS - COMERCIAIS</option>
                            <option value="DESPESAS OPERACIONAIS - ADMINISTRATIVAS">DESPESAS OPERACIONAIS - ADMINISTRATIVAS</option>
                            <option value="DESPESAS NÃO OPERACIONAIS">DESPESAS NÃO OPERACIONAIS</option>
                            <option value="OUTRAS DESPESAS">OUTRAS DESPESAS</option>
                          </>
                        )}
                      </select>
                      <input
                        type="text"
                        placeholder="Nome da Categoria (ex: Material de Escritório)"
                        value={newCategoryName}
                        onChange={(e) => setNewCategoryName(e.target.value)}
                        className="w-full h-10 bg-white border border-slate-200 rounded-lg px-3 text-sm font-medium focus:ring-2 focus:ring-slate-900 outline-none transition-all"
                      />
                      <div className="flex gap-2 pt-1">
                        <button
                          onClick={async () => {
                            if (!newCategoryName.trim()) return;
                            const newChart: ChartOfAccount = {
                              id: Date.now().toString(),
                              type: isCredit ? 'Receita' : 'Despesa',
                              group: newCategoryGroup.trim() || 'Outros',
                              category: newCategoryName.trim()
                            };
                            try {
                              await DataService.syncItem(STORAGE_KEYS.CHART_OF_ACCOUNTS, newChart);
                              setLocalChartOfAccounts(prev => [...prev, newChart]);
                              setNovoLancamentoForm(prev => ({ ...prev, chartOfAccountId: newChart.id }));
                              setIsCreatingCategory(false);
                              setNewCategoryGroup('');
                              setNewCategoryName('');
                            } catch (error) {
                              console.error(error);
                              alert('Erro ao criar categoria.');
                            }
                          }}
                          className="flex-1 h-9 bg-slate-900 text-white rounded-lg text-[10px] font-black uppercase tracking-widest active:scale-95 transition-all hover:bg-slate-800"
                        >
                          Salvar Categoria
                        </button>
                        <button
                          onClick={() => {
                            setIsCreatingCategory(false);
                            setNewCategoryGroup('');
                            setNewCategoryName('');
                          }}
                          className="flex-1 h-9 bg-slate-200 text-slate-700 rounded-lg text-[10px] font-black uppercase tracking-widest active:scale-95 transition-all hover:bg-slate-300"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">Observações (Opcional)</label>
                  <textarea
                    value={novoLancamentoForm.notes}
                    onChange={(e) => setNovoLancamentoForm(prev => ({ ...prev, notes: e.target.value }))}
                    rows={2}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm font-medium focus:ring-2 focus:ring-slate-900 outline-none transition-all resize-none"
                  />
                </div>

                {actionModal?.transaction.amount > 0 && (
                  <div className="border-t border-slate-100 pt-3 mt-2 space-y-3">
                    <div className="flex items-center gap-2">
                      <input type="checkbox"
                        id="applyCommission"
                        checked={novoLancamentoForm.applyCommission}
                        onChange={e => setNovoLancamentoForm(f => ({...f, applyCommission: e.target.checked}))}
                        className="rounded"
                      />
                      <label htmlFor="applyCommission" className="text-xs font-bold text-slate-600 cursor-pointer">
                        Lançar comissão de vendedor
                      </label>
                    </div>

                    {novoLancamentoForm.applyCommission && (
                      <div className="bg-slate-50 rounded-xl p-3 space-y-2">
                        <div>
                          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Vendedor</label>
                          <select
                            value={novoLancamentoForm.sellerId}
                            onChange={e => {
                              const s = sellers.find(s => s.id === e.target.value);
                              setNovoLancamentoForm(f => ({
                                ...f,
                                sellerId: e.target.value,
                                commissionRate: s?.commissionRate || 5
                              }));
                            }}
                            className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-emerald-500 mt-1"
                          >
                            <option value="">Selecione o vendedor...</option>
                            {sellers.map(s => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Comissão (%)</label>
                          <div className="flex items-center gap-2 mt-1">
                            <input type="number" min="0" max="100" step="0.5"
                              value={novoLancamentoForm.commissionRate}
                              onChange={e => setNovoLancamentoForm(f => ({
                                ...f,
                                commissionRate: parseFloat(e.target.value) || 0
                              }))}
                              className="w-24 bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-emerald-500"
                            />
                            <span className="text-xs text-slate-500">
                              = R$ {(Math.abs(actionModal?.transaction.amount || 0) * novoLancamentoForm.commissionRate / 100).toLocaleString('pt-BR', {minimumFractionDigits: 2})}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="pt-4">
                  <button
                    onClick={handleConfirmNovoLancamento}
                    className="w-full py-4 bg-slate-900 text-white rounded-2xl text-xs font-black uppercase tracking-widest shadow-lg active:scale-95 transition-all hover:bg-slate-800"
                  >
                    Confirmar Lançamento
                  </button>
                </div>
              </div>
            )}

            {type === 'match' && (
              <div className="space-y-4">
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 flex justify-between items-center mb-4">
                  <div>
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic leading-none">Procurando Match para</p>
                    <p className="text-sm font-black text-slate-900 mt-1 truncate max-w-[200px]">{transaction.description}</p>
                  </div>
                  <p className={`text-lg font-black tracking-tighter ${isCredit ? 'text-emerald-600' : 'text-red-600'}`}>
                    {formatCurrency(Math.abs(transaction.amount))}
                  </p>
                </div>

                {isCredit && (
                  <div className="border border-slate-200 rounded-xl p-3 mb-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <input type="checkbox"
                        id="matchCommCheck"
                        checked={matchCommission.applyCommission}
                        onChange={e => setMatchCommission(f => ({...f, applyCommission: e.target.checked}))}
                        className="rounded"
                      />
                      <label htmlFor="matchCommCheck" className="text-xs font-bold text-slate-600 cursor-pointer">
                        Lançar comissão de vendedor
                      </label>
                    </div>
                    {matchCommission.applyCommission && (
                      <div className="flex gap-2 items-end">
                        <div className="flex-1">
                          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Vendedor</label>
                          <select
                            value={matchCommission.sellerId}
                            onChange={e => {
                              const s = sellers.find(s => s.id === e.target.value);
                              setMatchCommission(f => ({
                                ...f,
                                sellerId: e.target.value,
                                commissionRate: s?.commissionRate || 5
                              }));
                            }}
                            className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm mt-1 outline-none focus:border-emerald-500"
                          >
                            <option value="">Selecione...</option>
                            {sellers.map(s => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="w-24">
                          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Comissão (%)</label>
                          <input type="number" min="0" max="100" step="0.5"
                            value={matchCommission.commissionRate}
                            onChange={e => setMatchCommission(f => ({
                              ...f,
                              commissionRate: parseFloat(e.target.value) || 0
                            }))}
                            className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm mt-1 outline-none focus:border-emerald-500"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <input
                  type="text"
                  placeholder="Pesquisar lançamento por descrição..."
                  value={matchSearch}
                  onChange={(e) => setMatchSearch(e.target.value)}
                  className="w-full h-11 bg-white border border-slate-200 rounded-xl px-4 text-sm font-bold focus:ring-2 focus:ring-slate-900 outline-none transition-all"
                />

                <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                  {(isCredit ? (receivables as (PayableAccount | ReceivableAccount)[]) : (payables as (PayableAccount | ReceivableAccount)[]))
                    .filter(item => 
                      item.status === 'Pendente' && 
                      item.description.toLowerCase().includes(matchSearch.toLowerCase())
                    )
                    .map(item => {
                      const diff = Math.abs(item.amount - Math.abs(transaction.amount));
                      const isExact = diff < 0.01;
                      
                      return (
                        <div key={item.id} className="p-4 bg-white border border-slate-100 rounded-2xl shadow-sm hover:border-slate-300 transition-all group flex items-center justify-between gap-4">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-800 truncate mb-1">{item.description}</p>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-black text-slate-900">{formatCurrency(item.amount)}</span>
                              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-tight">Venc: {new Date(item.dueDate + 'T12:00:00').toLocaleDateString('pt-BR')}</span>
                              {isExact ? (
                                <span className="text-[8px] font-black text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded uppercase tracking-widest">✓ Valor exato</span>
                              ) : (
                                <span className="text-[8px] font-black text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded uppercase tracking-widest">Δ {formatCurrency(diff)}</span>
                              )}
                            </div>
                          </div>
                          <button
                            onClick={() => handleConfirmMatch(item)}
                            className="px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg text-[9px] font-black uppercase tracking-widest transition-all active:scale-95 whitespace-nowrap"
                          >
                            Vincular
                          </button>
                        </div>
                      );
                    })}
                  
                  {((isCredit ? receivables : payables).filter(item => item.status === 'Pendente').length === 0) && (
                    <div className="py-10 text-center">
                      <p className="text-xs font-black text-slate-300 uppercase tracking-widest italic">Nenhum lançamento pendente encontrado.</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {type === 'transferencia' && (
              <div className="space-y-4">
                <div className="bg-slate-50 p-6 rounded-2xl border border-slate-100 mb-6">
                  <p className="text-xs font-medium text-slate-500 leading-relaxed text-center">
                    "Transferências entre contas próprias não afetam o DRE. Use esta opção para PIX entre suas contas ou movimentações internas."
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">Origem</label>
                    {isCredit ? (
                      <select 
                        value={transferForm.otherBankAccountId}
                        onChange={(e) => setTransferForm(prev => ({ ...prev, otherBankAccountId: e.target.value }))}
                        className="w-full h-11 bg-slate-50 border border-slate-200 rounded-xl px-4 text-sm font-bold focus:ring-2 focus:ring-slate-900 outline-none transition-all"
                      >
                        <option value="">Selecione origem...</option>
                        {bankAccounts.filter(b => b.id !== activeStatement.bankAccountId).map(b => (
                          <option key={b.id} value={b.id}>{b.name}</option>
                        ))}
                      </select>
                    ) : (
                      <div className="h-11 bg-slate-100 border border-slate-200 rounded-xl px-4 text-sm font-bold flex items-center text-slate-500">
                        {activeStatement.bankAccountName}
                      </div>
                    )}
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">Destino</label>
                    {!isCredit ? (
                      <select 
                        value={transferForm.otherBankAccountId}
                        onChange={(e) => setTransferForm(prev => ({ ...prev, otherBankAccountId: e.target.value }))}
                        className="w-full h-11 bg-slate-50 border border-slate-200 rounded-xl px-4 text-sm font-bold focus:ring-2 focus:ring-slate-900 outline-none transition-all"
                      >
                        <option value="">Selecione destino...</option>
                        {bankAccounts.filter(b => b.id !== activeStatement.bankAccountId).map(b => (
                          <option key={b.id} value={b.id}>{b.name}</option>
                        ))}
                      </select>
                    ) : (
                      <div className="h-11 bg-slate-100 border border-slate-200 rounded-xl px-4 text-sm font-bold flex items-center text-slate-500">
                        {activeStatement.bankAccountName}
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">Descrição</label>
                  <input
                    type="text"
                    value={transferForm.description}
                    onChange={(e) => setTransferForm(prev => ({ ...prev, description: e.target.value }))}
                    className="w-full h-11 bg-slate-50 border border-slate-200 rounded-xl px-4 text-sm font-bold focus:ring-2 focus:ring-slate-900 outline-none transition-all"
                  />
                </div>

                {bankAccounts.length <= 1 && (
                  <p className="text-[10px] font-bold text-amber-600 bg-amber-50 p-3 rounded-lg border border-amber-100">
                    ⚠️ Cadastre outra conta bancária para registrar transferências entre contas.
                  </p>
                )}

                <div className="pt-4">
                  <button
                    onClick={async () => {
                      if (!transferForm.otherBankAccountId) {
                        alert(`Por favor, selecione a conta de ${isCredit ? 'origem' : 'destino'}.`);
                        return;
                      }

                      try {
                        // 1. Marcar transação como conciliada
                        await marcarConciliada(
                          transaction.fitid, 
                          'transferencia',
                          { otherAccountId: transferForm.otherBankAccountId }
                        );

                        const valor = Math.abs(transaction.amount);

                        // 2. Identificar conta atual e conta oposta
                        const contaAtualId = activeStatement.bankAccountId;
                        const contaOpostaId = transferForm.otherBankAccountId;

                        const contaAtual = bankAccounts.find(b => b.id === contaAtualId);
                        const contaOposta = bankAccounts.find(b => b.id === contaOpostaId);

                        if (!contaAtual || !contaOposta) return;

                        // 3. Calcular novos saldos
                        // CREDIT (entrada na conta atual):
                        //   conta atual recebe → saldo sobe
                        //   conta oposta enviou → saldo desce
                        // DEBIT (saída da conta atual):
                        //   conta atual enviou → saldo desce
                        //   conta oposta recebe → saldo sobe

                        const novoSaldoAtual = isCredit
                          ? contaAtual.currentBalance + valor
                          : contaAtual.currentBalance - valor;

                        const novoSaldoOposto = isCredit
                          ? contaOposta.currentBalance - valor
                          : contaOposta.currentBalance + valor;

                        // 4. Atualizar conta atual no Firebase
                        const contaAtualAtualizada = {
                          ...contaAtual,
                          currentBalance: novoSaldoAtual
                        };
                        await DataService.syncItem(STORAGE_KEYS.BANK_ACCOUNTS, contaAtualAtualizada);

                        // 5. Atualizar conta oposta no Firebase
                        const contaOpostaAtualizada = {
                          ...contaOposta,
                          currentBalance: novoSaldoOposto
                        };
                        await DataService.syncItem(STORAGE_KEYS.BANK_ACCOUNTS, contaOpostaAtualizada);

                        // 6. Criar lançamento financeiro (Receivable/Payable) para a transferência
                        const chartId = await ensureTransferChart();
                        const otherAccountName = contaOposta?.name || 'Outra conta';

                        if (isCredit) {
                          // Entrada — criar Receivable já Recebido
                          const newReceivable: ReceivableAccount = {
                            id: 'transf-' + Date.now().toString(),
                            description: `Transferência recebida de ${otherAccountName}`,
                            client: 'Transferência entre Contas',
                            bankAccountId: activeStatement.bankAccountId,
                            chartOfAccountId: chartId,
                            dueDate: transaction.date,
                            receivedDate: transaction.date,
                            amount: valor,
                            status: 'Recebido',
                            notes: transaction.description,
                            createdAt: new Date().toISOString()
                          };
                          await DataService.syncItem(STORAGE_KEYS.RECEIVABLES, newReceivable);
                          onUpdateReceivable(newReceivable);
                        } else {
                          // Saída — criar Payable já Pago
                          const newPayable: PayableAccount = {
                            id: 'transf-' + Date.now().toString(),
                            description: `Transferência enviada para ${otherAccountName}`,
                            provider: 'Transferência entre Contas',
                            bankAccountId: activeStatement.bankAccountId,
                            chartOfAccountId: chartId,
                            dueDate: transaction.date,
                            paymentDate: transaction.date,
                            amount: valor,
                            status: 'Pago',
                            notes: transaction.description,
                            createdAt: new Date().toISOString()
                          };
                          await DataService.syncItem(STORAGE_KEYS.PAYABLES, newPayable);
                          onUpdatePayable(newPayable);
                        }

                        // 7. Atualizar estado local do componente
                        console.log('Saldos atualizados:', contaAtualId, novoSaldoAtual, contaOpostaId, novoSaldoOposto);

                      } catch (error) {
                        console.error('Erro ao registrar transferência:', error);
                        alert('Erro ao registrar transferência.');
                      }
                    }}
                    className="w-full py-4 bg-purple-600 text-white rounded-2xl text-xs font-black uppercase tracking-widest shadow-lg active:scale-95 transition-all hover:bg-purple-700"
                  >
                    Registrar Transferência
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderConciliationScreen = () => {
    if (!activeStatement) return null;

    const filteredTransactions = activeStatement.transactions.filter(t => {
      if (reconcileFilter === 'pending') return !t.reconciled;
      if (reconcileFilter === 'done') return t.reconciled;
      return true;
    });

    const reconciledCount = activeStatement.transactions.filter(t => t.reconciled).length;
    const totalCount = activeStatement.transactions.length;
    const progress = Math.round((reconciledCount / totalCount) * 100);
    const balance = activeStatement.totalCredits - activeStatement.totalDebits;

    return (
      <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-300">
        {/* CABEÇALHO DA CONCILIAÇÃO */}
        <div className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <button
                onClick={() => setActiveStatement(null)}
                className="p-3 bg-slate-50 hover:bg-slate-100 text-slate-500 rounded-2xl transition-all active:scale-95"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                </svg>
              </button>
              <div>
                <h2 className="text-lg font-black text-slate-900 uppercase tracking-tight italic">
                  Conciliação — {activeStatement.bankAccountName}
                </h2>
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">
                  Período: {new Date(activeStatement.startDate + 'T12:00:00').toLocaleDateString('pt-BR')} a {new Date(activeStatement.endDate + 'T12:00:00').toLocaleDateString('pt-BR')}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-[11px] font-black uppercase tracking-tight">
              <div className="flex items-center gap-2 px-3 py-1.5 bg-emerald-50 text-emerald-700 rounded-lg">
                <span className="text-slate-400 italic">Entradas:</span> {formatCurrency(activeStatement.totalCredits)}
              </div>
              <div className="flex items-center gap-2 px-3 py-1.5 bg-red-50 text-red-700 rounded-lg">
                <span className="text-slate-400 italic">Saídas:</span> {formatCurrency(activeStatement.totalDebits)}
              </div>
              <div className={`flex items-center gap-2 px-3 py-1.5 bg-blue-50 text-blue-700 rounded-lg ${balance < 0 ? 'bg-red-50 text-red-700' : ''}`}>
                <span className="text-slate-400 italic">Saldo:</span> {formatCurrency(balance)}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between items-end">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Progresso da Conciliação</span>
              <span className="text-xs font-black text-slate-900">{reconciledCount} de {totalCount} transações ({progress}%)</span>
            </div>
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div 
                className="h-full bg-slate-900 transition-all duration-500" 
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        </div>

        {/* FILTROS E LISTA */}
        <div className="space-y-4">
          <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
            {(['all', 'pending', 'done'] as const).map((filter) => (
              <button
                key={filter}
                onClick={() => setReconcileFilter(filter)}
                className={`flex-none px-6 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                  reconcileFilter === filter
                    ? 'bg-slate-900 text-white shadow-lg shadow-slate-900/20'
                    : 'bg-white text-slate-400 border border-slate-100 hover:bg-slate-50'
                }`}
              >
                {filter === 'all' ? 'Todas' : filter === 'pending' ? 'Pendentes' : 'Conciliadas'}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {filteredTransactions.map((transaction) => (
              <div
                key={transaction.fitid}
                className={`p-5 rounded-[24px] border border-slate-100 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 transition-all ${
                  transaction.type === 'CREDIT' ? 'bg-emerald-50/50 border-l-4 border-l-emerald-400' : 'bg-red-50/50 border-l-4 border-l-red-400'
                } ${transaction.reconciled ? 'opacity-60 grayscale-[0.3]' : ''}`}
              >
                <div className="flex gap-4 items-center">
                  <div className="bg-white p-3 rounded-2xl border border-slate-100 text-center min-w-[70px]">
                    <span className="block text-[8px] font-black text-slate-400 uppercase tracking-widest leading-none">Dia</span>
                    <span className="block text-sm font-black text-slate-900 mt-1">
                      {new Date(transaction.date + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}
                    </span>
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-700 leading-snug">{transaction.description}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className={`text-sm font-black tracking-tight ${transaction.type === 'CREDIT' ? 'text-emerald-700' : 'text-red-700'}`}>
                        {transaction.type === 'CREDIT' ? '+' : '-'} {formatCurrency(Math.abs(transaction.amount))}
                      </span>
                      {transaction.reconciled ? (
                        <span className="text-[9px] font-black text-emerald-600 bg-emerald-100 px-2 py-0.5 rounded-md uppercase tracking-widest">✓ Conciliador</span>
                      ) : (
                        <span className="text-[9px] font-black text-slate-400 bg-slate-100 px-2 py-0.5 rounded-md uppercase tracking-widest italic">Pendente</span>
                      )}
                    </div>
                  </div>
                </div>

                {!transaction.reconciled && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => {
                        setNovoLancamentoForm({
                          description: transaction.description,
                          chartOfAccountId: '',
                          notes: '',
                          sellerId: '',
                          commissionRate: 0,
                          applyCommission: false
                        });
                        setActionModal({ transaction, type: 'novo_lancamento' });
                      }}
                      className="px-4 py-2 bg-white text-slate-700 border border-slate-200 rounded-xl text-[9px] font-black uppercase tracking-widest hover:bg-slate-50 transition-all active:scale-95 shadow-sm"
                    >
                      + Novo Lançamento
                    </button>
                    <button
                      onClick={() => {
                        setMatchSearch('');
                        setActionModal({ transaction, type: 'match' });
                      }}
                      className="px-4 py-2 bg-blue-50 text-blue-700 border border-blue-100 rounded-xl text-[9px] font-black uppercase tracking-widest hover:bg-blue-100 transition-all active:scale-95 shadow-sm"
                    >
                      ⇄ Match
                    </button>
                    <button
                      onClick={() => {
                        setTransferForm({ otherBankAccountId: '', description: transaction.description });
                        setActionModal({ transaction, type: 'transferencia' });
                      }}
                      className="px-4 py-2 bg-purple-50 text-purple-700 border border-purple-100 rounded-xl text-[9px] font-black uppercase tracking-widest hover:bg-purple-100 transition-all active:scale-95 shadow-sm"
                    >
                      ↔ Transferência
                    </button>
                    <button
                      onClick={() => {
                        if (window.confirm('Tem certeza que deseja ignorar esta transação? Ela ficará marcada como conciliada sem impacto no fluxo.')) {
                          marcarConciliada(transaction.fitid, 'ignorar');
                        }
                      }}
                      className="px-4 py-2 bg-slate-50 text-slate-500 border border-slate-200 rounded-xl text-[9px] font-black uppercase tracking-widest hover:bg-slate-200 transition-all active:scale-95 shadow-sm"
                    >
                      ⊘ Ignorar
                    </button>
                  </div>
                )}

                {transaction.reconciled && (
                  <div className="flex items-center gap-2">
                    <span className={`px-4 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest border border-slate-200 ${
                      transaction.reconciliationType === 'novo_lancamento' ? 'bg-slate-100 text-slate-600' :
                      transaction.reconciliationType === 'match' ? 'bg-blue-100 text-blue-700' :
                      transaction.reconciliationType === 'ignorar' ? 'bg-slate-200 text-slate-500 line-through' :
                      'bg-purple-100 text-purple-700'
                    }`}>
                      {transaction.reconciliationType === 'novo_lancamento' ? 'Novo Lançamento' :
                       transaction.reconciliationType === 'match' ? '✓ Match' :
                       transaction.reconciliationType === 'ignorar' ? '⊘ Ignorado' : '↔ Transferência'}
                    </span>
                    <button
                      onClick={() => desfazerConciliacao(transaction)}
                      className="text-xs text-slate-400 hover:text-red-500 underline transition-colors ml-2"
                    >
                      ↩ desfazer
                    </button>
                  </div>
                )}
              </div>
            ))}

            {filteredTransactions.length === 0 && (
              <div className="py-20 text-center bg-white rounded-[32px] border border-dashed border-slate-200">
                <p className="text-xs font-black text-slate-300 uppercase tracking-widest italic">Nenhuma transação encontrada para este filtro.</p>
              </div>
            )}
          </div>
        </div>

        {/* RODAPÉ — FINALIZAR */}
        {totalCount > 0 && reconciledCount === totalCount && (
          <div className="pt-8 border-t border-slate-100 flex justify-center">
            <button
               onClick={handleFinishConciliation}
               className="px-12 py-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-[24px] text-xs font-black uppercase tracking-widest transition-all shadow-xl shadow-emerald-200 active:scale-95 flex items-center gap-3 animate-bounce"
            >
              <span>✓</span> Finalizar Conciliação
            </button>
          </div>
        )}
      </div>
    );
  };

  if (bankAccounts.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 bg-white rounded-2xl shadow-sm border border-slate-100">
        <div className="w-16 h-16 bg-slate-50 flex items-center justify-center rounded-full mb-4">
          <span className="text-3xl">🏦</span>
        </div>
        <h3 className="text-lg font-bold text-slate-800">Nenhuma conta bancária cadastrada.</h3>
        <p className="text-slate-500 max-w-xs text-center mt-2">
          Cadastre uma conta em Configurações Financeiras antes de usar a conciliação.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {renderActionModal()}
      {activeStatement ? renderConciliationScreen() : (
        <>
          {/* ÁREA DE IMPORTAÇÃO */}
          <div className="bg-slate-50/50 p-6 rounded-2xl border border-slate-200">
            <h3 className="text-sm font-black uppercase tracking-widest text-slate-900 mb-6 flex items-center gap-2">
              <span>📥</span> Importar Extrato OFX
            </h3>
            
            <div className="flex flex-col md:flex-row gap-4 items-end">
              <div className="flex-[2] space-y-2">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">
                  Conta Bancária
                </label>
                <select
                  value={selectedAccountId}
                  onChange={(e) => setSelectedAccountId(e.target.value)}
                  className="w-full h-11 bg-white border border-slate-200 rounded-xl px-4 text-sm font-bold focus:ring-2 focus:ring-slate-900 outline-none transition-all"
                >
                  <option value="">Selecione a conta...</option>
                  {bankAccounts.map(account => (
                    <option key={account.id} value={account.id}>
                      {account.name} ({account.bankName})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex-1 space-y-2 min-w-[160px]">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic ml-1">
                  A partir de (Corte)
                </label>
                <input
                  type="date"
                  value={cutoffDateInput}
                  onChange={(e) => setCutoffDateInput(e.target.value)}
                  className="w-full h-11 bg-white border border-slate-200 rounded-xl px-4 text-sm font-bold focus:ring-2 focus:ring-slate-900 outline-none transition-all"
                />
              </div>
              
              <div className="flex-none">
                <label className="relative flex items-center justify-center h-11 px-6 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-black uppercase tracking-widest transition-all cursor-pointer shadow-lg active:scale-95">
                  <span>Selecionar arquivo OFX</span>
                  <input
                    type="file"
                    accept=".ofx"
                    onChange={handleImportOFX}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {importError && (
              <div className="mt-4 p-3 bg-red-50 text-red-600 rounded-lg text-xs font-bold border border-red-100 animate-in fade-in slide-in-from-top-2">
                ⚠️ {importError}
              </div>
            )}

            {importSuccess && (
              <div className="mt-4 p-3 bg-emerald-50 text-emerald-700 rounded-lg text-xs font-bold border border-emerald-100 animate-in fade-in slide-in-from-top-2">
                ✅ {importSuccess}
              </div>
            )}
          </div>

          {/* HISTÓRICO DE EXTRATOS */}
          <div className="space-y-4">
            <h3 className="text-sm font-black uppercase tracking-widest text-slate-900 flex items-center gap-2">
              <span>📋</span> Histórico de Extratos
            </h3>

            {isLoading && statements.length === 0 ? (
              <div className="py-12 flex justify-center">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-slate-900"></div>
              </div>
            ) : statements.length === 0 ? (
              <div className="py-12 text-center bg-white rounded-2xl border border-dashed border-slate-200">
                <p className="text-xs font-black text-slate-300 uppercase tracking-widest italic">Nenhum extrato importado ainda.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {statements.map(statement => (
                  <div 
                    key={statement.id}
                    className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm hover:shadow-md transition-all group relative overflow-hidden"
                  >
                    {/* Status Badge */}
                    <div className="absolute top-0 right-0">
                      <span className={`text-[9px] font-black uppercase tracking-widest px-3 py-1.5 rounded-bl-xl ${
                        statement.status === 'pendente' ? 'bg-slate-100 text-slate-600' :
                        statement.status === 'em_conciliacao' ? 'bg-amber-100 text-amber-700' :
                        'bg-emerald-100 text-emerald-700'
                      }`}>
                        {statement.status === 'pendente' ? 'Pendente' :
                         statement.status === 'em_conciliacao' ? 'Em Conciliação' : 'Concluída'}
                      </span>
                    </div>

                    <div className="space-y-4 pt-2">
                      <div>
                        <h4 className="text-sm font-black text-slate-900 tracking-tight uppercase">
                          {statement.bankAccountName}
                        </h4>
                        <p className="text-[10px] font-bold text-slate-400 mt-0.5">
                          Importado em {new Date(statement.importedAt).toLocaleDateString('pt-BR')} às {new Date(statement.importedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>

                      <div className="bg-slate-50 p-3 rounded-xl space-y-2 border border-slate-100/50">
                        <div className="flex justify-between items-center">
                          <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Período</span>
                          <span className="text-[10px] font-bold text-slate-700 uppercase">
                            {new Date(statement.startDate + 'T12:00:00').toLocaleDateString('pt-BR')} - {new Date(statement.endDate + 'T12:00:00').toLocaleDateString('pt-BR')}
                          </span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Transações</span>
                          <span className="text-[10px] font-black text-slate-900">{statement.transactions.length} itens</span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-0.5">
                          <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest italic">Entradas</p>
                          <p className="text-xs font-black text-emerald-600 tracking-tighter">{formatCurrency(statement.totalCredits)}</p>
                        </div>
                        <div className="space-y-0.5">
                          <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest italic">Saídas</p>
                          <p className="text-xs font-black text-red-600 tracking-tighter">{formatCurrency(statement.totalDebits)}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-2">
                        {statement.status === 'pendente' && (
                          <button 
                            onClick={() => handleOpenConciliation(statement)}
                            className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95"
                          >
                            ▶ Iniciar Conciliação
                          </button>
                        )}
                        {statement.status === 'em_conciliacao' && (
                          <button 
                            onClick={() => handleOpenConciliation(statement)}
                            className="flex-1 bg-amber-50 hover:bg-amber-100 text-amber-700 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 border border-amber-100"
                          >
                            ↩ Continuar
                          </button>
                        )}
                        {statement.status === 'concluida' && (
                          <div className="flex-1 bg-emerald-50 text-emerald-700 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest text-center border border-emerald-100">
                            ✅ Conciliação Finalizada
                          </div>
                        )}
                        
                        <button 
                          onClick={() => handleDeleteStatement(statement.id)}
                          className="p-2.5 bg-white border border-slate-100 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-xl transition-all"
                          title="Excluir Extrato"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default ConciliacaoBancaria;
