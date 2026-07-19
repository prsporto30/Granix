
import React, { useState, useEffect } from 'react';
import { DataService, STORAGE_KEYS } from '../services/dataService';

const DEFAULT_FINANCE_CONFIG = {
  fixedMonthlyCost: 15000,
  monthlySalesTarget: 80000,
  targetProfitMargin: 20,
  taxRate: 4.5,
  cardFees: {
    pix: 0,
    debito: 1.5,
    credit1: 3.0,
    credit2: 4.5,
    credit3: 5.5,
    credit4: 6.5,
    credit5: 7.5,
    credit6: 8.5,
    credit7: 9.5,
    credit8: 10.5,
    credit9: 11.5,
    credit10: 12.0,
    credit11: 13.0,
    credit12: 14.0
  }
};

const DEFAULT_COMPANY_DATA = {
  name: 'GRANIX Rochas & Design',
  cnpj: '00.000.000/0001-99',
  address: 'Av. das Américas, 2000 - Barra da Tijuca, Rio de Janeiro',
  contact: '(21) 98888-7777',
  logo: null as string | null,
  policy: `01. PRAZO DE ENTREGA: Inicia-se após medição final e pagamento da entrada.\n02. MATERIAIS NATURAIS: Mármores e granitos possuem variações de tons e veios.\n03. INFRAESTRUTURA: A obra deve estar com alvenarias prontas para medição técnica.\n04. INSTALAÇÃO: Não inclui serviços hidráulicos ou elétricos.\n05. PAGAMENTOS: Parcelas vencidas após 3 dias sofrem juros de 1% ao mês.`
};

const FinanceSettings: React.FC = () => {
  const [activeTab, setActiveTab] = useState('geral');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [financeConfig, setFinanceConfig] = useState(DEFAULT_FINANCE_CONFIG);
  const [companyData, setCompanyData] = useState(DEFAULT_COMPANY_DATA);

  useEffect(() => {
    const loadData = async () => {
      setIsLoading(true);
      try {
        const [fConfig, cData] = await Promise.all([
          DataService.getDoc(STORAGE_KEYS.FINANCE, 'default', DEFAULT_FINANCE_CONFIG),
          DataService.getDoc(STORAGE_KEYS.COMPANY, 'default', DEFAULT_COMPANY_DATA)
        ]);
        setFinanceConfig({
          ...DEFAULT_FINANCE_CONFIG,
          ...fConfig,
          cardFees: { ...DEFAULT_FINANCE_CONFIG.cardFees, ...(fConfig?.cardFees || {}) }
        });
        setCompanyData({ ...DEFAULT_COMPANY_DATA, ...cData });
      } finally {
        setIsLoading(false);
      }
    };
    loadData();
  }, []);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setCompanyData({ ...companyData, logo: reader.result as string });
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await Promise.all([
        DataService.saveConfig(STORAGE_KEYS.FINANCE, 'default', financeConfig),
        DataService.saveConfig(STORAGE_KEYS.COMPANY, 'default', companyData)
      ]);
      alert('Parâmetros administrativos salvos com sucesso!');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-6xl space-y-10 animate-in fade-in duration-500 pb-20">
      <div className="space-y-1 border-l-[8px] border-slate-900 pl-4">
        <h3 className="text-2xl font-black text-slate-800 tracking-tight uppercase italic">Gestão Administrativa</h3>
        <p className="text-xs text-slate-400 font-bold uppercase tracking-widest">Controle de Margens, Tributos e Branding</p>
      </div>

      <div className="bg-white rounded-[3rem] border-2 border-slate-100 shadow-xl overflow-hidden">
        <div className="flex border-b bg-slate-50/50 overflow-x-auto no-scrollbar">
          {['geral', 'taxas', 'empresa'].map(tab => (
            <button key={tab} onClick={() => setActiveTab(tab)} className={`px-10 py-6 text-[11px] font-black uppercase tracking-widest transition-all whitespace-nowrap ${activeTab === tab ? 'bg-white text-emerald-600 border-b-4 border-emerald-600' : 'text-slate-400 hover:bg-slate-50'}`}>
              {tab === 'geral' ? 'Regras de Markup' : tab === 'taxas' ? 'Taxas de Maquininha' : 'Identidade & Contrato'}
            </button>
          ))}
        </div>

        <div className="p-8 sm:p-12">
          {activeTab === 'geral' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
              <div className="space-y-8">
                <div>
                  <label className="text-[10px] font-black text-slate-500 uppercase mb-3 block ml-1 tracking-widest">Custo Fixo Mensal (Rateio)</label>
                  <input type="number" className="w-full bg-slate-50 border-2 border-slate-400 shadow-inner rounded-2xl px-6 py-4 font-black text-slate-800 outline-none focus:border-emerald-600" value={financeConfig.fixedMonthlyCost} onChange={e => setFinanceConfig({...financeConfig, fixedMonthlyCost: parseFloat(e.target.value)})} />
                </div>
                <div>
                  <label className="text-[10px] font-black text-slate-500 uppercase mb-3 block ml-1 tracking-widest">Meta de Vendas Bruta (MV)</label>
                  <input type="number" className="w-full bg-slate-50 border-2 border-slate-400 shadow-inner rounded-2xl px-6 py-4 font-black text-slate-800 outline-none focus:border-emerald-600" value={financeConfig.monthlySalesTarget} onChange={e => setFinanceConfig({...financeConfig, monthlySalesTarget: parseFloat(e.target.value)})} />
                </div>
              </div>
              <div className="space-y-8">
                <div>
                  <label className="text-[10px] font-black text-slate-500 uppercase mb-3 block ml-1 tracking-widest">Lucro Líquido Alvo (%)</label>
                  <input type="number" className="w-full bg-slate-50 border-2 border-slate-400 shadow-inner rounded-2xl px-6 py-4 font-black text-slate-800 outline-none focus:border-emerald-600" value={financeConfig.targetProfitMargin} onChange={e => setFinanceConfig({...financeConfig, targetProfitMargin: parseFloat(e.target.value)})} />
                </div>
                <div>
                  <label className="text-[10px] font-black text-slate-500 uppercase mb-3 block ml-1 tracking-widest">Alíquota de Imposto Padrão (%)</label>
                  <input type="number" step="0.1" className="w-full bg-slate-50 border-2 border-slate-400 shadow-inner rounded-2xl px-6 py-4 font-black text-slate-800 outline-none focus:border-emerald-600" value={financeConfig.taxRate} onChange={e => setFinanceConfig({...financeConfig, taxRate: parseFloat(e.target.value)})} />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'taxas' && (
            <div className="space-y-10">
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-6">
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-500 uppercase block ml-1">Pix / Dinheiro</label>
                  <input type="number" step="0.01" className="w-full bg-slate-50 border-2 border-slate-400 shadow-inner rounded-xl px-4 py-3 font-bold text-center outline-none focus:border-emerald-600" value={financeConfig.cardFees.pix} onChange={e => setFinanceConfig({...financeConfig, cardFees: {...financeConfig.cardFees, pix: parseFloat(e.target.value)}})} />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-500 uppercase block ml-1">Débito</label>
                  <input type="number" step="0.01" className="w-full bg-slate-50 border-2 border-slate-400 shadow-inner rounded-xl px-4 py-3 font-bold text-center outline-none focus:border-emerald-600" value={financeConfig.cardFees.debito} onChange={e => setFinanceConfig({...financeConfig, cardFees: {...financeConfig.cardFees, debito: parseFloat(e.target.value)}})} />
                </div>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(num => (
                  <div key={num} className="space-y-2">
                    <label className="text-[10px] font-black text-slate-500 uppercase block ml-1">Crédito {num}x</label>
                    <input type="number" step="0.01" className="w-full bg-slate-50 border-2 border-slate-400 shadow-inner rounded-xl px-4 py-3 font-bold text-center outline-none focus:border-emerald-600" value={(financeConfig.cardFees as any)[`credit${num}`]} onChange={e => setFinanceConfig({...financeConfig, cardFees: {...financeConfig.cardFees, [`credit${num}`]: parseFloat(e.target.value)}})} />
                  </div>
                ))}
              </div>
              <div className="bg-slate-900 rounded-[2rem] p-8 text-emerald-400 text-[11px] font-bold leading-relaxed border-t-[8px] border-emerald-600 italic">
                Atenção: Estas taxas são utilizadas para calcular o Markup Divisor Ponderado em cada orçamento. O sistema ajusta o preço sugerido automaticamente conforme a modalidade de pagamento escolhida pelo vendedor.
              </div>
            </div>
          )}

          {activeTab === 'empresa' && (
            <div className="space-y-10">
              <div className="flex flex-col md:flex-row gap-10 items-start">
                <div className="w-full md:w-1/3 space-y-4">
                  <label className="text-[10px] font-black text-slate-500 uppercase block ml-1 tracking-widest">Logo da Empresa (PDF)</label>
                  <div className="relative group">
                    <div className="aspect-video bg-slate-100 rounded-3xl border-2 border-dashed border-slate-400 flex items-center justify-center overflow-hidden transition-all group-hover:border-emerald-600">
                      {companyData.logo ? (
                        <img src={companyData.logo} alt="Logo" className="w-full h-full object-contain p-4" />
                      ) : (
                        <div className="text-center p-4">
                          <svg className="w-8 h-8 mx-auto text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                          <span className="text-[8px] font-black uppercase text-slate-400 mt-2 block">Upload PNG/JPG</span>
                        </div>
                      )}
                    </div>
                    <input type="file" accept="image/*" onChange={handleLogoUpload} className="absolute inset-0 opacity-0 cursor-pointer" />
                  </div>
                </div>
                
                <div className="flex-1 space-y-6 w-full">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div>
                      <label className="text-[10px] font-black text-slate-500 uppercase mb-3 block tracking-widest">Razão Social</label>
                      <input className="w-full bg-slate-50 border-2 border-slate-400 shadow-inner rounded-2xl px-6 py-4 font-black text-slate-800 outline-none focus:border-emerald-600" value={companyData.name} onChange={e => setCompanyData({...companyData, name: e.target.value})} />
                    </div>
                    <div>
                      <label className="text-[10px] font-black text-slate-500 uppercase mb-3 block tracking-widest">CNPJ Oficial</label>
                      <input className="w-full bg-slate-50 border-2 border-slate-400 shadow-inner rounded-2xl px-6 py-4 font-black text-slate-800 outline-none focus:border-emerald-600" value={companyData.cnpj} onChange={e => setCompanyData({...companyData, cnpj: e.target.value})} />
                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] font-black text-slate-500 uppercase mb-3 block tracking-widest">Endereço da Unidade</label>
                    <input className="w-full bg-slate-50 border-2 border-slate-400 shadow-inner rounded-2xl px-6 py-4 font-black text-slate-800 outline-none focus:border-emerald-600" value={companyData.address} onChange={e => setCompanyData({...companyData, address: e.target.value})} />
                  </div>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-500 uppercase mb-3 block ml-1 tracking-widest">Política de Vendas (Cláusulas Contratuais)</label>
                <textarea rows={8} className="w-full bg-slate-50 border-2 border-slate-400 shadow-inner rounded-3xl px-8 py-6 font-bold text-xs leading-loose text-slate-600 outline-none focus:border-emerald-600" value={companyData.policy} onChange={e => setCompanyData({...companyData, policy: e.target.value})} />
                <p className="text-[9px] text-slate-400 font-bold uppercase mt-2 italic">Estas cláusulas serão impressas automaticamente no rodapé do PDF de proposta.</p>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="flex justify-end pt-4">
        <button onClick={handleSave} disabled={isSaving || isLoading} className="bg-emerald-600 hover:bg-emerald-500 text-white px-16 py-5 rounded-[2rem] font-black text-xs uppercase tracking-widest shadow-2xl transition-all active:scale-95 flex items-center disabled:opacity-50">
          <svg className="w-4 h-4 mr-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>
          {isSaving ? 'Salvando...' : 'Gravar Alterações Administrativas'}
        </button>
      </div>
    </div>
  );
};

export default FinanceSettings;
