// Renders the Progress Dashboard (home screen). Display-only: every number
// shown here comes from ProgressManager — no stats are computed in this file.

const ProgressView = (() => {
  const MASTERY_LABEL = { new: '新規', learning: '要復習', familiar: '定着中', mastered: 'マスター' };
  const MASTERY_TITLE = { new: 'New', learning: 'Learning', familiar: 'Familiar', mastered: 'Mastered' };

  const MODES = [
    { mode: 'kanji', label: '漢字', title: 'Kanji' },
    { mode: 'word', label: '言葉', title: 'Word' },
    { mode: 'sentence', label: '文章', title: 'Sentence' },
    { mode: 'reverse', label: '逆引き', title: 'Reverse' },
    { mode: 'meaning', label: '字の意味', title: 'Kanji meaning', optional: true },
    { mode: 'wordMeaning', label: '言葉の意味', title: 'Word meaning', optional: true },
    { mode: 'writing', label: '書く', title: 'Writing', optional: true },
  ];

  let els = null;

  function init() {
    els = {
      answered: document.getElementById('progress-answered'),
      correct: document.getElementById('progress-correct'),
      accuracy: document.getElementById('progress-accuracy'),
      recallStat: document.getElementById('progress-recall-stat'),
      recall: document.getElementById('progress-recall'),
      modeBreakdown: document.getElementById('progress-mode-breakdown'),
      history: document.getElementById('progress-history-bar'),
      gradeList: document.getElementById('grade-progress-list'),
    };
  }

  function renderOverall() {
    const stats = ProgressManager.getOverallStats();
    els.answered.textContent = stats.answered;
    els.correct.textContent = stats.correct;
    els.accuracy.textContent = `${stats.accuracy}%`;
    // Recall is self-reported, so it is never folded into the accuracy above.
    els.recallStat.classList.toggle('hidden', stats.recallAnswered === 0);
    els.recall.textContent = `${stats.recallAccuracy}%`;

    els.modeBreakdown.innerHTML = '';
    MODES.forEach(({ mode, label, title, optional }) => {
      const modeStats = ProgressManager.getOverallStatsByMode(mode);
      // The optional modes appear once they have been used.
      if (optional && modeStats.practised === 0) return;
      const row = document.createElement('div');
      row.className = 'progress-mode-row';
      const quiz = optional ? '' : `<span>${modeStats.answered}問</span><span>${modeStats.accuracy}%</span>`;
      const recall = modeStats.recallAnswered === 0 ? ''
        : `<span class="progress-mode-recall" title="Recalled before seeing the answer">思い出し ${modeStats.recallAnswered}問 ${modeStats.recallAccuracy}%</span>`;
      row.innerHTML = `<span class="progress-mode-label" title="${title}">${label}</span>${quiz}${recall}`;
      els.modeBreakdown.appendChild(row);
    });
  }

  // Recent answers as a compact row of dots, oldest to newest (left to right).
  function renderHistory() {
    const history = ProgressManager.getRecentHistory(20);
    els.history.innerHTML = '';
    if (history.length === 0) {
      els.history.classList.add('is-empty');
      return;
    }
    els.history.classList.remove('is-empty');
    history.forEach((isCorrect) => {
      const dot = document.createElement('span');
      dot.className = `history-dot ${isCorrect ? 'correct' : 'wrong'}`;
      els.history.appendChild(dot);
    });
  }

  // One row per grade (in the order given), instead of just the grade the
  // learner last played, so weak grades are visible at a glance. `grades` is
  // [{grade, name}, ...] with `name` resolved by the caller (e.g. "3年生")
  // so this module doesn't need to know about grade-button markup.
  function renderGradeList(mode, grades) {
    els.gradeList.innerHTML = '';
    grades.forEach(({ grade, name }) => {
      const stats = ProgressManager.getGradeStats(mode, grade);
      const percent = ProgressManager.getGradeProgressPercent(mode, grade);
      const status = ProgressManager.getGradeStatus(mode, grade);
      // Quiz accuracy where there is any, else the share recalled.
      const [accuracy, accuracyTitle] = stats.answered > 0
        ? [stats.accuracy, 'Accuracy'] : [stats.recallAccuracy, 'Recalled'];

      const row = document.createElement('div');
      row.className = 'grade-row';
      row.dataset.status = status;
      row.innerHTML = `
        <span class="mastery-dot mastery-${status}" title="${MASTERY_TITLE[status]} / ${MASTERY_LABEL[status]}"></span>
        <span class="grade-row-name">${name}</span>
        <div class="progress-bar"><div class="progress-bar-fill" style="width: ${percent ?? 0}%"></div></div>
        <span class="grade-row-percent">${percent === null ? '—' : `${percent}%`}</span>
        <span class="grade-row-accuracy" title="${accuracyTitle}">${stats.practised > 0 ? `${accuracy}%` : '—'}</span>
        <button type="button" class="grade-row-reset" data-grade="${grade}" aria-label="Reset ${name} progress">&times;</button>
      `;
      els.gradeList.appendChild(row);
    });
  }

  function renderAll(mode, grades) {
    renderOverall();
    renderHistory();
    renderGradeList(mode, grades);
  }

  return { init, renderOverall, renderHistory, renderGradeList, renderAll };
})();
