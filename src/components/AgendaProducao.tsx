
import React, { useState, useEffect } from 'react';
import Calendar from 'react-calendar';
import 'react-calendar/dist/Calendar.css';
import { ProductionTask } from '../types';
import { DataService, STORAGE_KEYS } from '../services/dataService';
import { format, isSameDay, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';

const AgendaProducao: React.FC = () => {
  const [tasks, setTasks] = useState<ProductionTask[]>([]);
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());

  useEffect(() => {
    const fetchTasks = async () => {
      try {
        const tasksData = await DataService.getCollection<ProductionTask>(STORAGE_KEYS.PRODUCTION);
        setTasks(tasksData || []);
      } catch (error) {
        console.error("Erro ao buscar tarefas para agenda:", error);
      }
    };
    fetchTasks();
  }, []);

  const tasksOnSelectedDate = tasks.filter(task => 
    task.deliveryDate && isSameDay(parseISO(task.deliveryDate), selectedDate)
  );

  const tileContent = ({ date, view }: { date: Date, view: string }) => {
    if (view === 'month') {
      const dayTasks = tasks.filter(task => 
        task.deliveryDate && isSameDay(parseISO(task.deliveryDate), date)
      );
      if (dayTasks.length > 0) {
        return (
          <div className="flex justify-center mt-1">
            <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full shadow-[0_0_4px_rgba(16,185,129,0.6)]"></div>
          </div>
        );
      }
    }
    return null;
  };

  return (
    <div className="flex flex-col h-[calc(100vh-160px)] -mt-6">
      {/* Header */}
      <div className="flex justify-between items-center mb-6 border-l-[12px] border-slate-950 pl-5 shrink-0">
        <div>
          <h3 className="text-2xl font-black text-slate-950 tracking-tighter uppercase italic leading-none">Agenda de Produção</h3>
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-[0.2em] mt-1 italic">Cronograma de Entregas Marmorize</p>
        </div>
      </div>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-8 overflow-hidden">
        {/* Calendar Column */}
        <div className="lg:col-span-7 bg-white p-6 rounded-xl border border-slate-200 shadow-sm overflow-y-auto no-scrollbar">
          <div className="calendar-container">
            <Calendar
              onChange={(value) => setSelectedDate(value as Date)}
              value={selectedDate}
              tileContent={tileContent}
              locale="pt-BR"
              className="w-full border-none font-sans"
            />
          </div>
        </div>

        {/* Details Column */}
        <div className="lg:col-span-5 flex flex-col gap-4 overflow-hidden">
          <div className="bg-slate-950 p-6 rounded-xl text-white shadow-xl shrink-0">
            <p className="text-[10px] font-black text-emerald-400 uppercase tracking-widest italic mb-1">Entregas para o dia</p>
            <h4 className="text-xl font-black uppercase tracking-tight italic">
              {format(selectedDate, "dd 'de' MMMM", { locale: ptBR })}
            </h4>
          </div>

          <div className="flex-1 overflow-y-auto space-y-3 pr-2 no-scrollbar">
            {tasksOnSelectedDate.length > 0 ? (
              tasksOnSelectedDate.map(task => (
                <div key={task.id} className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm hover:border-emerald-500 transition-all group">
                  <div className="flex justify-between items-start mb-2">
                    <span className="text-[8px] font-black text-slate-300 uppercase italic">#{task.quoteId}</span>
                    <span className="text-[8px] font-black text-emerald-600 uppercase italic bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-100">
                      {task.status}
                    </span>
                  </div>
                  <h5 className="font-black text-slate-900 uppercase text-sm tracking-tight mb-1">{task.clientName}</h5>
                  <div className="flex items-center gap-4 mt-3">
                    <div>
                      <p className="text-[7px] font-black text-slate-400 uppercase italic">Vendedor</p>
                      <p className="text-[10px] font-bold text-slate-600 uppercase">{task.sellerName}</p>
                    </div>
                    <div className="ml-auto text-right">
                      <p className="text-[7px] font-black text-slate-400 uppercase italic">Valor</p>
                      <p className="text-xs font-black text-slate-950">
                        {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(task.totalValue || 0)}
                      </p>
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="h-full flex flex-col items-center justify-center border-2 border-dashed border-slate-200 rounded-xl bg-slate-50/50 p-8 text-center">
                <div className="w-12 h-12 bg-slate-100 rounded-full flex items-center justify-center mb-4">
                  <svg className="w-6 h-6 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 00-2 2z" />
                  </svg>
                </div>
                <p className="text-xs font-black text-slate-400 uppercase italic tracking-widest">Nenhuma entrega agendada</p>
              </div>
            )}
          </div>
        </div>
      </div>

      <style>{`
        .calendar-container .react-calendar {
          width: 100%;
          background: white;
          border: none;
          font-family: inherit;
        }
        .calendar-container .react-calendar__navigation button {
          min-width: 44px;
          background: none;
          font-size: 14px;
          font-weight: 900;
          text-transform: uppercase;
          color: #0f172a;
          border-radius: 8px;
          margin-bottom: 10px;
        }
        .calendar-container .react-calendar__navigation button:enabled:hover,
        .calendar-container .react-calendar__navigation button:enabled:focus {
          background-color: #f1f5f9;
        }
        .calendar-container .react-calendar__month-view__weekdays {
          text-align: center;
          text-transform: uppercase;
          font-weight: 900;
          font-size: 10px;
          color: #94a3b8;
          padding-bottom: 10px;
        }
        .calendar-container .react-calendar__month-view__weekdays__weekday abbr {
          text-decoration: none;
        }
        .calendar-container .react-calendar__tile {
          padding: 1.5em 0.5em;
          background: none;
          text-align: center;
          line-height: 16px;
          font-weight: 700;
          font-size: 12px;
          border-radius: 8px;
          transition: all 0.2s;
        }
        .calendar-container .react-calendar__tile:enabled:hover,
        .calendar-container .react-calendar__tile:enabled:focus {
          background-color: #f8fafc;
          color: #0f172a;
        }
        .calendar-container .react-calendar__tile--now {
          background: #f1f5f9;
          color: #0f172a;
          font-weight: 900;
        }
        .calendar-container .react-calendar__tile--active {
          background: #0f172a !important;
          color: white !important;
          box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1);
        }
        .calendar-container .react-calendar__tile--hasActive {
          background: #0f172a;
        }
      `}</style>
    </div>
  );
};

export default AgendaProducao;
