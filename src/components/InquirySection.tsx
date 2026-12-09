import React, { useState, useMemo } from 'react';
import { TrialResult, InquiryQuestion, Language } from '../types';
import {
  getInquiryQuestions,
  validateEvidence,
  EvidenceValidation,
  evaluateReactantsAnswer,
  ReactantsEvaluation,
  evaluateTemperatureAnswer,
  TemperatureExplanationEvaluation,
} from '../utils/rustModel';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Award,
  Sparkles,
  Layers,
  ChevronRight,
  BookOpen,
  Atom,
  Thermometer,
} from 'lucide-react';
import { translations } from '../utils/translations';

interface InquirySectionProps {
  trials: TrialResult[];
  selectedTrialIds: string[];
  requiredTrialsCount?: number;
  lang?: Language;
}

export const InquirySection: React.FC<InquirySectionProps> = ({
  trials,
  selectedTrialIds,
  requiredTrialsCount = 2,
  lang = 'en',
}: InquirySectionProps) => {
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [selectedOptionId, setSelectedOptionId] = useState<string>('');
  const [reactantsConditions, setReactantsConditions] = useState<string>('');
  const [reactantsExplanation, setReactantsExplanation] = useState<string>('');
  const [temperatureExplanation, setTemperatureExplanation] = useState<string>('');
  const [collisionTheoryExplanation, setCollisionTheoryExplanation] = useState<string>('');

  const [submissionResult, setSubmissionResult] = useState<{
    submitted: boolean;
    isOverallCorrect: boolean;
    claimIsCorrect: boolean;
    evidenceIsValid: boolean;
    explanation: string;
    validation: EvidenceValidation;
    reactantsEvaluation?: ReactantsEvaluation;
    temperatureEvaluation?: TemperatureExplanationEvaluation;
  } | null>(null);

  const [overrideUnlock, setOverrideUnlock] = useState(false);

  const t = translations[lang];
  const isZh = lang === 'zh';
  const questions: InquiryQuestion[] = useMemo(() => {
    const order = ['q1_reactants', 'q2_temp_rate', 'q3_ph', 'q4_temp'];
    const raw = getInquiryQuestions(lang);
    return [...raw].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  }, [lang]);
  const question: InquiryQuestion = questions[currentQuestionIndex] || questions[0];
  const selectedTrials = trials.filter((tr) => selectedTrialIds.includes(tr.id));
  const isUnlocked = trials.length >= requiredTrialsCount || overrideUnlock;

  const triggerConfetti = () => {
    import('canvas-confetti')
      .then((module) => {
        const confettiFunc = module.default || module;
        if (typeof confettiFunc === 'function') {
          confettiFunc({
            particleCount: 80,
            spread: 70,
            origin: { y: 0.7 },
          });
        }
      })
      .catch(() => {
        // ignore if confetti fails in sandboxed iframe contexts
      });
  };

  const handleSelectOption = (optionId: string) => {
    setSelectedOptionId(optionId);
    if (submissionResult?.submitted) {
      setSubmissionResult(null);
    }
  };

  const handleSwitchQuestion = (idx: number) => {
    setCurrentQuestionIndex(idx);
    setSelectedOptionId('');
    setSubmissionResult(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // Q3: Essential Conditions & Reactants (Open Response)
    if (question.questionType === 'reactants-input') {
      if (!reactantsConditions.trim() || !reactantsExplanation.trim()) return;

      const reactantsEval = evaluateReactantsAnswer(reactantsConditions, reactantsExplanation, lang);
      const validation = validateEvidence(question, selectedTrials, undefined, lang);
      const claimIsCorrect = reactantsEval.isOverallCorrect;
      const evidenceIsValid = validation.isValid;
      const isOverallCorrect = claimIsCorrect && evidenceIsValid;

      if (isOverallCorrect) {
        triggerConfetti();
      }

      setSubmissionResult({
        submitted: true,
        isOverallCorrect,
        claimIsCorrect,
        evidenceIsValid,
        explanation: reactantsEval.feedback,
        validation,
        reactantsEvaluation: reactantsEval,
      });
      return;
    }

    // Q4: Temperature Explanation (No collision theory)
    if (question.questionType === 'temperature-explanation' || question.questionType === 'claim-with-collision-theory') {
      const explText = (temperatureExplanation || collisionTheoryExplanation).trim();
      if (!selectedOptionId || !explText) return;

      const chosenOption = question.options?.find((opt) => opt.id === selectedOptionId);
      const chosenClaimCorrect = chosenOption ? chosenOption.isCorrect : false;
      const tempEval = evaluateTemperatureAnswer(explText, lang);
      const validation = validateEvidence(question, selectedTrials, selectedOptionId, lang);

      const claimIsCorrect = chosenClaimCorrect && tempEval.isValid;
      const evidenceIsValid = validation.isValid;
      const isOverallCorrect = claimIsCorrect && evidenceIsValid;

      let explanation = '';
      if (!chosenClaimCorrect) {
        explanation = chosenOption?.explanation || (isZh ? '所選結論不正確。' : 'The chosen temperature claim is inaccurate.');
      } else if (!tempEval.isValid) {
        explanation = tempEval.feedback;
      } else if (!evidenceIsValid) {
        explanation = isZh
          ? '你的結論與解釋非常準確！但科學探究需要從上方「實驗結果記錄表」中選取合適的實驗數據作為支持證據 (佐證)。'
          : 'Your claim and explanation are scientifically accurate! However, scientific method requires your claim to be substantiated with proper experimental trial rows selected from the Results Table.';
      } else {
        explanation = tempEval.feedback;
        triggerConfetti();
      }

      setSubmissionResult({
        submitted: true,
        isOverallCorrect,
        claimIsCorrect,
        evidenceIsValid,
        explanation,
        validation,
        temperatureEvaluation: tempEval,
      });
      return;
    }

    // Standard Multiple-Choice (Q1 & Q2)
    if (!selectedOptionId) return;

    const validation = validateEvidence(question, selectedTrials, selectedOptionId, lang);
    const chosenOption = question.options?.find((opt) => opt.id === selectedOptionId);
    const claimIsCorrect = chosenOption ? chosenOption.isCorrect : false;
    const evidenceIsValid = validation.isValid;
    const isOverallCorrect = claimIsCorrect && evidenceIsValid;

    let explanation = '';
    if (isOverallCorrect) {
      explanation = chosenOption?.explanation || (isZh ? '結論已成功被實驗數據驗證。' : 'Hypothesis successfully validated.');
      triggerConfetti();
    } else if (claimIsCorrect && !evidenceIsValid) {
      explanation = isZh
        ? '你的科學結論是正確的！然而，科學方法要求結論必須由嚴謹的對照實驗數據予以證實。請檢視下方的證據準則，並在結果記錄表中勾選適當的實驗數據。'
        : 'Your scientific claim is accurate! However, scientific method requires your claim to be substantiated with proper controlled experimental trials. Please review the evidence criteria below and select the appropriate trial rows from the Results Table.';
    } else {
      explanation = chosenOption?.explanation || (isZh ? '所選結論不符合科學事實。' : 'The selected claim is scientifically inaccurate.');
    }

    setSubmissionResult({
      submitted: true,
      isOverallCorrect,
      claimIsCorrect,
      evidenceIsValid,
      explanation,
      validation,
    });
  };

  const handleNextQuestion = () => {
    if (currentQuestionIndex < questions.length - 1) {
      setCurrentQuestionIndex((prev) => prev + 1);
      setSelectedOptionId('');
      setSubmissionResult(null);
    }
  };

  const isSubmitDisabled =
    question.questionType === 'reactants-input'
      ? !reactantsConditions.trim() || !reactantsExplanation.trim()
      : question.questionType === 'temperature-explanation' || question.questionType === 'claim-with-collision-theory'
      ? !selectedOptionId || !(temperatureExplanation || collisionTheoryExplanation).trim()
      : !selectedOptionId;

  return (
    <div
      id="inquiry-card"
      className="bg-white/95 dark:bg-slate-900/90 rounded-2xl p-6 shadow-sm dark:shadow-xl border border-slate-200 dark:border-slate-800 backdrop-blur-sm flex flex-col gap-6 transition-colors"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {t.inquiryHeader}
            </h2>
            <span className="bg-cyan-50 dark:bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 text-xs font-semibold px-2.5 py-0.5 rounded-full border border-cyan-200 dark:border-cyan-500/20">
              {isZh ? 'HKDSE 探究學習模組' : 'HKDSE Inquiry'}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl leading-relaxed">
            {t.inquirySubtitle}
          </p>
        </div>

        {/* Question Selector Tabs */}
        {isUnlocked && (
          <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-950 p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
            {questions.map((q, idx) => {
              const isActive = currentQuestionIndex === idx;
              return (
                <button
                  key={q.id}
                  id={`btn-question-tab-${idx}`}
                  type="button"
                  title={q.title}
                  onClick={() => handleSwitchQuestion(idx)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-cyan-600 dark:bg-cyan-500 text-white dark:text-slate-950 shadow-sm dark:shadow-md shadow-cyan-500/20'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-white dark:hover:bg-slate-800/60'
                  }`}
                >
                  {isZh ? `問題 ${idx + 1}` : `Q${idx + 1}`}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Lock screen if fewer than required trials */}
      {!isUnlocked ? (
        <div className="p-8 text-center bg-slate-50 dark:bg-slate-950/70 rounded-2xl border border-slate-200 dark:border-slate-800/80 flex flex-col items-center justify-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="max-w-md space-y-1">
            <h3 className="font-bold text-slate-900 dark:text-slate-100 text-base">
              {t.lockedNotice(requiredTrialsCount)}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              {t.lockedRemainingNotice(Math.max(1, requiredTrialsCount - trials.length))}
            </p>
          </div>

          {/* Progress bar */}
          <div className="w-full max-w-xs bg-slate-200 dark:bg-slate-800 rounded-full h-2 overflow-hidden border border-slate-300 dark:border-slate-700">
            <div
              className="bg-amber-500 h-full rounded-full transition-all duration-500"
              style={{
                width: `${Math.min(100, (trials.length / requiredTrialsCount) * 100)}%`,
              }}
            />
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => setOverrideUnlock(true)}
              className="text-xs text-amber-700 dark:text-amber-400 hover:text-amber-800 dark:hover:text-amber-300 underline font-medium transition-colors cursor-pointer"
            >
              {t.teacherUnlockBtn}
            </button>
          </div>
        </div>
      ) : (
        /* Unlocked Inquiry Question Form */
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Question Prompt */}
          <div
            id="question-prompt-box"
            className="bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 p-4 rounded-xl space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold tracking-wider text-cyan-700 dark:text-cyan-400 uppercase">
                  {t.questionOf(currentQuestionIndex + 1, questions.length)}
                </span>
                <span className="text-slate-400 dark:text-slate-600">•</span>
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {question.title}
                </span>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                {isZh ? `需要 ≥ ${question.minEvidenceRows} 組實驗數據` : `Requires ≥ ${question.minEvidenceRows} Evidence Rows`}
              </span>
            </div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 leading-snug">
              {question.prompt}
            </h3>
          </div>

          {/* QUESTION TYPE 1: Reactants & Essential Conditions (Open Written Input) */}
          {question.questionType === 'reactants-input' && (
            <div className="space-y-4 bg-slate-50 dark:bg-slate-950/60 p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800">
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wide mb-1.5 flex items-center gap-1.5">
                  <Atom className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                  {isZh
                    ? '1. 根據你的實驗數據，鐵發生銹蝕需要甚麼必要條件 / 反應物？'
                    : '1. Based on your trials, what are the essential condition(s) required for rusting?'}
                </label>
                <input
                  type="text"
                  id="input-reactants-conditions"
                  value={reactantsConditions}
                  onChange={(e) => {
                    setReactantsConditions(e.target.value);
                    if (submissionResult?.submitted) setSubmissionResult(null);
                  }}
                  placeholder={isZh ? '例如：氧氣 (空氣) 與水' : 'e.g., Oxygen and Water'}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 dark:focus:border-cyan-400 focus:ring-1 focus:ring-cyan-500 dark:focus:ring-cyan-400 transition-all font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wide mb-1.5 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                  {isZh
                    ? '2. 簡略解釋為何這些條件對鐵的銹蝕反應是不可或缺的：'
                    : '2. Explain briefly why these conditions are essential for the rusting reaction:'}
                </label>
                <textarea
                  id="textarea-reactants-explanation"
                  rows={3}
                  value={reactantsExplanation}
                  onChange={(e) => {
                    setReactantsExplanation(e.target.value);
                    if (submissionResult?.submitted) setSubmissionResult(null);
                  }}
                  placeholder={
                    isZh
                      ? '請簡略解釋為何兩者皆為不可或缺...'
                      : 'Briefly explain why both conditions are essential...'
                  }
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 dark:focus:border-cyan-400 focus:ring-1 focus:ring-cyan-500 dark:focus:ring-cyan-400 transition-all leading-relaxed"
                />
              </div>
            </div>
          )}

          {/* QUESTION TYPE 2: Temperature Explanation Section (No Collision Theory) */}
          {(question.questionType === 'temperature-explanation' || question.questionType === 'claim-with-collision-theory') && (
            <div className="space-y-4">
              <div className="space-y-2.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
                  {isZh ? '選取你的科學結論：' : 'Select Your Scientific Claim:'}
                </label>
                <div className="space-y-2">
                  {question.options?.map((option) => {
                    const isSelected = selectedOptionId === option.id;
                    return (
                      <label
                        key={option.id}
                        id={`option-${option.id}`}
                        onClick={() => handleSelectOption(option.id)}
                        className={`flex items-start gap-3.5 p-3.5 rounded-xl border cursor-pointer transition-all ${
                          isSelected
                            ? 'bg-cyan-50 dark:bg-cyan-950/40 border-cyan-500 dark:border-cyan-400 ring-1 ring-cyan-500/30 dark:ring-cyan-400/40 text-slate-900 dark:text-slate-100'
                            : 'bg-slate-50 dark:bg-slate-950/50 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900'
                        }`}
                      >
                        <input
                          type="radio"
                          name="inquiry-option"
                          value={option.id}
                          checked={isSelected}
                          onChange={() => handleSelectOption(option.id)}
                          className="mt-0.5 w-4 h-4 text-cyan-600 dark:text-cyan-500 focus:ring-cyan-500 dark:focus:ring-cyan-400 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer"
                        />
                        <span className="text-sm font-medium leading-relaxed">
                          {option.text}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Temperature Explanation Section */}
              <div className="space-y-2 bg-slate-50 dark:bg-slate-950/60 p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wide flex items-center gap-1.5">
                    <Thermometer className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    {isZh ? '簡略解釋你的結論：' : 'Briefly explain your conclusion:'}
                  </label>
                </div>
                <textarea
                  id="textarea-temperature-explanation"
                  rows={3}
                  value={temperatureExplanation || collisionTheoryExplanation}
                  onChange={(e) => {
                    setTemperatureExplanation(e.target.value);
                    setCollisionTheoryExplanation(e.target.value);
                    if (submissionResult?.submitted) setSubmissionResult(null);
                  }}
                  placeholder={
                    isZh
                      ? '請輸入原理解釋...'
                      : 'Briefly explain your conclusion...'
                  }
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 dark:focus:border-cyan-400 focus:ring-1 focus:ring-cyan-500 dark:focus:ring-cyan-400 transition-all leading-relaxed"
                />
              </div>
            </div>
          )}

          {/* QUESTION TYPE 3: Standard Multiple-Choice (Q1 & Q2) */}
          {(!question.questionType || question.questionType === 'multiple-choice') && (
            <div className="space-y-2.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
                {isZh ? '選取你的科學結論：' : 'Select Your Scientific Claim:'}
              </label>
              <div className="space-y-2">
                {question.options?.map((option) => {
                  const isSelected = selectedOptionId === option.id;
                  return (
                    <label
                      key={option.id}
                      id={`option-${option.id}`}
                      onClick={() => handleSelectOption(option.id)}
                      className={`flex items-start gap-3.5 p-3.5 rounded-xl border cursor-pointer transition-all ${
                        isSelected
                          ? 'bg-cyan-50 dark:bg-cyan-950/40 border-cyan-500 dark:border-cyan-400 ring-1 ring-cyan-500/30 dark:ring-cyan-400/40 text-slate-900 dark:text-slate-100'
                          : 'bg-slate-50 dark:bg-slate-950/50 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900'
                      }`}
                    >
                      <input
                        type="radio"
                        name="inquiry-option"
                        value={option.id}
                        checked={isSelected}
                        onChange={() => handleSelectOption(option.id)}
                        className="mt-0.5 w-4 h-4 text-cyan-600 dark:text-cyan-500 focus:ring-cyan-500 dark:focus:ring-cyan-400 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer"
                      />
                      <span className="text-sm font-medium leading-relaxed">
                        {option.text}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Supporting Evidence Selection Indicator */}
          <div
            id="supporting-evidence-box"
            className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                  {t.selectedEvidenceTitle}
                </span>
              </div>
              <span
                className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                  selectedTrials.length >= question.minEvidenceRows
                    ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                    : 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
                }`}
              >
                {isZh
                  ? `已選取 ${selectedTrials.length} 組 (最少需 ${question.minEvidenceRows} 組)`
                  : `${selectedTrials.length} of ${question.minEvidenceRows} minimum rows selected`}
              </span>
            </div>

            {selectedTrials.length === 0 ? (
              <div className="p-3 bg-amber-50 dark:bg-slate-900 rounded-lg border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  <strong>{isZh ? '缺少佐證：' : 'Evidence Required:'}</strong>{' '}
                  {isZh
                    ? '請前往上方「實驗結果記錄表」勾選支持你論述的實驗次數。'
                    : 'Please go to the Results Table above and check the boxes for the trials that support your claim.'}
                </span>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                  {isZh
                    ? `引用自 ${selectedTrials.length} 次實驗數據：`
                    : `Citing data from ${selectedTrials.length} experimental trial(s):`}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {selectedTrials.map((tr) => (
                    <div
                      key={tr.id}
                      className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs flex flex-col gap-0.5 shadow-xs"
                    >
                      <div className="flex items-center justify-between font-bold text-slate-800 dark:text-slate-200">
                        <span className="font-mono tabular-nums">
                          {isZh ? `實驗 #${tr.trialNumber}` : `Trial #${tr.trialNumber}`}
                        </span>
                        <span className="text-cyan-700 dark:text-cyan-400 font-semibold font-mono tabular-nums">
                          {tr.results.rustRate} mg/day
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        {tr.config.temperature}°C • pH {tr.config.pH} • {isZh ? (tr.config.oxygen === 'Present' ? '含氧' : '無氧') : `O₂: ${tr.config.oxygen}`}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Submission Button */}
          <div className="flex items-center gap-3">
            <button
              id="btn-submit-inquiry"
              type="submit"
              disabled={isSubmitDisabled}
              className={`py-3 px-6 rounded-xl font-bold text-sm flex items-center gap-2 transition-all cursor-pointer ${
                isSubmitDisabled
                  ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed border border-slate-300 dark:border-slate-700'
                  : 'bg-gradient-to-r from-cyan-600 to-blue-600 dark:from-cyan-400 dark:to-cyan-500 hover:from-cyan-500 hover:to-blue-500 dark:hover:from-cyan-300 dark:hover:to-cyan-400 text-white dark:text-slate-950 shadow-lg shadow-cyan-500/20 active:scale-[0.99]'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{t.submitClaimBtn}</span>
            </button>

            {currentQuestionIndex < questions.length - 1 && submissionResult?.isOverallCorrect && (
              <button
                type="button"
                onClick={handleNextQuestion}
                className="py-3 px-5 rounded-xl font-bold text-sm bg-emerald-600 dark:bg-emerald-500 hover:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 shadow-lg shadow-emerald-500/20 flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <span>{isZh ? '下一題' : 'Next Question'}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Evaluation / Feedback Report */}
          {submissionResult && submissionResult.submitted && (
            <div
              id="inquiry-feedback-card"
              className={`p-5 rounded-2xl border transition-all ${
                submissionResult.isOverallCorrect
                  ? 'bg-emerald-50/70 dark:bg-slate-950 border-emerald-300 dark:border-emerald-500/50 text-emerald-900 dark:text-emerald-200 shadow-sm dark:shadow-lg shadow-emerald-500/10'
                  : submissionResult.claimIsCorrect && !submissionResult.evidenceIsValid
                  ? 'bg-amber-50/70 dark:bg-slate-950 border-amber-300 dark:border-amber-500/50 text-amber-900 dark:text-amber-200 shadow-sm dark:shadow-lg shadow-amber-500/10'
                  : 'bg-rose-50/70 dark:bg-slate-950 border-rose-300 dark:border-rose-500/50 text-rose-900 dark:text-rose-200 shadow-sm dark:shadow-lg shadow-rose-500/10'
              }`}
            >
              <div className="flex items-start gap-3">
                {submissionResult.isOverallCorrect ? (
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : submissionResult.claimIsCorrect && !submissionResult.evidenceIsValid ? (
                  <AlertTriangle className="w-6 h-6 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-6 h-6 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                )}

                <div className="space-y-3 flex-1">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <h4 className="font-bold text-base text-slate-900 dark:text-slate-100">
                        {isZh
                          ? submissionResult.isOverallCorrect
                            ? '結論正確且有充分實驗佐證支持！'
                            : submissionResult.claimIsCorrect && !submissionResult.evidenceIsValid
                            ? '科學結論正確，但所選實驗佐證不足或未控制好變量'
                            : '科學論述需要修改完善'
                          : submissionResult.isOverallCorrect
                          ? 'Hypothesis Confirmed & Supported by Evidence!'
                          : submissionResult.claimIsCorrect && !submissionResult.evidenceIsValid
                          ? 'Scientific Claim is Correct, but Supporting Evidence is Incomplete'
                          : 'Scientific Explanation Requires Revision'}
                      </h4>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      {submissionResult.explanation}
                    </p>
                  </div>

                  {/* CER Breakdown */}
                  <div className="bg-white/95 dark:bg-slate-900/90 rounded-xl p-3.5 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2 gap-2 flex-wrap">
                      <div className="font-bold text-cyan-700 dark:text-cyan-400 uppercase tracking-wider text-[10px]">
                        {isZh ? '科學 CER 探究架構評估 (主張 - 證據 - 推理)' : 'Scientific CER Evaluation'}
                      </div>
                      <div className="flex items-center gap-2 text-[10px]">
                        <span
                          className={`px-2 py-0.5 rounded font-semibold border ${
                            submissionResult.claimIsCorrect
                              ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/40'
                              : 'bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/40'
                          }`}
                        >
                          {isZh ? '主張 / 解釋：' : 'Claim / Explanation: '}{' '}
                          {submissionResult.claimIsCorrect ? (isZh ? '正確' : 'Valid') : (isZh ? '需修改' : 'Needs Work')}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-semibold border ${
                            submissionResult.evidenceIsValid
                              ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/40'
                              : 'bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/40'
                          }`}
                        >
                          {isZh ? '實驗佐證：' : 'Evidence: '}{' '}
                          {submissionResult.evidenceIsValid ? (isZh ? '充分' : 'Supported') : (isZh ? '不足' : 'Insufficient')}
                        </span>
                      </div>
                    </div>

                    {/* Claim Details for Q3 Reactants */}
                    {question.questionType === 'reactants-input' && (
                      <div className="space-y-1.5 text-slate-800 dark:text-slate-200">
                        <div className="flex items-start gap-2">
                          <strong className="text-cyan-700 dark:text-cyan-400 shrink-0">{isZh ? '提出的必要條件：' : 'Identified Conditions:'}</strong>
                          <span>{reactantsConditions || (isZh ? '未填寫' : 'None provided')}</span>
                        </div>
                        <div className="flex items-start gap-2">
                          <strong className="text-cyan-700 dark:text-cyan-400 shrink-0">{isZh ? '你的原理解釋：' : 'Your Explanation:'}</strong>
                          <span className="italic text-slate-600 dark:text-slate-300">{reactantsExplanation}</span>
                        </div>
                        {submissionResult.reactantsEvaluation && (
                          <div className="flex items-center gap-2 pt-1 flex-wrap">
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              {isZh ? '已偵測反應物條件：' : 'Detected Reactants:'}
                            </span>
                            {submissionResult.reactantsEvaluation.detectedConditions.map((c) => (
                              <span
                                key={c}
                                className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 text-[10px] font-mono"
                              >
                                ✓ {c}
                              </span>
                            ))}
                            {submissionResult.reactantsEvaluation.missingConditions.map((c) => (
                              <span
                                key={c}
                                className="px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 text-[10px] font-mono"
                              >
                                ✗ {isZh ? '缺漏：' : 'Missing: '}{c}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Claim Details for Q4 Temperature Explanation */}
                    {(question.questionType === 'temperature-explanation' || question.questionType === 'claim-with-collision-theory') && (
                      <div className="space-y-1.5 text-slate-800 dark:text-slate-200">
                        <div className="flex items-start gap-2">
                          <strong className="text-cyan-700 dark:text-cyan-400 shrink-0">{isZh ? '主張：' : 'Claim:'}</strong>
                          <span>
                            {question.options?.find((o) => o.id === selectedOptionId)?.text}
                          </span>
                        </div>
                        <div className="flex items-start gap-2">
                          <strong className="text-cyan-700 dark:text-cyan-400 shrink-0">{isZh ? '原理解釋：' : 'Explanation:'}</strong>
                          <span className="italic text-slate-600 dark:text-slate-300">{temperatureExplanation || collisionTheoryExplanation}</span>
                        </div>
                        {submissionResult.temperatureEvaluation && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px]">
                            <span className="font-semibold text-slate-500 dark:text-slate-400">
                              {isZh ? '關鍵要點：' : 'Key Criteria:'}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded border ${
                                submissionResult.temperatureEvaluation.mentionsTemperatureIncrease
                                  ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {submissionResult.temperatureEvaluation.mentionsTemperatureIncrease ? '✓' : '○'} {isZh ? '溫度升高' : 'Temperature Increases'}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded border ${
                                submissionResult.temperatureEvaluation.mentionsMassIncrease
                                  ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {submissionResult.temperatureEvaluation.mentionsMassIncrease ? '✓' : '○'} {isZh ? '質量增加較大' : 'Mass Increase is Greater'}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded border ${
                                submissionResult.temperatureEvaluation.mentionsMoreSeriousRusting
                                  ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {submissionResult.temperatureEvaluation.mentionsMoreSeriousRusting ? '✓' : '○'} {isZh ? '銹蝕變得更加嚴重' : 'Rusting Becomes More Serious'}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Claim Details for Q1 & Q2 */}
                    {(!question.questionType || question.questionType === 'multiple-choice') && (
                      <div className="flex items-start gap-2">
                        <strong className="text-cyan-700 dark:text-cyan-400 shrink-0">{isZh ? '主張：' : 'Claim:'}</strong>
                        <span className="text-slate-800 dark:text-slate-200">
                          {question.options?.find((o) => o.id === selectedOptionId)?.text}
                        </span>
                      </div>
                    )}

                    {/* Evidence Rows */}
                    <div className="flex items-start gap-2">
                      <strong className="text-cyan-700 dark:text-cyan-400 shrink-0">{isZh ? '佐證數據：' : 'Evidence:'}</strong>
                      <div className="text-slate-800 dark:text-slate-200 space-y-1.5 flex-1">
                        {submissionResult.validation.comparisonDetails.length > 0 ? (
                          submissionResult.validation.comparisonDetails.map((detail, idx) => (
                            <div
                              key={idx}
                              className="font-mono text-[11px] bg-slate-100 dark:bg-slate-950 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                            >
                              {detail}
                            </div>
                          ))
                        ) : (
                          <span className="italic text-rose-600 dark:text-rose-400">
                            {isZh ? '未選取任何實驗數據作為佐證。' : 'No trial rows selected as evidence.'}
                          </span>
                        )}
                        <p
                          className={`text-[11px] font-medium mt-1 ${
                            submissionResult.evidenceIsValid ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {submissionResult.validation.message}
                        </p>
                      </div>
                    </div>

                    {/* Scientific Reasoning Model Answer */}
                    {submissionResult.isOverallCorrect && (
                      <div className="border-t border-slate-200 dark:border-slate-800 pt-2.5 space-y-1.5">
                        <strong className="text-cyan-700 dark:text-cyan-400 block">
                          {isZh ? '科學標準答案與原理解析：' : 'Scientific Model Answer & Reasoning:'}
                        </strong>
                        {question.id === 'q1_reactants' || question.questionType === 'reactants-input' ? (
                          <p className="text-slate-700 dark:text-slate-300 leading-relaxed text-xs">
                            {isZh ? (
                              <>
                                氧氣與水是鐵發生電化學銹蝕氧化還原反應的必要化學反應物：
                                <br />
                                <span className="font-mono text-cyan-800 dark:text-cyan-300 font-semibold inline-block my-1 bg-cyan-50 dark:bg-slate-950 px-2 py-0.5 rounded border border-cyan-200 dark:border-cyan-500/20">
                                  4Fe(s) + 3O₂(g) + 2nH₂O(l) ➔ 2Fe₂O₃·nH₂O(s) (鐵銹)
                                </span>
                                <br />
                                鐵在金屬表面失去電子生成 Fe²⁺(aq)；而溶解氧和水接收電子生成 OH⁻(aq)。兩者結合為 Fe(OH)₂，再進一步氧化為 Fe(OH)₃ 並轉化為鐵銹。兩者若欠缺其一，電化學反應即刻停止，無法生成鐵銹。
                              </>
                            ) : (
                              <>
                                Oxygen and water are the mandatory chemical reactants in the electrochemical rusting redox reaction:
                                <br />
                                <span className="font-mono text-cyan-800 dark:text-cyan-300 font-semibold inline-block my-1 bg-cyan-50 dark:bg-slate-950 px-2 py-0.5 rounded border border-cyan-200 dark:border-cyan-500/20">
                                  4 Fe (s) + 3 O₂ (g) + 2n H₂O (l) → 2 Fe₂O₃·nH₂O (Rust)
                                </span>
                                <br />
                                Iron is oxidized at anode sites (Fe → Fe²⁺ + 2e⁻), while dissolved oxygen molecules are reduced in water at cathode sites (O₂ + 2H₂O + 4e⁻ → 4OH⁻). If either oxygen or water is absent, electron flow stops and rust cannot form.
                              </>
                            )}
                          </p>
                        ) : question.id === 'q2_temp_rate' ? (
                          <p className="text-slate-700 dark:text-slate-300 leading-relaxed text-xs">
                            {isZh ? (
                              <>
                                在水和氧氣存在下，提高溫度會加快鐵氧化反應的速率。實驗數據顯示，當溫度由 25°C 升高至 45°C 時，鐵的銹蝕速率顯著加快。
                              </>
                            ) : (
                              <>
                                In the presence of water and oxygen, increasing the temperature speeds up the oxidation reaction of iron. Experimental data demonstrates that raising temperature from 25°C to 45°C significantly increases the rusting rate.
                              </>
                            )}
                          </p>
                        ) : question.id === 'q3_ph' || question.variableFocus === 'pH' ? (
                          <p className="text-slate-700 dark:text-slate-300 leading-relaxed text-xs">
                            {isZh ? (
                              <>
                                酸性溶液 (pH 3) 提供高濃度氫離子 (H⁺)，加速陰極還原反應並阻止鐵表面形成保護膜，使銹蝕速率大幅上升；相反，鹼性溶液 (pH 12) 促使鐵表面形成不溶性氫氧化物鈍化保護層，強烈抑制銹蝕。
                              </>
                            ) : (
                              <>
                                Acidic conditions (pH 3) provide abundant hydrogen ions (H⁺) that accelerate cathodic reduction and prevent protective oxide passivation, significantly accelerating rusting. In contrast, alkaline conditions (pH 12) induce an insoluble hydroxide passivation film that strongly inhibits corrosion.
                              </>
                            )}
                          </p>
                        ) : (
                          <p className="text-slate-700 dark:text-slate-300 leading-relaxed text-xs">
                            {isZh ? (
                              <>
                                當溫度升高時，生成鐵銹的質量增加較大，因為銹蝕變得更加嚴重。在相同實驗時間內，較高溫度下的金屬鐵被氧化成更多水合氧化鐵(III)。
                              </>
                            ) : (
                              <>
                                When the temperature increases, the mass increase is greater as the rusting becomes more serious. Over the same duration, metallic iron is oxidized into more hydrated iron(III) oxide at higher temperatures.
                              </>
                            )}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </form>
      )}
    </div>
  );
};
