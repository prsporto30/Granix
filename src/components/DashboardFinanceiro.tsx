import React, { useState, useMemo } from 'react';
import { PayableAccount, ReceivableAccount, BankAccount, ChartOfAccount } from '../types';
import { calcularSaldos } from '../utils/finance';
import {
  ComposedChart, Bar, Line,
  XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer
} from 'recharts';

interface DashboardFinanceiroProps {
  payables: PayableAccount[];
  receivables: ReceivableAccount[];
  bankAccounts: BankAccount[];
  chartOfAccounts: ChartOfAccount[];
}

const DashboardFinanceiro: React.FC<DashboardFinanceiroProps> = ({ 
  payables, 
  receivables,
  bankAccounts, 
  chartOfAccounts 
}) => {
  // ESTADOS
  const [selectedMonth] = useState<string>(
    new Date().toISOString().substring(0, 7)
  ); // mês atual fixo — sem seletor

  // CÁLCULOS PRINCIPAIS

  // 1. Saldos via calcularSaldos
  const saldos = useMemo(() =>
    calcularSaldos(bankAccounts, payables, receivables),
    [bankAccounts, payables, receivables]
  );

  // 2. Contas vencidas
  const hoje = new Date().toISOString().substring(0, 10);

  const recebiveisVencidos = useMemo(() =>
    receivables
      .filter(r =>
        r.status === 'Pendente' &&
        r.dueDate < hoje
      )
      .sort((a, b) =>
        a.dueDate.localeCompare(b.dueDate)
      ),
    [receivables, hoje]
  );

  const pagaveisVencidos = useMemo(() =>
    payables
      .filter(p =>
        p.status === 'Pendente' &&
        p.dueDate < hoje
      )
      .sort((a, b) =>
        a.dueDate.localeCompare(b.dueDate)
      ),
    [payables, hoje]
  );

  // 3. DRE resumido do mês atual — mesma base de competência do DRE Gerencial:
  // data de vencimento (dueDate), sem filtro de status, excluindo transferências entre contas.
  const dreDoMes = useMemo(() => {
    const chartReceitaBruta = chartOfAccounts
      .filter(c => c.group === 'RECEITA BRUTA')
      .map(c => c.id);
    const chartCpv = chartOfAccounts
      .filter(c => c.group === 'CUSTOS DOS PRODUTOS VENDIDOS (CPV)')
      .map(c => c.id);
    const chartDed = chartOfAccounts
      .filter(c => c.group === 'DEDUÇÕES DE VENDAS')
      .map(c => c.id);
    const chartDespOp = chartOfAccounts
      .filter(c => c.group === 'DESPESAS OPERACIONAIS - COMERCIAIS' || c.group === 'DESPESAS OPERACIONAIS - ADMINISTRATIVAS')
      .map(c => c.id);

    // Receita Bruta: recebíveis com competência (dueDate) no mês, contas do grupo RECEITA BRUTA
    const receitaBruta = receivables
      .filter(r =>
        String(r.status) !== 'Cancelado' &&
        r.client !== 'Transferência entre Contas' &&
        r.dueDate?.startsWith(selectedMonth) &&
        chartReceitaBruta.includes(r.chartOfAccountId)
      )
      .reduce((sum, r) => sum + r.amount, 0);

    // CPV: pagáveis com competência no mês, grupo CPV
    const cpv = payables
      .filter(p =>
        String(p.status) !== 'Cancelado' &&
        p.provider !== 'Transferência entre Contas' &&
        p.dueDate?.startsWith(selectedMonth) &&
        chartCpv.includes(p.chartOfAccountId)
      )
      .reduce((sum, p) => sum + p.amount, 0);

    // Deduções de vendas: grupo é do tipo Despesa no plano de contas, então vem de pagáveis (não recebíveis)
    const deducoes = payables
      .filter(p =>
        String(p.status) !== 'Cancelado' &&
        p.provider !== 'Transferência entre Contas' &&
        p.dueDate?.startsWith(selectedMonth) &&
        chartDed.includes(p.chartOfAccountId)
      )
      .reduce((sum, p) => sum + p.amount, 0);

    // Despesas operacionais: só os grupos Comerciais e Administrativas, igual ao DRE Gerencial.
    // Lançamentos de outros grupos (não operacionais, outras despesas, não classificado) ficam
    // de fora do EBITDA — no DRE eles só entram depois, no Lucro Líquido.
    const despOp = payables
      .filter(p =>
        String(p.status) !== 'Cancelado' &&
        p.provider !== 'Transferência entre Contas' &&
        p.dueDate?.startsWith(selectedMonth) &&
        chartDespOp.includes(p.chartOfAccountId)
      )
      .reduce((sum, p) => sum + p.amount, 0);

    const receitaLiquida = receitaBruta - deducoes;
    const lucroBruto = receitaLiquida - cpv;
    const lucroOperacional = lucroBruto - despOp;

    return {
      receitaBruta,
      receitaLiquida,
      lucroBruto,
      lucroOperacional,
      margemBruta: receitaBruta > 0 ? (lucroBruto / receitaBruta) * 100 : 0,
      margemOperacional: receitaBruta > 0 ? (lucroOperacional / receitaBruta) * 100 : 0
    };
  }, [payables, receivables, chartOfAccounts, selectedMonth]);

  // 4. Fluxo projetado 14 dias
  const fluxoProjetado = useMemo(() => {
    const dias = [];
    let saldoAcumulado = saldos.totalSaldoAtual;

    for (let i = 0; i < 14; i++) {
      const d = new Date();
      d.setDate(d.getDate() + i);
      const dateStr = d.toISOString().substring(0, 10);
      const label = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

      const entradas = receivables
        .filter(r => r.status === 'Pendente' && r.dueDate === dateStr)
        .reduce((sum, r) => sum + r.amount, 0);

      const saidas = payables
        .filter(p => p.status === 'Pendente' && p.dueDate === dateStr)
        .reduce((sum, p) => sum + p.amount, 0);

      saldoAcumulado += entradas - saidas;

      dias.push({
        date: dateStr,
        label,
        entradas,
        saidas,
        saldoAcumulado,
        isToday: i === 0
      });
    }
    return dias;
  }, [payables, receivables, saldos.totalSaldoAtual]);

  // FUNÇÃO AUXILIAR
  const formatBRL = (v: number): string =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const formatDate = (date: string): string =>
    new Date(date + 'T12:00:00').toLocaleDateString('pt-BR');

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const diasAtraso = (date: string): number => {
    const diff = new Date(hoje + 'T12:00:00').getTime() - new Date(date + 'T12:00:00').getTime();
    return Math.floor(diff / 86400000);
  };

  return (
    <div className="space-y-6">

      {/* TÍTULO */}
      <div>
        <h2 className="text-lg font-black text-slate-800">Dashboard Financeiro</h2>
        <p className="text-xs text-slate-500">
          Posição em tempo real — {new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}
        </p>
      </div>

      {/* CARDS DE CAIXA */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">

        {/* SALDO CONSOLIDADO */}
        <div className="bg-emerald-600 text-white rounded-2xl p-4 shadow-md">
          <p className="text-xs font-bold uppercase tracking-wider opacity-80">
            Saldo Consolidado
          </p>
          <p className="text-2xl font-black mt-2">
            {formatBRL(saldos.totalSaldoAtual)}
          </p>
          <p className="text-xs opacity-70 mt-1">
            Regime de caixa
          </p>
        </div>

        {/* SALDO PROJETADO */}
        <div className={`rounded-2xl p-4 shadow-md ${saldos.totalSaldoProjetado >= 0 ? 'bg-blue-600 text-white' : 'bg-red-600 text-white'}`}>
          <p className="text-xs font-bold uppercase tracking-wider opacity-80">
            Saldo Projetado
          </p>
          <p className="text-2xl font-black mt-2">
            {formatBRL(saldos.totalSaldoProjetado)}
          </p>
          <p className="text-xs opacity-70 mt-1">
            Caixa + pendentes futuros
          </p>
        </div>

        {/* A RECEBER VENCIDO */}
        <div className={`rounded-2xl p-4 shadow-md border-2 ${recebiveisVencidos.length > 0 ? 'bg-amber-50 border-amber-300' : 'bg-slate-50 border-slate-200'}`}>
          <p className="text-xs font-bold uppercase tracking-wider text-amber-700">
            A Receber Vencido
          </p>
          <p className="text-2xl font-black mt-2 text-amber-800">
            {formatBRL(recebiveisVencidos.reduce((s, r) => s + r.amount, 0))}
          </p>
          <p className="text-xs text-amber-600 mt-1">
            {recebiveisVencidos.length} lançamento(s)
          </p>
        </div>

        {/* A PAGAR VENCIDO */}
        <div className={`rounded-2xl p-4 shadow-md border-2 ${pagaveisVencidos.length > 0 ? 'bg-red-50 border-red-300' : 'bg-slate-50 border-slate-200'}`}>
          <p className="text-xs font-bold uppercase tracking-wider text-red-700">
            A Pagar Vencido
          </p>
          <p className="text-2xl font-black mt-2 text-red-800">
            {formatBRL(pagaveisVencidos.reduce((s, p) => s + p.amount, 0))}
          </p>
          <p className="text-xs text-red-600 mt-1">
            {pagaveisVencidos.length} lançamento(s)
          </p>
        </div>
      </div>

      {/* SALDO POR CONTA */}
      {saldos.contas.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {saldos.contas.map(conta => (
            <div key={conta.bankAccountId} className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                {conta.bankAccountName}
              </p>
              <p className={`text-lg font-black mt-1 ${conta.saldoAtual >= 0 ? 'text-slate-800' : 'text-red-600'}`}>
                {formatBRL(conta.saldoAtual)}
              </p>
              <p className="text-[10px] text-slate-400 mt-0.5">
                Projetado:{' '}
                <span className={conta.saldoProjetado >= 0 ? 'text-blue-600' : 'text-red-500'}>
                  {formatBRL(conta.saldoProjetado)}
                </span>
              </p>
            </div>
          ))}
        </div>
      )}

      {/* GRÁFICO FLUXO PROJETADO */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-black text-slate-800">
              Fluxo de Caixa Projetado
            </h3>
            <p className="text-xs text-slate-500">
              Próximos 14 dias — lançamentos pendentes
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="flex items-center gap-1">
              <span className="w-3 h-3 rounded-sm bg-emerald-400 inline-block"/>
              Entradas
            </span>
            <span className="flex items-center gap-1">
              <span className="w-3 h-3 rounded-sm bg-red-400 inline-block"/>
              Saídas
            </span>
            <span className="flex items-center gap-1">
              <span className="w-3 h-3 rounded-full bg-blue-500 inline-block"/>
              Saldo
            </span>
          </div>
        </div>

        {/* GRÁFICO COM RECHARTS */}
        <ResponsiveContainer width="100%" height={220}>
          <ComposedChart data={fluxoProjetado} margin={{top: 5, right: 10, left: 10, bottom: 5}}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9"/>
            <XAxis
              dataKey="label"
              tick={{fontSize: 10, fill: '#94a3b8'}}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              tick={{fontSize: 10, fill: '#94a3b8'}}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v) => `R$${(v/1000).toFixed(0)}k`}
            />
            <Tooltip
              formatter={(value: any, name: any) => [
                formatBRL(Number(value) || 0),
                name === 'entradas' ? 'Entradas' :
                name === 'saidas' ? 'Saídas' :
                'Saldo Acumulado'
              ]}
              labelFormatter={(label) => `Dia ${label}`}
              contentStyle={{
                fontSize: 12,
                borderRadius: 8,
                border: '1px solid #e2e8f0'
              }}
            />
            <Bar dataKey="entradas" fill="#4ade80" radius={[4,4,0,0]} maxBarSize={24}/>
            <Bar dataKey="saidas" fill="#f87171" radius={[4,4,0,0]} maxBarSize={24}/>
            <Line
              type="monotone"
              dataKey="saldoAcumulado"
              stroke="#3b82f6"
              strokeWidth={2}
              dot={{r: 3, fill: '#3b82f6'}}
              activeDot={{r: 5}}
            />
          </ComposedChart>
        </ResponsiveContainer>

        {/* TOTAIS ABAIXO DO GRÁFICO */}
        <div className="grid grid-cols-3 gap-3 mt-3 pt-3 border-t border-slate-100">
          <div className="text-center">
            <p className="text-xs text-slate-400">Total Entradas</p>
            <p className="text-sm font-black text-emerald-600">
              {formatBRL(fluxoProjetado.reduce((s, d) => s + d.entradas, 0))}
            </p>
          </div>
          <div className="text-center">
            <p className="text-xs text-slate-400">Total Saídas</p>
            <p className="text-sm font-black text-red-600">
              {formatBRL(fluxoProjetado.reduce((s, d) => s + d.saidas, 0))}
            </p>
          </div>
          <div className="text-center">
            <p className="text-xs text-slate-400">Saldo em 14 dias</p>
            <p className={`text-sm font-black ${fluxoProjetado[13]?.saldoAcumulado >= 0 ? 'text-blue-600' : 'text-red-600'}`}>
              {formatBRL(fluxoProjetado[13]?.saldoAcumulado || 0)}
            </p>
          </div>
        </div>
      </div>

      {/* DRE RESUMIDO */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <div className="mb-4">
          <h3 className="font-black text-slate-800">
            Resultado do Mês
          </h3>
          <p className="text-xs text-slate-500">
            {new Date(selectedMonth + '-01T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })} — regime de competência
          </p>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {/* RECEITA BRUTA */}
          <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
              Receita Bruta
            </p>
            <p className="text-lg font-black text-slate-800 mt-1">
              {formatBRL(dreDoMes.receitaBruta)}
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5">
              Base 100%
            </p>
          </div>

          {/* LUCRO BRUTO */}
          <div className={`rounded-xl p-3 border ${dreDoMes.lucroBruto >= 0 ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'}`}>
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
              Lucro Bruto
            </p>
            <p className={`text-lg font-black mt-1 ${dreDoMes.lucroBruto >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
              {formatBRL(dreDoMes.lucroBruto)}
            </p>
            <p className={`text-[10px] mt-0.5 ${dreDoMes.margemBruta >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
              Margem: {dreDoMes.margemBruta.toFixed(1)}%
            </p>
          </div>

          {/* LUCRO OPERACIONAL */}
          <div className={`rounded-xl p-3 border ${dreDoMes.lucroOperacional >= 0 ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'}`}>
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
              EBITDA
            </p>
            <p className={`text-lg font-black mt-1 ${dreDoMes.lucroOperacional >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
              {formatBRL(dreDoMes.lucroOperacional)}
            </p>
            <p className={`text-[10px] mt-0.5 ${dreDoMes.margemOperacional >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
              Margem: {dreDoMes.margemOperacional.toFixed(1)}%
            </p>
          </div>

          {/* LINK PARA DRE COMPLETO */}
          <div className="bg-slate-800 rounded-xl p-3 flex flex-col justify-between cursor-pointer hover:bg-slate-700 transition-colors"
            onClick={() => window.dispatchEvent(new CustomEvent('navigate', {detail: 'dre'}))}
          >
            <p className="text-[10px] font-bold text-slate-300 uppercase tracking-wider">
              DRE Completo
            </p>
            <p className="text-sm font-bold text-white mt-2">
              Ver análise detalhada →
            </p>
            <p className="text-[10px] text-slate-400 mt-1">
              Com todas as categorias e meses
            </p>
          </div>
        </div>
      </div>

      {/* CONTAS VENCIDAS */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* A RECEBER VENCIDO */}
        <div className="bg-white rounded-2xl border border-amber-200 shadow-sm">
          <div className="px-5 py-4 border-b border-amber-100 flex items-center justify-between">
            <div>
              <h3 className="font-black text-slate-800">
                A Receber — Vencido
              </h3>
              <p className="text-xs text-slate-500">
                {recebiveisVencidos.length} lançamento(s) em atraso
              </p>
            </div>
            <span className="text-lg font-black text-amber-700">
              {formatBRL(recebiveisVencidos.reduce((s, r) => s + r.amount, 0))}
            </span>
          </div>

          {recebiveisVencidos.length === 0 ? (
            <div className="px-5 py-8 text-center text-slate-400 text-sm">
              ✓ Nenhum recebível em atraso
            </div>
          ) : (
            <div className="max-h-64 overflow-y-auto divide-y divide-slate-50">
              {recebiveisVencidos.map(r => (
                <div key={r.id} className="px-5 py-3 flex items-center justify-between hover:bg-amber-50 transition-colors">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-700 truncate">
                      {r.description}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {r.client} • Venc: {formatDate(r.dueDate)}
                    </p>
                  </div>
                  <div className="ml-3 text-right flex-shrink-0">
                    <p className="text-sm font-black text-amber-700">
                      {formatBRL(r.amount)}
                    </p>
                    <p className="text-[10px] text-red-500 font-bold">
                      {diasAtraso(r.dueDate)}d atraso
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* A PAGAR VENCIDO */}
        <div className="bg-white rounded-2xl border border-red-200 shadow-sm">
          <div className="px-5 py-4 border-b border-red-100 flex items-center justify-between">
            <div>
              <h3 className="font-black text-slate-800">
                A Pagar — Vencido
              </h3>
              <p className="text-xs text-slate-500">
                {pagaveisVencidos.length} lançamento(s) em atraso
              </p>
            </div>
            <span className="text-lg font-black text-red-700">
              {formatBRL(pagaveisVencidos.reduce((s, p) => s + p.amount, 0))}
            </span>
          </div>

          {pagaveisVencidos.length === 0 ? (
            <div className="px-5 py-8 text-center text-slate-400 text-sm">
              ✓ Nenhum pagamento em atraso
            </div>
          ) : (
            <div className="max-h-64 overflow-y-auto divide-y divide-slate-50">
              {pagaveisVencidos.map(p => (
                <div key={p.id} className="px-5 py-3 flex items-center justify-between hover:bg-red-50 transition-colors">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-700 truncate">
                      {p.description}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {p.provider} • Venc: {formatDate(p.dueDate)}
                    </p>
                  </div>
                  <div className="ml-3 text-right flex-shrink-0">
                    <p className="text-sm font-black text-red-700">
                      {formatBRL(p.amount)}
                    </p>
                    <p className="text-[10px] text-red-500 font-bold">
                      {diasAtraso(p.dueDate)}d atraso
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* CÁLCULO DOS ÚLTIMOS 6 MESES */}
      {(() => {
        const meses = Array.from({length: 6}, (_, i) => {
          const d = new Date();
          d.setDate(1);
          d.setMonth(d.getMonth() - (5 - i));
          return d.toISOString().substring(0, 7);
        });

        const evolucao = meses.map(mes => {
          const entradas = receivables
            .filter(r =>
              r.status === 'Recebido' &&
              r.receivedDate?.startsWith(mes) &&
              r.client !== 'Transferência entre Contas'
            )
            .reduce((s, r) => s + r.amount, 0);

          const saidas = payables
            .filter(p =>
              p.status === 'Pago' &&
              p.paymentDate?.startsWith(mes) &&
              p.provider !== 'Transferência entre Contas'
            )
            .reduce((s, p) => s + p.amount, 0);

          return {
            mes,
            label: new Date(mes + '-01').toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''),
            entradas,
            saidas,
            resultado: entradas - saidas
          };
        });

        return (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
            <div className="mb-4">
              <h3 className="font-black text-slate-800">
                Evolução — Últimos 6 Meses
              </h3>
              <p className="text-xs text-slate-500">
                Entradas e saídas realizadas por mês
              </p>
            </div>

            <ResponsiveContainer width="100%" height={200}>
              <ComposedChart data={evolucao} margin={{top: 5, right: 10, left: 10, bottom: 5}}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9"/>
                <XAxis
                  dataKey="label"
                  tick={{fontSize: 11, fill: '#94a3b8'}}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  tick={{fontSize: 10, fill: '#94a3b8'}}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `R$${(v/1000).toFixed(0)}k`}
                />
                <Tooltip
                  formatter={(value: any, name: any) => [
                    formatBRL(Number(value) || 0),
                    name === 'entradas' ? 'Entradas' :
                    name === 'saidas' ? 'Saídas' :
                    'Resultado'
                  ]}
                  contentStyle={{
                    fontSize: 12,
                    borderRadius: 8,
                    border: '1px solid #e2e8f0'
                  }}
                />
                <Bar dataKey="entradas" fill="#4ade80" radius={[4,4,0,0]} maxBarSize={32}/>
                <Bar dataKey="saidas" fill="#f87171" radius={[4,4,0,0]} maxBarSize={32}/>
                <Line
                  type="monotone"
                  dataKey="resultado"
                  stroke="#6366f1"
                  strokeWidth={2}
                  dot={{r: 4, fill: '#6366f1'}}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        );
      })()}

    </div>
  );
};

export default DashboardFinanceiro;
