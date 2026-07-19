
import { BankAccount, PayableAccount, ReceivableAccount, Material, RegistryItem, TechnicalItem, TechnicalFinish, TechnicalService } from '../types';

export interface LinePricing {
  directCost: number;
  suggestedUnitPrice: number;
  practicedUnitPrice: number;
}

// Fonte única do cálculo material → markup → preço final para um item técnico (chapa/peça).
// Usada por QuoteManager, QuotePreview e ProfessionalProposal para não haver três cópias
// da mesma fórmula podendo divergir com o tempo.
export const getItemPricing = (item: TechnicalItem, markupDivisor: number, materials: Material[]): LinePricing => {
  const reg = materials.find(m => m.id === item.materialId);
  const cost = reg ? reg.costPerM2 : item.materialCost;
  const directCost = cost * 1.1;
  const suggestedUnitPrice = item.suggestedPrice || (directCost / markupDivisor);
  const practicedUnitPrice = item.finalUnitPrice !== undefined ? item.finalUnitPrice : suggestedUnitPrice;
  return { directCost, suggestedUnitPrice, practicedUnitPrice };
};

export const getFinishPricing = (finish: TechnicalFinish, markupDivisor: number, registryItems: RegistryItem[]): LinePricing => {
  const reg = registryItems.find(ri => ri.id === finish.registryId || ri.name === finish.description);
  const directCost = reg ? reg.cost : finish.costPerMeter;
  const suggestedUnitPrice = finish.suggestedPrice || (directCost / markupDivisor);
  const practicedUnitPrice = finish.finalUnitPrice !== undefined ? finish.finalUnitPrice : suggestedUnitPrice;
  return { directCost, suggestedUnitPrice, practicedUnitPrice };
};

export const getServicePricing = (service: TechnicalService, markupDivisor: number, registryItems: RegistryItem[]): LinePricing => {
  const reg = registryItems.find(ri => ri.id === service.registryId || ri.name === service.description);
  const directCost = reg ? reg.cost : service.costPerUnit;
  const suggestedUnitPrice = service.suggestedPrice || (directCost / markupDivisor);
  const practicedUnitPrice = service.finalUnitPrice !== undefined ? service.finalUnitPrice : suggestedUnitPrice;
  return { directCost, suggestedUnitPrice, practicedUnitPrice };
};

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

// Soma exatamente `totalAmount` (em reais) dividido em `count` parcelas, sem deriva de
// arredondamento: calcula em centavos e joga o resto da divisão inteira na última parcela.
export const splitInstallmentAmounts = (totalAmount: number, count: number): number[] => {
  if (count <= 1) return [totalAmount];
  const totalCents = Math.round(totalAmount * 100);
  const baseCents = Math.floor(totalCents / count);
  const remainderCents = totalCents - baseCents * count;
  return Array.from({ length: count }, (_, idx) => {
    const isLast = idx === count - 1;
    return (baseCents + (isLast ? remainderCents : 0)) / 100;
  });
};

// Soma `monthsToAdd` meses a `date` "prendendo" o dia no último dia válido do mês de destino,
// em vez de deixar o JS rolar para o mês seguinte (ex.: 31/jan + 1 mês vira 28/fev, não 3/mar).
export const addMonthsClamped = (date: Date, monthsToAdd: number): Date => {
  const day = date.getDate();
  const firstOfTargetMonth = new Date(date.getFullYear(), date.getMonth() + monthsToAdd, 1);
  const lastDayOfTargetMonth = new Date(firstOfTargetMonth.getFullYear(), firstOfTargetMonth.getMonth() + 1, 0).getDate();
  firstOfTargetMonth.setDate(Math.min(day, lastDayOfTargetMonth));
  return firstOfTargetMonth;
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
