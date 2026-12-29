/**
 * Mastery Rank / Level System (刷题进度等级制度)
 *
 * Maps a student's completion rate (masteredCount / totalQuestions) in the active course
 * to an 8-tier classical Chinese progression from 0% (一窍不通) to 100% (大道至简).
 */

export const MASTERY_RANKS = [
  {
    level: 0,
    code: 'Lv.0',
    title: '一窍不通',
    minPct: 0,
    rangeLabel: '0%',
    motto: '万事开头难，先攻克第一道真题开启征程',
    tone: 'lv0'
  },
  {
    level: 1,
    code: 'Lv.1',
    title: '初窥门径',
    minPct: 0.0001,
    rangeLabel: '0%–10%',
    motto: '已迈出第一步，开始熟悉常考题型与基本套路',
    tone: 'lv1'
  },
  {
    level: 2,
    code: 'Lv.2',
    title: '略知一二',
    minPct: 10,
    rangeLabel: '10%–25%',
    motto: '掌握基础定解与经典例题，解题初见章法',
    tone: 'lv2'
  },
  {
    level: 3,
    code: 'Lv.3',
    title: '小有成就',
    minPct: 25,
    rangeLabel: '25%–45%',
    motto: '突破四分之一题库，核心高频考点已稳步上手',
    tone: 'lv3'
  },
  {
    level: 4,
    code: 'Lv.4',
    title: '渐入佳境',
    minPct: 45,
    rangeLabel: '45%–65%',
    motto: '进度渐近过半，各章思路串联成网、越刷越顺',
    tone: 'lv4'
  },
  {
    level: 5,
    code: 'Lv.5',
    title: '融会贯通',
    minPct: 65,
    rangeLabel: '65%–85%',
    motto: '贯通全书核心方法，面对综合压轴题亦游刃有余',
    tone: 'lv5'
  },
  {
    level: 6,
    code: 'Lv.6',
    title: '胸有成竹',
    minPct: 85,
    rangeLabel: '85%–99%',
    motto: '历年重难点尽在掌握，距终极满贯仅一步之遥',
    tone: 'lv6'
  },
  {
    level: 7,
    code: 'Lv.7',
    title: '大道至简',
    minPct: 100,
    rangeLabel: '100%',
    motto: '终极境界！本课程历年真题 100% 满贯通关',
    tone: 'lv7'
  }
];

/**
 * Compute current mastery rank tier, exact percentage, and distance to next tier.
 */
export function getMasteryRank(masteredCount, totalQuestions) {
  const total = Math.max(0, Number(totalQuestions) || 0);
  const mastered = Math.max(0, Math.min(total > 0 ? total : Number(masteredCount) || 0, Number(masteredCount) || 0));
  const rawPct = total > 0 ? (mastered / total) * 100 : 0;

  let current = MASTERY_RANKS[0];
  if (total > 0 && mastered >= total) {
    current = MASTERY_RANKS[MASTERY_RANKS.length - 1];
  } else if (mastered > 0) {
    // At least 1 mastered question -> Lv.1 or higher (strictly below Lv.7 unless 100%)
    current = MASTERY_RANKS[1];
    for (let i = 2; i < MASTERY_RANKS.length - 1; i++) {
      if (rawPct >= MASTERY_RANKS[i].minPct) {
        current = MASTERY_RANKS[i];
      }
    }
  }

  const nextRank = current.level < MASTERY_RANKS.length - 1 ? MASTERY_RANKS[current.level + 1] : null;
  let targetMastered = total;
  let remainingToNext = 0;

  if (nextRank && total > 0) {
    if (nextRank.level === 1) {
      targetMastered = 1;
    } else if (nextRank.level === MASTERY_RANKS.length - 1) {
      targetMastered = total;
    } else {
      targetMastered = Math.min(total, Math.max(mastered + 1, Math.ceil((nextRank.minPct / 100) * total)));
    }
    remainingToNext = Math.max(1, targetMastered - mastered);
  }

  let pctDisplay = '0%';
  if (total > 0 && mastered >= total) {
    pctDisplay = '100%';
  } else if (mastered > 0) {
    const floored = Math.floor(rawPct * 10) / 10;
    const clamped = Math.min(99.9, Math.max(0.1, floored));
    pctDisplay = `${Number.isInteger(clamped) && clamped >= 10 ? clamped.toFixed(0) : clamped.toFixed(1)}%`;
  }

  return {
    rank: current,
    nextRank,
    mastered,
    total,
    pct: rawPct,
    pctDisplay,
    remainingToNext,
    targetMastered,
    isMax: !nextRank
  };
}
