/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ArrowUp, 
  ArrowDown, 
  Calculator, 
  Trash2, 
  Plus, 
  Table as TableIcon, 
  CheckCircle2, 
  AlertCircle, 
  RefreshCcw, 
  ChevronRight, 
  ChevronLeft,
  Settings2,
  FileSpreadsheet
} from 'lucide-react';

type Direction = 'max' | 'min';

interface Criterion {
  name: string;
  direction: Direction;
}

enum AppStep {
  CONFIG = 'config',
  INPUT = 'input',
  RESULTS = 'results'
}

export default function App() {
  const [step, setStep] = useState<AppStep>(AppStep.CONFIG);
  const [numCriteria, setNumCriteria] = useState<number>(3);
  const [numProbes, setNumProbes] = useState<number>(5);
  const [criteria, setCriteria] = useState<Criterion[]>([]);
  const [data, setData] = useState<number[][]>([]);
  const [targetDirection, setTargetDirection] = useState<Direction>('max');
  const [weights, setWeights] = useState<number[]>([]);

  // Initialize data and criteria when moving from config to input
  const startInput = () => {
    const freshCriteria: Criterion[] = Array.from({ length: numCriteria }, (_, i) => ({
      name: `Критерий ${i + 1}`,
      direction: 'max'
    }));
    setCriteria(freshCriteria);
    setWeights(Array.from({ length: numCriteria }, () => 1 / numCriteria));
    
    const freshData: number[][] = Array.from({ length: numProbes }, () => 
      Array.from({ length: numCriteria }, () => 0)
    );
    setData(freshData);
    setStep(AppStep.INPUT);
  };

  const handleDataChange = (probeIndex: number, criterionIndex: number, value: string) => {
    const newData = [...data];
    newData[probeIndex] = [...newData[probeIndex]];
    newData[probeIndex][criterionIndex] = parseFloat(value) || 0;
    setData(newData);
  };

  const toggleDirection = (index: number) => {
    const newCriteria = [...criteria];
    newCriteria[index].direction = newCriteria[index].direction === 'max' ? 'min' : 'max';
    setCriteria(newCriteria);
  };

  const updateCriterionName = (index: number, name: string) => {
    const newCriteria = [...criteria];
    newCriteria[index].name = name;
    setCriteria(newCriteria);
  };

  const calculateResults = useMemo(() => {
    if (step !== AppStep.RESULTS) return { agreement: [], compromise: [], binaryMatrix: [], normalizedData: [] };

    const agreementIndices: number[] = [];
    const compromiseIndices: number[] = [];
    const binaryMatrix: { status: string; better: number; worse: number; rowSum: number }[][] = [];

    // 1. Pareto Dominance Analysis
    data.forEach((row, i) => {
      let isDominated = false;
      const matrixRow: { status: string; better: number; worse: number; rowSum: number }[] = [];
      let currentRowBetterSum = 0;
      
      data.forEach((otherRow, j) => {
        if (i === j) {
          matrixRow.push({ status: 'self', better: 0, worse: 0, rowSum: 0 });
          return;
        }
        
        let betterCount = 0;
        let worseCount = 0;
        
        for (let c = 0; c < criteria.length; c++) {
          const val = row[c];
          const otherVal = otherRow[c];
          const dir = criteria[c].direction;
          
          if (val === otherVal) {
            betterCount += 0.5;
            worseCount += 0.5;
          } else if (dir === 'max') {
            if (val > otherVal) betterCount++;
            if (val < otherVal) worseCount++;
          } else {
            if (val < otherVal) betterCount++;
            if (val > otherVal) worseCount++;
          }
        }
        
        let status = 'incomparable';
        let strictlyBetterInSome = false;
        let strictlyWorseInSome = false;
        for (let c = 0; c < criteria.length; c++) {
          const val = row[c];
          const otherVal = otherRow[c];
          const dir = criteria[c].direction;
          if (dir === 'max') {
            if (otherVal > val) strictlyBetterInSome = true;
            if (otherVal < val) strictlyWorseInSome = true;
          } else {
            if (otherVal < val) strictlyBetterInSome = true;
            if (otherVal > val) strictlyWorseInSome = true;
          }
        }
        if (strictlyBetterInSome && !strictlyWorseInSome) {
          isDominated = true;
        }

        if (betterCount > worseCount) status = 'better';
        if (betterCount < worseCount) status = 'worse';
        if (betterCount === worseCount && betterCount > 0) status = 'equal';
        
        currentRowBetterSum += betterCount;
        matrixRow.push({ status, better: betterCount, worse: worseCount, rowSum: 0 });
      });

      matrixRow.forEach(item => item.rowSum = currentRowBetterSum);
      binaryMatrix.push(matrixRow);

      if (isDominated) {
        agreementIndices.push(i);
      } else {
        compromiseIndices.push(i);
      }
    });

    // 2. Normalization (Only for compromise rows)
    const normalizedData: number[][] = Array.from({ length: compromiseIndices.length }, () => 
      Array.from({ length: criteria.length }, () => 0)
    );

    if (compromiseIndices.length > 0) {
      for (let c = 0; c < criteria.length; c++) {
        let min = data[compromiseIndices[0]][c];
        let max = data[compromiseIndices[0]][c];
        for (let idx = 1; idx < compromiseIndices.length; idx++) {
          const rowIdx = compromiseIndices[idx];
          if (data[rowIdx][c] < min) min = data[rowIdx][c];
          if (data[rowIdx][c] > max) max = data[rowIdx][c];
        }
        
        const range = max - min;
        for (let idx = 0; idx < compromiseIndices.length; idx++) {
          const rowIdx = compromiseIndices[idx];
          normalizedData[idx][c] = range === 0 ? 0 : (data[rowIdx][c] - min) / range;
        }
      }
    }

    return { 
      agreement: agreementIndices, 
      compromise: compromiseIndices, 
      binaryMatrix, 
      normalizedData,
      convolutionTable: compromiseIndices.map((_, idx) => {
        const transformedRow = criteria.map((c, cIdx) => {
          const val = normalizedData[idx][cIdx];
          return c.direction !== targetDirection ? (1 - val) : val;
        });
        const sum = transformedRow.reduce((a, b) => a + b, 0);
        const k02 = transformedRow.reduce((acc, val, cIdx) => acc + (val * (weights[cIdx] || 0)), 0);
        const k03 = transformedRow.reduce((acc, val) => acc * val, 1);
        const minValue = Math.min(...transformedRow);
        const maxValue = Math.max(...transformedRow);
        
        // Distance to Ideal Point (R)
        // If target is max, ideal is [1,1,...1]. If target is min, ideal is [0,0,...0]
        const rDistance = Math.sqrt(transformedRow.reduce((acc, val) => {
          const diff = targetDirection === 'max' ? (1 - val) : val;
          return acc + Math.pow(diff, 2);
        }, 0));

        return { transformedRow, sum, k02, k03, minValue, maxValue, rDistance };
      })
    };
  }, [step, data, criteria, targetDirection, weights]);

  const resetApp = () => {
    setStep(AppStep.CONFIG);
    setNumCriteria(3);
    setNumProbes(5);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans p-4 md:p-8">
      <div className="max-w-6xl mx-auto">
        <header className="mb-10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-indigo-600 p-2 rounded-xl text-white">
              <Calculator size={28} />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-800">OptimaSync</h1>
              <p className="text-sm text-slate-500 font-medium">Многокритериальная оптимизация</p>
            </div>
          </div>
          {step !== AppStep.CONFIG && (
            <button 
              onClick={resetApp}
              className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-600 hover:text-indigo-600 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <RefreshCcw size={16} />
              Начать заново
            </button>
          )}
        </header>

        <AnimatePresence mode="wait">
          {step === AppStep.CONFIG && (
            <motion.div
              key="config"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8 flex flex-col md:flex-row gap-12"
            >
              <div className="flex-1 space-y-8">
                <div>
                  <h2 className="text-xl font-bold mb-2 flex items-center gap-2">
                    <Settings2 size={20} className="text-indigo-600" />
                    Настройка параметров
                  </h2>
                  <p className="text-slate-500 text-sm">Укажите количество критериев и альтернатив для анализа.</p>
                </div>

                <div className="space-y-6">
                  <div className="space-y-3">
                    <label className="text-sm font-semibold text-slate-700">Количество критериев</label>
                    <div className="flex items-center gap-4">
                      <input 
                        type="range" 
                        min="1" 
                        max="10" 
                        value={numCriteria} 
                        onChange={(e) => setNumCriteria(parseInt(e.target.value))}
                        className="flex-1 h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                      />
                      <span className="w-12 h-10 flex items-center justify-center bg-slate-100 rounded-lg font-bold text-indigo-600 border border-slate-200">
                        {numCriteria}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <label className="text-sm font-semibold text-slate-700">Количество проб (вариантов)</label>
                    <div className="flex items-center gap-4">
                      <input 
                        type="range" 
                        min="2" 
                        max="20" 
                        value={numProbes} 
                        onChange={(e) => setNumProbes(parseInt(e.target.value))}
                        className="flex-1 h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                      />
                      <span className="w-12 h-10 flex items-center justify-center bg-slate-100 rounded-lg font-bold text-indigo-600 border border-slate-200">
                        {numProbes}
                      </span>
                    </div>
                  </div>
                </div>

                <button 
                  onClick={startInput}
                  className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-4 rounded-xl shadow-lg shadow-indigo-200 flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
                >
                  Продолжить к вводу данных
                  <ChevronRight size={20} />
                </button>
              </div>

              <div className="hidden lg:block w-72 bg-indigo-50 rounded-2xl p-6 border border-indigo-100">
                <h3 className="font-bold text-indigo-900 mb-4 flex items-center gap-2 text-sm uppercase tracking-wider">
                  <AlertCircle size={16} />
                  Как это работает?
                </h3>
                <ul className="space-y-4 text-sm text-indigo-800 leading-relaxed">
                  <li>
                    <strong className="block">1. Настройка:</strong> Укажите количество параметров.
                  </li>
                  <li>
                    <strong className="block">2. Критерии:</strong> Выберите направление оптимизации (повышение или понижение).
                  </li>
                  <li>
                    <strong className="block">3. Анализ:</strong> Программа найдет оптимальные (компромиссные) варианты.
                  </li>
                </ul>
              </div>
            </motion.div>
          )}

          {step === AppStep.INPUT && (
            <motion.div
              key="input"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-6"
            >
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8 border-b border-slate-100 pb-6">
                  <div>
                    <h2 className="text-xl font-bold mb-1 flex items-center gap-2">
                      <FileSpreadsheet size={20} className="text-indigo-600" />
                      Заполнение таблицы данных
                    </h2>
                    <p className="text-slate-500 text-sm">Введите значения и настройте направления критериев.</p>
                  </div>
                  <div className="flex items-center gap-4">
                     <button 
                      onClick={() => setStep(AppStep.CONFIG)}
                      className="flex items-center gap-2 px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors border border-slate-200"
                    >
                      <ChevronLeft size={18} />
                      Назад
                    </button>
                    <button 
                      onClick={() => setStep(AppStep.RESULTS)}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-6 py-3 rounded-xl shadow-lg shadow-indigo-100 flex items-center gap-2 transition-all"
                    >
                      <Calculator size={18} />
                      Рассчитать
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50">
                        <th className="p-4 border-b border-slate-200 text-xs font-bold text-slate-400 uppercase tracking-wider w-16">#</th>
                        {criteria.map((c, idx) => (
                          <th key={idx} className="p-4 border-b border-slate-200 min-w-[200px]">
                            <div className="flex flex-col gap-3">
                              <input 
                                type="text"
                                value={c.name}
                                onChange={(e) => updateCriterionName(idx, e.target.value)}
                                className="text-sm font-bold bg-transparent border-b border-transparent hover:border-slate-300 focus:border-indigo-500 outline-none transition-colors"
                              />
                              <button 
                                onClick={() => toggleDirection(idx)}
                                className={`flex items-center justify-between px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                  c.direction === 'max' 
                                    ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200' 
                                    : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
                                }`}
                              >
                                {c.direction === 'max' ? (
                                  <>
                                    <span className="flex items-center gap-1.5"><ArrowUp size={14} /> На повышение</span>
                                    <span className="opacity-60">MAX</span>
                                  </>
                                ) : (
                                  <>
                                    <span className="flex items-center gap-1.5"><ArrowDown size={14} /> На понижение</span>
                                    <span className="opacity-60">MIN</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.map((row, probeIdx) => (
                        <tr key={probeIdx} className="hover:bg-indigo-50/30 transition-colors group">
                          <td className="p-4 border-b border-slate-100 text-sm font-mono text-slate-400 group-hover:text-indigo-600 transition-colors">
                            {probeIdx + 1}
                          </td>
                          {row.map((val, critIdx) => (
                            <td key={critIdx} className="p-2 border-b border-slate-100">
                              <input 
                                type="number"
                                step="any"
                                value={val || ''}
                                placeholder="0"
                                onChange={(e) => handleDataChange(probeIdx, critIdx, e.target.value)}
                                className="w-full p-2.5 bg-white border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all font-medium"
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </motion.div>
          )}

          {step === AppStep.RESULTS && (
            <motion.div
              key="results"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="space-y-10"
            >
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-1 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
                  <div>
                    <h3 className="text-lg font-bold mb-1">Итоговый анализ</h3>
                    <p className="text-sm text-slate-500">Результаты распределения по зонам.</p>
                  </div>
                  
                  <div className="space-y-4">
                    <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-100">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-emerald-700 font-bold text-sm uppercase">Компромисс</span>
                        <div className="bg-emerald-200 text-emerald-800 text-xs px-2 py-0.5 rounded-full font-bold">
                          {calculateResults.compromise.length}
                        </div>
                      </div>
                      <p className="text-xs text-emerald-600 leading-tight">
                        Парето-оптимальные варианты. Ни один другой вариант не превосходит их по всем критериям сразу.
                      </p>
                    </div>

                    <div className="p-4 rounded-xl bg-amber-50 border border-amber-100">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-amber-700 font-bold text-sm uppercase">Согласие</span>
                        <div className="bg-amber-200 text-amber-800 text-xs px-2 py-0.5 rounded-full font-bold">
                          {calculateResults.agreement.length}
                        </div>
                      </div>
                      <p className="text-xs text-amber-600 leading-tight">
                        Доминируемые варианты. Существует хотя бы один вариант, который лучше данного по всем параметрам.
                      </p>
                    </div>
                  </div>

                  <button 
                    onClick={() => setStep(AppStep.INPUT)}
                    className="w-full flex items-center justify-center gap-2 py-3 border border-slate-200 text-slate-600 font-bold rounded-xl hover:bg-slate-50 transition-colors"
                  >
                    <TableIcon size={18} />
                    Изменить данные
                  </button>
                </div>

                <div className="lg:col-span-2 space-y-8">
                  <section className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                    <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                      <h3 className="font-bold flex items-center gap-2">
                        <CheckCircle2 className="text-emerald-500" size={20} />
                        Новая таблица (Без строк согласия)
                      </h3>
                      <span className="text-xs font-bold text-slate-400">ТОЛЬКО ПАРЕТО</span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-50">
                          <tr>
                            <th className="p-4 border-b border-slate-200 text-xs font-bold text-slate-400 uppercase w-16">ID</th>
                            {criteria.map((c, i) => (
                              <th key={i} className="p-4 border-b border-slate-200 text-xs font-bold text-slate-600 uppercase">
                                {c.name}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {calculateResults.compromise.length > 0 ? (
                            calculateResults.compromise.map((probeIdx) => (
                              <tr key={probeIdx} className="hover:bg-emerald-50/30 transition-colors">
                                <td className="p-4 border-b border-slate-100 font-mono text-xs font-bold text-emerald-600 bg-emerald-50/50">
                                  {probeIdx + 1}
                                </td>
                                {data[probeIdx].map((val, cIdx) => (
                                  <td key={cIdx} className="p-4 border-b border-slate-100 text-sm font-medium text-slate-700">
                                    {val}
                                  </td>
                                ))}
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={criteria.length + 1} className="p-12 text-center text-slate-400 italic text-sm">
                                Оптимальные варианты не найдены (что странно для математики)
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                    <div className="p-6 border-b border-slate-100">
                      <h3 className="font-bold flex items-center gap-2">
                        <FileSpreadsheet className="text-indigo-600" size={20} />
                        Исходная таблица с разметкой
                      </h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-50">
                          <tr>
                            <th className="p-4 border-b border-slate-200 text-xs font-bold text-slate-400 uppercase w-16">ID</th>
                            <th className="p-4 border-b border-slate-200 text-xs font-bold text-slate-600 uppercase">Статус</th>
                            {criteria.map((c, i) => (
                              <th key={i} className="p-4 border-b border-slate-200 text-xs font-bold text-slate-400 uppercase">
                                {c.name}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {data.map((row, probeIdx) => {
                            const isCompromise = calculateResults.compromise.includes(probeIdx);
                            return (
                              <tr key={probeIdx} className={`transition-colors ${isCompromise ? 'bg-emerald-50/20' : 'opacity-60'}`}>
                                <td className="p-4 border-b border-slate-100 font-mono text-xs font-bold text-slate-400">
                                  {probeIdx + 1}
                                </td>
                                <td className="p-4 border-b border-slate-100">
                                  {isCompromise ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold uppercase ring-1 ring-emerald-200">
                                      Компромисс
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-[10px] font-bold uppercase ring-1 ring-amber-200">
                                      Согласие
                                    </span>
                                  )}
                                </td>
                                {row.map((val, cIdx) => (
                                  <td key={cIdx} className="p-4 border-b border-slate-100 text-sm font-medium text-slate-600">
                                    {val}
                                  </td>
                                ))}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                    <div className="p-6 border-b border-slate-100">
                      <h3 className="font-bold flex items-center gap-2">
                        <Calculator className="text-indigo-600" size={20} />
                        Таблица нормирования
                      </h3>
                      <p className="text-xs text-slate-500 mt-1">Приведение к безразмерной величине по формуле (Ki-Kimin)/(Kimax-Kimin).</p>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-50">
                          <tr>
                            <th className="p-4 border-b border-slate-200 text-xs font-bold text-slate-400 uppercase w-16">ID</th>
                            {criteria.map((c, i) => (
                              <th key={i} className="p-4 border-b border-slate-200 text-xs font-bold text-slate-400 uppercase">
                                {c.name}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {calculateResults.normalizedData.map((row, probeIdx) => {
                            const originalId = calculateResults.compromise[probeIdx] + 1;
                            return (
                              <tr key={probeIdx} className="hover:bg-slate-50 transition-colors">
                                <td className="p-4 border-b border-slate-100 font-mono text-xs font-bold text-slate-400">
                                  {originalId}
                                </td>
                                {row.map((val, cIdx) => (
                                  <td key={cIdx} className="p-4 border-b border-slate-100 text-sm font-medium text-slate-600">
                                    {val.toFixed(4)}
                                  </td>
                                ))}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                    <div className="p-6 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div>
                        <h3 className="font-bold flex items-center gap-2">
                          <Calculator className="text-indigo-600" size={20} />
                          Обобщенный критерий (Свертка)
                        </h3>
                        <p className="text-xs text-slate-500 mt-1">Аддитивная свертка нормированных локальных критериев.</p>
                      </div>
                      
                      <div className="flex bg-slate-100 p-1 rounded-xl">
                        <button 
                          onClick={() => setTargetDirection('max')}
                          className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-2 ${
                            targetDirection === 'max' 
                              ? 'bg-white text-indigo-600 shadow-sm' 
                              : 'text-slate-500 hover:text-slate-700'
                          }`}
                        >
                          <ArrowUp size={14} /> На максимум
                        </button>
                        <button 
                          onClick={() => setTargetDirection('min')}
                          className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-2 ${
                            targetDirection === 'min' 
                              ? 'bg-white text-indigo-600 shadow-sm' 
                              : 'text-slate-500 hover:text-slate-700'
                          }`}
                        >
                          <ArrowDown size={14} /> На минимум
                        </button>
                      </div>
                    </div>
                    
                    <div className="p-4 bg-indigo-50/30 border-b border-slate-100 text-[10px] text-indigo-700 font-medium flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="flex items-center gap-2">
                        <AlertCircle size={12} className="inline mr-1" />
                        Если направление локального критерия не совпадает с целевым, используется (1 - Ki_norm)
                      </div>
                      <div className={`px-2 py-1 rounded-md text-[11px] font-bold ${Math.abs(weights.reduce((a, b) => a + b, 0) - 1) < 0.001 ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                        Сумма весов (Σλ): {weights.reduce((a, b) => a + b, 0).toFixed(4)} {Math.abs(weights.reduce((a, b) => a + b, 0) - 1) >= 0.001 && '≠ 1'}
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-50">
                          <tr>
                            <th className="p-4 border-b border-slate-200 text-xs font-bold text-slate-400 uppercase w-16">ID</th>
                            {criteria.map((c, i) => (
                              <th key={i} className="p-4 border-b border-slate-200 min-w-[120px]">
                                <div className="space-y-2">
                                  <div className="text-[10px] font-bold text-slate-400 uppercase truncate" title={c.name}>{c.name}</div>
                                  <div className="flex flex-col gap-1">
                                    <span className="text-[8px] font-bold text-slate-500 bg-slate-100 px-1 py-0.5 rounded inline-block w-fit">
                                      {c.direction !== targetDirection ? '(1 - K)' : 'K'}
                                    </span>
                                    <div className="flex items-center gap-2">
                                      <span className="text-[10px] font-bold text-indigo-600">λ:</span>
                                      <input 
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        max="1"
                                        value={weights[i] || 0}
                                        onChange={(e) => {
                                          const newWeights = [...weights];
                                          newWeights[i] = parseFloat(e.target.value) || 0;
                                          setWeights(newWeights);
                                        }}
                                        className="w-full p-1 bg-white border border-slate-200 rounded text-[11px] outline-none focus:border-indigo-400 transition-colors"
                                      />
                                    </div>
                                  </div>
                                </div>
                              </th>
                            ))}
                            <th className="p-4 border-b border-slate-200 text-[10px] font-bold text-slate-400 uppercase">Свертка</th>
                            <th className="p-4 border-b border-slate-200 text-[10px] font-bold text-indigo-700 uppercase bg-indigo-50/50">K02 (Weighted)</th>
                            <th className="p-4 border-b border-slate-200 text-[10px] font-bold text-teal-700 uppercase bg-teal-50/50">K03 (Product)</th>
                            <th className="p-4 border-b border-slate-200 text-[10px] font-bold text-orange-700 uppercase bg-orange-50/50">
                              {targetDirection === 'max' ? 'maxmin' : 'minmax'}
                            </th>
                            <th className="p-4 border-b border-slate-200 text-[10px] font-bold text-rose-700 uppercase bg-rose-50/50">R (Distance)</th>
                            <th className="p-4 border-b border-slate-200 text-[10px] font-bold text-slate-400 uppercase text-right italic">Выбор</th>
                          </tr>
                        </thead>
                        <tbody>
                          {calculateResults.convolutionTable.map((item, idx) => {
                            const originalId = calculateResults.compromise[idx] + 1;
                            const allSums = calculateResults.convolutionTable.map(t => t.sum);
                            const allK02 = calculateResults.convolutionTable.map(t => t.k02);
                            const allK03 = calculateResults.convolutionTable.map(t => t.k03);

                            const allMins = calculateResults.convolutionTable.map(t => t.minValue);
                            const allMaxs = calculateResults.convolutionTable.map(t => t.maxValue);
                            const allDistances = calculateResults.convolutionTable.map(t => t.rDistance);
                            
                            const isBestConvolution = targetDirection === 'max' 
                              ? item.sum === Math.max(...allSums)
                              : item.sum === Math.min(...allSums);
                            
                            const isBestK02 = targetDirection === 'max'
                              ? item.k02 === Math.max(...allK02)
                              : item.k02 === Math.min(...allK02);

                            const isBestK03 = targetDirection === 'max'
                              ? item.k03 === Math.max(...allK03)
                              : item.k03 === Math.min(...allK03);

                            const isBestMinMax = targetDirection === 'max'
                              ? item.minValue === Math.max(...allMins) // maxmin
                              : item.maxValue === Math.min(...allMaxs); // minmax

                            const isBestDistance = item.rDistance === Math.min(...allDistances);

                            return (
                              <tr key={idx} className={`hover:bg-indigo-50/50 transition-colors ${isBestK02 || isBestDistance ? 'bg-indigo-50/80 font-semibold' : ''}`}>
                                <td className="p-4 border-b border-slate-100 font-mono text-xs font-bold text-slate-400">
                                  {originalId}
                                </td>
                                {item.transformedRow.map((val, cIdx) => (
                                  <td key={cIdx} className="p-4 border-b border-slate-100 text-sm text-slate-500">
                                    {val.toFixed(4)}
                                  </td>
                                ))}
                                <td className="p-4 border-b border-slate-100 text-sm text-slate-700 opacity-60">
                                  {item.sum.toFixed(4)}
                                </td>
                                <td className="p-4 border-b border-slate-100 text-sm font-bold text-indigo-700 bg-indigo-50/20">
                                  {item.k02.toFixed(4)}
                                </td>
                                <td className="p-4 border-b border-slate-100 text-sm font-bold text-teal-700 bg-teal-50/20">
                                  {item.k03.toFixed(4)}
                                </td>
                                <td className="p-4 border-b border-slate-100 text-sm font-bold text-orange-700 bg-orange-50/20">
                                  {(targetDirection === 'max' ? item.minValue : item.maxValue).toFixed(4)}
                                </td>
                                <td className="p-4 border-b border-slate-100 text-sm font-bold text-rose-700 bg-rose-50/20">
                                  {item.rDistance.toFixed(4)}
                                </td>
                                <td className="p-4 border-b border-slate-100 text-right space-y-1">
                                  {isBestK02 && (
                                    <div className="flex justify-end">
                                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-indigo-600 text-white text-[10px] font-bold uppercase shadow-sm whitespace-nowrap">
                                        K02: {targetDirection === 'max' ? 'Max' : 'Min'}
                                      </span>
                                    </div>
                                  )}
                                  {isBestK03 && (
                                    <div className="flex justify-end">
                                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-teal-600 text-white text-[10px] font-bold uppercase shadow-sm whitespace-nowrap">
                                        K03: {targetDirection === 'max' ? 'Max' : 'Min'}
                                      </span>
                                    </div>
                                  )}
                                  {isBestMinMax && (
                                    <div className="flex justify-end">
                                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-orange-600 text-white text-[10px] font-bold uppercase shadow-sm whitespace-nowrap">
                                        {targetDirection === 'max' ? 'maxmin' : 'minmax'}
                                      </span>
                                    </div>
                                  )}
                                  {isBestDistance && (
                                    <div className="flex justify-end">
                                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-rose-600 text-white text-[10px] font-bold uppercase shadow-sm whitespace-nowrap">
                                        R: Minimum
                                      </span>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                    <div className="p-6 border-b border-slate-100">
                      <h3 className="font-bold flex items-center gap-2">
                        <Calculator className="text-indigo-600" size={20} />
                        Матрица бинарных отношений (лучше:хуже)
                      </h3>
                      <p className="text-xs text-slate-500 mt-1">Отношение строки (ID слева) к столбцу (ID сверху). Указано количество критериев.</p>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-center border-collapse border-separate border-spacing-0">
                        <thead className="bg-slate-50">
                          <tr>
                            <th className="p-4 border-b border-slate-200 text-xs font-bold text-slate-400 uppercase w-16 sticky left-0 bg-slate-50 z-10">ID</th>
                            {data.map((_, i) => (
                              <th key={i} className="p-4 border-b border-slate-200 text-xs font-bold text-slate-600 uppercase min-w-[80px]">
                                {i + 1}
                              </th>
                            ))}
                            <th className="p-4 border-b border-slate-200 text-xs font-bold text-indigo-600 uppercase w-20 sticky right-0 bg-slate-50 z-10 border-l border-slate-200 shadow-[-4px_0_6px_-4px_rgba(0,0,0,0.1)]">Сумма</th>
                          </tr>
                        </thead>
                        <tbody>
                          {calculateResults.binaryMatrix.map((row, i) => (
                            <tr key={i} className="hover:bg-slate-50 transition-colors">
                              <td className="p-4 border-b border-slate-100 font-mono text-xs font-bold text-slate-600 bg-slate-50/50 sticky left-0 z-10 border-r border-slate-200">
                                {i + 1}
                              </td>
                              {row.map((cell, j) => (
                                <td 
                                  key={j} 
                                  className={`p-4 border-b border-slate-100 text-xs transition-all ${
                                    cell.status === 'self' ? 'bg-slate-100/50 opacity-30 text-slate-400' :
                                    cell.status === 'better' ? 'bg-emerald-50/50 text-emerald-700 font-bold' :
                                    cell.status === 'worse' ? 'bg-rose-50/50 text-rose-700' :
                                    'text-slate-500'
                                  }`}
                                >
                                  {cell.status === 'self' ? '-' : (
                                    <div className="flex flex-col items-center gap-0.5">
                                      <span className="font-mono">{cell.better === Math.floor(cell.better) ? cell.better : cell.better.toFixed(1)}:{cell.worse === Math.floor(cell.worse) ? cell.worse : cell.worse.toFixed(1)}</span>
                                      <span className="text-[8px] uppercase tracking-tighter opacity-70">
                                        {cell.status === 'better' ? 'Лучше' :
                                         cell.status === 'worse' ? 'Хуже' :
                                         cell.status === 'equal' ? 'Равны' : 'Несравн.'}
                                      </span>
                                    </div>
                                  )}
                                </td>
                              ))}
                              <td className="p-4 border-b border-slate-100 font-mono text-sm font-bold text-indigo-700 bg-indigo-50/50 sticky right-0 z-10 border-l border-slate-200 shadow-[-4px_0_6px_-4px_rgba(0,0,0,0.1)]">
                                {row[0].rowSum % 1 === 0 ? row[0].rowSum : row[0].rowSum.toFixed(1)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="p-4 bg-slate-50 border-t border-slate-100 flex flex-wrap gap-4 text-[10px] font-bold text-slate-500 uppercase">
                      <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-emerald-500" /> Доминирует</div>
                      <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-rose-500" /> Доминируется</div>
                      <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-slate-400" /> Несравнимы</div>
                    </div>
                  </section>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        
        <footer className="mt-20 pt-8 border-t border-slate-200 text-center pb-12">
          <p className="text-slate-400 text-xs font-medium">
            &copy; 2026 OptimaSync MCDA Tool. Построено для аналитиков и инженеров.
          </p>
        </footer>
      </div>
    </div>
  );
}
