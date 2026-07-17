
import { BankAccount, PayableAccount, ReceivableAccount } from '../types';

export interface PricingInput {
  materialCost: number;
  materialLossRate: number; // Ex: 0.10 para 10%
  servicesCost: number; // Soma de acabamentos, mão de obra, mercadorias e insumos
  taxRate: number;
  commissionRate: number;
  entryPercent: number;
  deliveryPercent: number;
  entryFee: number;
  deliveryFee: number;
  profitMargin?: number; // Opcional, padrão 0.20
  fixedCostRatio: number; // Rateio dos custos fixos
}

export interface PricingResult {
  suggestedPrice: number;
  markupDivisor: number;
  directCost: number;
  basePrice: number;
  fixedContribution: number;
  breakEvenPrice: number;
  weightedCardFee: number;
  breakdown: {
    profitValue: number;
    taxValue: number;
    commissionValue: number;
    cardFeeValue: number;
    fixedContributionValue: number;
    materialCostWithLoss: number;
    servicesCost: number;
  };
}

export const calculateFinalPrice = (input: PricingInput): PricingResult => {
  const { 
    materialCost,
    materialLossRate,
    servicesCost,
    taxRate, 
    commissionRate,
    entryPercent,
    deliveryPercent,
    entryFee,
    deliveryFee,
    profitMargin = 0.20,
    fixedCostRatio
  } = input;

  // 1. CUSTO DIRETO (CD): (Material + Perda) + Serviços/Insumos
  const materialCostWithLoss = materialCost * (1 + materialLossRate);
  const directCost = materialCostWithLoss + servicesCost;

  // 2. PARÂMETROS DE VENDA (VARIÁVEIS E FIXOS)
  const weightedCardFee = ((entryFee / 100) * (entryPercent / 100)) + 
                          ((deliveryFee / 100) * (deliveryPercent / 100));

  // 3. MARKUP DIVISOR (MD)
  // Divisor = 1 - (Impostos + Comissões + Taxas + Rateio Custos Fixos + Lucro Alvo)
  const sumVariables = taxRate + commissionRate + weightedCardFee + fixedCostRatio + profitMargin;
  const markupDivisor = 1 - sumVariables;
  
  // Divisor de segurança
  const safeDivisor = markupDivisor <= 0.05 ? 0.05 : markupDivisor;

  // 4. PREÇO SUGERIDO FINAL
  // Preço Sugerido = Custo Total / Markup Divisor
  const suggestedPrice = directCost / safeDivisor;
  
  // Rateio Fixo/Margem de Contribuição: (Preço Sugerido * fixedCostRatio)
  const fixedContribution = suggestedPrice * fixedCostRatio;

  // 6. TRAVA DE SEGURANÇA (Ponto de Equilíbrio)
  // Preço sem o lucro
  const breakEvenDivisor = safeDivisor + profitMargin;
  const breakEvenPrice = directCost / breakEvenDivisor;

  return {
    suggestedPrice,
    markupDivisor: safeDivisor,
    directCost,
    basePrice: suggestedPrice, // to keep compatibility
    fixedContribution,
    breakEvenPrice,
    weightedCardFee,
    breakdown: {
      profitValue: suggestedPrice * profitMargin,
      taxValue: suggestedPrice * taxRate,
      commissionValue: suggestedPrice * commissionRate,
      cardFeeValue: suggestedPrice * weightedCardFee,
      fixedContributionValue: fixedContribution,
      materialCostWithLoss,
      servicesCost
    }
  };
};

export const calculatePracticedPrice = (environments: any[], markupDivisor: number): number => {
  let total = 0;
  environments.forEach(env => {
    env.items.forEach((it: any) => {
      const itemDirectCost = (it.area * it.materialCost * 1.1);
      const itemSuggested = (itemDirectCost / markupDivisor);
      const unit = it.finalUnitPrice !== undefined ? it.finalUnitPrice : (itemSuggested / (it.area || 1));
      total += unit * (it.area || 1);
    });
    env.finishes.forEach((f: any) => {
      const finishDirectCost = f.costPerMeter * f.linearMeters;
      const finishSuggested = (finishDirectCost / markupDivisor);
      const unit = f.finalUnitPrice !== undefined ? f.finalUnitPrice : (finishSuggested / f.linearMeters);
      total += unit * f.linearMeters;
    });
    env.services.forEach((s: any) => {
      const serviceDirectCost = s.costPerUnit * s.quantity;
      const serviceSuggested = (serviceDirectCost / markupDivisor);
      const unit = s.finalUnitPrice !== undefined ? s.finalUnitPrice : (serviceSuggested / s.quantity);
      total += unit * s.quantity;
    });
  });
  return total;
};

export interface SaldoConta {
  bankAccountId: string;
  bankAccountName: string;
  saldoInicial: number;
  initialBalanceDate: string;
  totalEntradas: number;    // recebimentos após corte
  totalSaidas: number;      // pagamentos após corte
  saldoAtual: number;       // regime de caixa
  entradasFuturas: number;  // pendentes a receber
  saidasFuturas: number;    // pendentes a pagar
  saldoProjetado: number;   // saldoAtual + projetado
}

export interface SaldoConsolidado {
  contas: SaldoConta[];
  totalSaldoAtual: number;
  totalEntradasFuturas: number;
  totalSaidasFuturas: number;
  totalSaldoProjetado: number;
}

export const calcularSaldos = (
  bankAccounts: BankAccount[],
  payables: PayableAccount[],
  receivables: ReceivableAccount[]
): SaldoConsolidado => {
  const contas: SaldoConta[] = bankAccounts.map(account => {
    const cutoffDate = account.initialBalanceDate;

    // ENTRADAS EFETIVAS (regime de caixa)
    const entradas = receivables
      .filter(r =>
        r.bankAccountId === account.id &&
        r.status === 'Recebido' &&
        r.receivedDate &&
        r.receivedDate >= cutoffDate
      )
      .reduce((sum, r) => sum + r.amount, 0);

    // SAÍDAS EFETIVAS (regime de caixa)
    const saidas = payables
      .filter(p =>
        p.bankAccountId === account.id &&
        p.status === 'Pago' &&
        p.paymentDate &&
        p.paymentDate >= cutoffDate
      )
      .reduce((sum, p) => sum + p.amount, 0);

    // SALDO ATUAL
    const saldoAtual = account.initialBalance + entradas - saidas;

    // ENTRADAS FUTURAS (pendentes)
    const hoje = new Date().toISOString().substring(0, 10);
    const entradasFuturas = receivables
      .filter(r =>
        r.bankAccountId === account.id &&
        r.status === 'Pendente' &&
        r.dueDate >= hoje
      )
      .reduce((sum, r) => sum + r.amount, 0);

    // SAÍDAS FUTURAS (pendentes)
    const saidasFuturas = payables
      .filter(p =>
        p.bankAccountId === account.id &&
        p.status === 'Pendente' &&
        p.dueDate >= hoje
      )
      .reduce((sum, p) => sum + p.amount, 0);

    // SALDO PROJETADO
    const saldoProjetado = saldoAtual + entradasFuturas - saidasFuturas;

    return {
      bankAccountId: account.id,
      bankAccountName: account.name,
      saldoInicial: account.initialBalance,
      initialBalanceDate: account.initialBalanceDate,
      totalEntradas: entradas,
      totalSaidas: saidas,
      saldoAtual,
      entradasFuturas,
      saidasFuturas,
      saldoProjetado
    };
  });

  // CONSOLIDADO
  const totalSaldoAtual = contas.reduce((s, c) => s + c.saldoAtual, 0);
  const totalEntradasFuturas = contas.reduce((s, c) => s + c.entradasFuturas, 0);
  const totalSaidasFuturas = contas.reduce((s, c) => s + c.saidasFuturas, 0);
  const totalSaldoProjetado = contas.reduce((s, c) => s + c.saldoProjetado, 0);

  return {
    contas,
    totalSaldoAtual,
    totalEntradasFuturas,
    totalSaidasFuturas,
    totalSaldoProjetado
  };
};
