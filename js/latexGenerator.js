/**
 * XeLaTeX (.tex) generator faithfully reproducing the exact layout of
 * "中国海洋大学全日制本科课程期末考试试卷 (2023秋季学期数学物理方程期末考试A)"
 * with optional blue-text reference answers (`showAnswers: true`),
 * full support for English foreign-partner courses (Haide College),
 * fenced R/Stan code blocks, Markdown tables, and automatic end-of-paper Appendices!
 */

export const CN_NUMERALS = [
  '零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '二十一', '二十二', '二十三', '二十四', '二十五', '二十六', '二十七', '二十八', '二十九', '三十'
];

export const BAYES_DISTRIBUTION_TABLE_MD = `| Distribution | PMF / PDF | Support | Expectation | Variance |
| --- | --- | --- | --- | --- |
| $\\text{Binomial}(n, p)$ | $\\binom{n}{x}p^x(1-p)^{n-x}$ | $x = 0,1,\\dots,n$ | $np$ | $np(1-p)$ |
| $\\text{Negative Binomial}(r, p)$ | $\\binom{x+r-1}{x}p^r(1-p)^x$ | $x = 0,1,2,\\dots$ | $\\frac{r(1-p)}{p}$ | $\\frac{r(1-p)}{p^2}$ |
| $\\text{Geometric}(p)$ | $p(1-p)^{x-1}$ | $x = 1,2,\\dots$ | $\\frac{1}{p}$ | $\\frac{1-p}{p^2}$ |
| $\\text{Poisson}(\\lambda)$ | $\\frac{e^{-\\lambda}\\lambda^x}{x!}$ | $x = 0,1,2,\\dots$ | $\\lambda$ | $\\lambda$ |
| $\\text{Uniform}(a, b)$ | $\\frac{1}{b-a}$ | $a < x < b$ | $\\frac{a+b}{2}$ | $\\frac{(b-a)^2}{12}$ |
| $\\text{Pareto}(m, \\alpha)$ | $\\frac{\\alpha m^\\alpha}{x^{\\alpha+1}}$ | $x \\ge m$ | $\\frac{\\alpha m}{\\alpha-1}\\ (\\alpha>1)$ | $\\frac{\\alpha m^2}{(\\alpha-1)^2(\\alpha-2)}\\ (\\alpha>2)$ |
| $\\text{Exponential}(\\lambda)$ | $\\lambda e^{-\\lambda x}$ | $x > 0$ | $\\frac{1}{\\lambda}$ | $\\frac{1}{\\lambda^2}$ |
| $\\text{Gamma}(\\alpha, \\beta)$ (shape–rate) | $\\frac{\\beta^\\alpha}{\\Gamma(\\alpha)}x^{\\alpha-1}e^{-\\beta x}$ | $x > 0$ | $\\frac{\\alpha}{\\beta}$ | $\\frac{\\alpha}{\\beta^2}$ |
| $\\text{Inv-Gamma}(\\alpha, \\beta)$ | $\\frac{\\beta^\\alpha}{\\Gamma(\\alpha)}x^{-\\alpha-1}e^{-\\beta/x}$ | $x > 0$ | $\\frac{\\beta}{\\alpha-1}\\ (\\alpha>1)$ | $\\frac{\\beta^2}{(\\alpha-1)^2(\\alpha-2)}\\ (\\alpha>2)$ |
| $\\text{Normal}(\\mu, \\sigma^2)$ | $\\frac{1}{\\sqrt{2\\pi\\sigma^2}}\\exp\\left(-\\frac{(x-\\mu)^2}{2\\sigma^2}\\right)$ | $x \\in \\mathbb{R}$ | $\\mu$ | $\\sigma^2$ |
| $\\text{Beta}(\\alpha, \\beta)$ | $\\frac{1}{B(\\alpha,\\beta)}x^{\\alpha-1}(1-x)^{\\beta-1}$ | $0 < x < 1$ | $\\frac{\\alpha}{\\alpha+\\beta}$ | $\\frac{\\alpha\\beta}{(\\alpha+\\beta)^2(\\alpha+\\beta+1)}$ |`;

export function toChineseNumber(n) {
  if (n >= 0 && n < CN_NUMERALS.length) return CN_NUMERALS[n];
  return String(n);
}

export function stripChineseParenthetical(label) {
  return String(label || '').replace(/\s*[（(][^）)]*[\u4e00-\u9fa5][^）)]*[）)]\s*/g, '').trim() || label;
}

/**
 * Format section header:
 * - Chinese courses (2023A style): "一、简答题（共 3 题，每题 3 分，共 9 分）"
 * - English courses (Haide style): "Section 1. Posterior & Prior Derivation (2 questions, 15 / 17 marks, total 32 marks)"
 */
export function formatSectionHeading(sectionIdx, typeName, items, examLanguage = 'zh') {
  const count = items.length;
  const scores = items.map(it => Number(it.score) || 0);
  const total = scores.reduce((a, b) => a + b, 0);
  const allEqual = scores.length > 0 && scores.every(s => s === scores[0]);

  if (examLanguage === 'en') {
    const cleanType = stripChineseParenthetical(typeName);
    const qWord = count === 1 ? 'question' : 'questions';
    const perText = allEqual ? `${scores[0]} marks each` : `${scores.join(' / ')} marks`;
    return `Section ${sectionIdx + 1}. ${cleanType} (${count} ${qWord}, ${perText}, total ${total} marks)`;
  }

  const cnIdx = toChineseNumber(sectionIdx + 1);
  const perText = allEqual
    ? `每题 ${scores[0]} 分`
    : `每题 ${scores.join('、')} 分`;
  return `${cnIdx}、${typeName}（共 ${count} 题，${perText}，共 ${total} 分）`;
}

/**
 * Collect unique appendices referenced by questions in order of appearance,
 * assigning letters A, B, C... so they can be referenced in the exam body
 * and printed cleanly at the end of the paper.
 */
export function collectExamAppendices(sections, { includeBayesDistTable = false } = {}) {
  const byKey = new Map();
  const list = [];

  const getLetter = idx => String.fromCharCode(65 + idx); // A, B, C...

  sections.forEach(sec => {
    sec.items.forEach(item => {
      const app = item.question?.appendix;
      if (app && app.key) {
        if (!byKey.has(app.key)) {
          const letter = getLetter(list.length);
          const entry = { letter, ...app };
          byKey.set(app.key, entry);
          list.push(entry);
        }
      }
    });
  });

  if (includeBayesDistTable) {
    const letter = getLetter(list.length);
    list.push({
      letter,
      key: '__bayes_distribution_table__',
      title_en: 'Table of Common Probability Distributions',
      title_zh: '常用概率分布参考表',
      content_en: BAYES_DISTRIBUTION_TABLE_MD,
      content_zh: BAYES_DISTRIBUTION_TABLE_MD,
      figures: []
    });
  }

  return { list, byKey };
}

function escPlain(s) {
  return String(s || '')
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([%#&_{}])/g, '\\$1')
    .replace(/\^/g, '\\textasciicircum{}')
    .replace(/~/g, '\\textasciitilde{}');
}

function convertMarkdownTablesToLatex(text, cellFormatter) {
  const lines = text.split('\n');
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const next = lines[i + 1];
    const isTable =
      line &&
      line.includes('|') &&
      next &&
      /^\s*\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(next);

    if (isTable) {
      const parseRow = r =>
        r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
      const headers = parseRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        rows.push(parseRow(lines[i]));
        i++;
      }
      const colSpec = '|' + headers.map(() => 'l|').join('');
      const headerRow = headers.map(h => `\\textbf{${cellFormatter(h)}}`).join(' & ') + ' \\\\ \\hline';
      const bodyRows = rows
        .map(row => headers.map((_, ci) => cellFormatter(row[ci] ?? '')).join(' & ') + ' \\\\ \\hline')
        .join('\n');
      out.push(
        `\n\\begin{center}\n\\renewcommand{\\arraystretch}{1.35}\n\\small\n\\begin{tabular}{${colSpec}}\n\\hline\n${headerRow}\n${bodyRows}\n\\end{tabular}\n\\end{center}\n`
      );
    } else {
      out.push(line);
      i++;
    }
  }
  return out.join('\n');
}

function formatInlineLatexSegment(segment) {
  const BOLD_OPEN = '\uE000BOLD_OPEN\uE001';
  const BOLD_CLOSE = '\uE000BOLD_CLOSE\uE001';

  // Protect inline `code` spans before splitting $...$ math
  const inlineCodes = [];
  let prepped = String(segment || '').replace(/`([^`\n]+)`/g, (_, code) => {
    const idx = inlineCodes.length;
    inlineCodes.push(`\\texttt{${escPlain(code)}}`);
    return `\uE002ICODE_${idx}\uE003`;
  });

  prepped = prepped.replace(/\*\*([^\n]+?)\*\*/g, `${BOLD_OPEN}$1${BOLD_CLOSE}`);

  const tokenRegex = /(\$\$[\s\S]*?\$\$|\$(?!\$)[\s\S]*?\$)/g;
  const parts = prepped.split(tokenRegex);

  let res = parts.map((part, idx) => {
    if (idx % 2 === 1) {
      if (part.startsWith('$$') && part.endsWith('$$')) {
        const inner = part.slice(2, -2).trim();
        return `\n\\[\n${inner}\n\\]\n`;
      }
      return part;
    } else {
      const lines = part.split('\n').map(l => {
        const hm = l.match(/^#{3,4}\s+(.+)$/);
        if (hm) {
          let h = escPlain(hm[1]).replaceAll(BOLD_OPEN, '\\textbf{').replaceAll(BOLD_CLOSE, '}');
          return `\\medskip\\noindent\\textbf{${h}}\\par`;
        }
        return escPlain(l).replaceAll(BOLD_OPEN, '\\textbf{').replaceAll(BOLD_CLOSE, '}');
      });
      return lines.join('\n\n');
    }
  }).join('');

  res = res.replace(/\uE002ICODE_(\d+)\uE003/g, (_, idx) => inlineCodes[Number(idx)] || '');
  return res;
}

/**
 * Escape plain text, fenced code blocks, inline code, and markdown tables outside math regions for XeLaTeX.
 */
export function prepareLatexBody(text) {
  if (!text) return '';
  const normalized = String(text).replace(/\r\n/g, '\n').trim();

  // Step 1: Extract fenced code blocks first so R `$` syntax never triggers math mode
  const codeBlocks = [];
  const masked = normalized.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, _lang, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push(`\n{\\small\\begin{verbatim}\n${code.replace(/\n$/, '')}\n\\end{verbatim}}\n`);
    return `\n\uE004CBLOCK_${idx}\uE005\n`;
  });

  const chunks = masked.split(/(\uE004CBLOCK_\d+\uE005)/g);
  return chunks
    .map(chunk => {
      if (!chunk) return '';
      const m = chunk.match(/^\uE004CBLOCK_(\d+)\uE005$/);
      if (m) return codeBlocks[Number(m[1])] || '';
      const trimmed = chunk.trim();
      if (!trimmed) return '';
      // Convert tables before inline formatting (keep cell formatting simple & math-safe)
      const tablePlaceholders = [];
      const withPlaceholders = convertMarkdownTablesToLatex(trimmed, cell =>
        formatInlineLatexSegment(cell).replace(/\n+/g, ' ')
      ).replace(/\\begin\{center\}[\s\S]*?\\end\{center\}/g, tbl => {
        const idx = tablePlaceholders.length;
        tablePlaceholders.push(tbl);
        return `\n\uE006TBL_${idx}\uE007\n`;
      });
      return withPlaceholders
        .split(/(\uE006TBL_\d+\uE007)/g)
        .map(sub => {
          const tm = sub.match(/^\uE006TBL_(\d+)\uE007$/);
          if (tm) return tablePlaceholders[Number(tm[1])] || '';
          return formatInlineLatexSegment(sub);
        })
        .join('\n');
    })
    .join('\n');
}

/**
 * Build complete standalone XeLaTeX document replicating 2023A exam PDF.
 * @param {object} config - Exam header metadata (may include examLanguage: 'zh'|'en', courseId)
 * @param {Array} sections - Array of { typeName, items: [{ question, score }] }
 * @param {boolean} showAnswers - Whether to include blue-colored reference answers
 * @returns {string} Complete .tex source code
 */
export function generateXeLaTeX(config, sections, showAnswers = false) {
  const examLanguage = config.examLanguage || 'zh';
  const isEn = examLanguage === 'en';
  const title = escPlain(config.title || '中国海洋大学全日制本科课程期末考试模拟试卷（一）');
  const year = escPlain(config.year || '2026');
  const semester = escPlain(config.semester || (isEn ? '春' : '秋'));
  const subject = escPlain(config.subject || '数学物理方程');
  const college = escPlain(config.college || '海德学院');
  const paperType = escPlain(config.paperType || '模拟（一）');
  const author = escPlain(config.author || '方钟波');
  const reviewer = escPlain(config.reviewer || '');
  const stationery = escPlain(config.stationery || '无');

  const ansSubText = isEn ? 'Reference Solutions' : '参考答案与解析';
  const answerSubtitleLine = showAnswers && config.answerBadge !== false
    ? `\\\\[4pt]{\\zihao{4}\\heiti\\color{answerblue}${ansSubText}}`
    : '';
  const ansPrefixLabel = isEn ? '[Solution]' : '【参考答案】';

  const reviewerField = reviewer
    ? `\\underline{\\hspace{0.8em}${reviewer}\\hspace{0.8em}}`
    : `\\underline{\\hspace{3.0cm}}`;

  const { list: appendices, byKey: appendixByKey } = collectExamAppendices(sections, {
    includeBayesDistTable: config.courseId === 'bayes_test'
  });

  const bodyLines = [];
  sections.forEach((sec, sIdx) => {
    const heading = escPlain(formatSectionHeading(sIdx, sec.typeName, sec.items, examLanguage));
    bodyLines.push(`\\examsection{${heading}}`);
    sec.items.forEach((item, qIdx) => {
      let stemTex = prepareLatexBody(item.question.stem).trim();
      const app = item.question.appendix;
      if (app && app.key && appendixByKey.has(app.key)) {
        const entry = appendixByKey.get(app.key);
        stemTex += `\n\n\\textit{(See Appendix ${entry.letter} at the end of this examination paper.)}`;
      }
      const stemFigs = (item.question.figures || []).filter(f => f.role === 'stem');
      if (stemFigs.length) {
        const capList = stemFigs.map(f => escPlain(f.caption_en || f.caption_zh || 'Figure')).join('; ');
        stemTex += `\n\n\\textit{[Figure attached in web PDF preview: ${capList}]}`;
      }
      const scoreTag = isEn
        ? `[${item.score} marks]\\hspace{0.4em}`
        : (item.showItemScore ? `（${item.score}分）` : '');
      bodyLines.push(`\\begin{examitem}{${qIdx + 1}.}${scoreTag}${stemTex}\\end{examitem}`);

      if (showAnswers) {
        let ansTex = prepareLatexBody(item.question.answer).trim();
        if (item.question.answer_note) {
          ansTex += `\n\n{\\small\\itshape ${prepareLatexBody(item.question.answer_note).trim()}}`;
        }
        bodyLines.push(`\\begin{examanswer}\n${ansTex}\n\\end{examanswer}`);
      } else {
        const gap = sec.typeName === '简答题' ? '4pt' : '10pt';
        bodyLines.push(`\\vspace{${gap}}`);
      }
    });
  });

  // Appendices at the very end of the exam paper
  if (appendices.length > 0) {
    bodyLines.push('\\newpage');
    appendices.forEach((app, idx) => {
      if (idx > 0) bodyLines.push('\\vspace{12pt}');
      const cleanTitle = String(app.title_en || app.title_zh || '').replace(/^Appendix\s*[A-Z]?\s*[:：]\s*/i, '').trim();
      const appTitle = escPlain(`Appendix ${app.letter}: ${cleanTitle}`);
      bodyLines.push(`\\examsection{${appTitle}}`);
      const appBody = prepareLatexBody(app.content_en || app.content_zh || '').trim();
      if (appBody) bodyLines.push(appBody);
      if (Array.isArray(app.figures) && app.figures.length) {
        const figNotes = app.figures
          .map(f => escPlain(f.caption_en || f.caption_zh || 'Appendix Figure'))
          .join('; ');
        bodyLines.push(`\\textit{[Appendix figures included in web PDF export: ${figNotes}]}`);
      }
    });
  }

  const totalQ = sections.reduce((sum, s) => sum + (s.items?.length || 0), 0);
  const enColCount = Math.max(4, Math.min(8, totalQ || 4));
  const scoreTableTex = isEn
    ? `\\begin{tabular}{|>{\\centering\\arraybackslash}m{1.8cm}|*{${enColCount}}{>{\\centering\\arraybackslash}m{1.2cm}|}>{\\centering\\arraybackslash}m{1.4cm}|}
    \\hline
    Question & ${Array.from({ length: enColCount }, (_, i) => String(i + 1)).join(' & ')} & Total \\\\
    \\hline
    Score & ${Array.from({ length: enColCount }, () => '').join(' & ')} & \\\\
    \\hline
  \\end{tabular}`
    : `\\begin{tabular}{|>{\\centering\\arraybackslash}m{1.35cm}|*{8}{>{\\centering\\arraybackslash}m{0.92cm}|}>{\\centering\\arraybackslash}m{1.2cm}|}
    \\hline
    题号 & 一 & 二 & 三 & 四 & 五 & 六 & 七 & 八 & 总分 \\\\
    \\hline
    得分 & & & & & & & & & \\\\
    \\hline
  \\end{tabular}`;

  return `% !TEX program = xelatex
% 由「海德学院数学专业课程历年真题库与智能组卷系统」自动生成
% 请使用 XeLaTeX 编译两次以获得准确的总页数和装订线位置（在 Overleaf 中请将编译器设为 XeLaTeX）
\\documentclass[UTF8, a4paper, zihao=5, fontset=fandol]{ctexart}
\\usepackage{amsmath, amssymb, amsfonts}
\\usepackage{geometry}
\\usepackage{fancyhdr}
\\usepackage{lastpage}
\\usepackage{xcolor}
\\usepackage{tikz}
\\usepackage{array}
\\usepackage{enumitem}
\\usepackage{needspace}

\\definecolor{answerblue}{RGB}{0, 71, 171}

\\geometry{
  a4paper,
  left=32mm,
  right=20mm,
  top=20mm,
  bottom=22mm,
  headheight=0pt,
  headsep=0pt,
  footskip=12mm
}

\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{2.5pt}
\\AtBeginDocument{%
  \\setlength{\\abovedisplayskip}{5pt plus 2pt minus 2pt}%
  \\setlength{\\belowdisplayskip}{5pt plus 2pt minus 2pt}%
}
\\allowdisplaybreaks[2]

% 复刻中国海洋大学期末考试 A 卷页脚：+---------科目------- 第 X 页 共 Y 页 +
\\pagestyle{fancy}
\\fancyhf{}
\\renewcommand{\\headrulewidth}{0pt}
\\renewcommand{\\footrulewidth}{0pt}
\\fancyfoot[C]{%
  \\noindent\\makebox[\\textwidth][s]{%
    {\\small $+$\\leaders\\hbox{-}\\hfill\\mbox{\\songti ${subject}}\\leaders\\hbox{-}\\hskip 2.4em\\mbox{\\songti 第\\,\\thepage\\,页\\ 共\\,\\pageref{LastPage}\\,页}\\quad$+$}%
  }%
}

% 仅第 1 页左侧绘制学生信息栏与竖向“装订线”
\\newcommand{\\DrawBindingLine}{%
  \\begin{tikzpicture}[remember picture, overlay]
    \\node[anchor=center, rotate=90, inner sep=0pt] at ([xshift=11.5mm, yshift=-148.5mm]current page.north west) {%
      \\zihao{5}\\heiti
      学号：\\underline{\\hspace{2.3cm}}\\hspace{0.5cm}%
      姓名：\\underline{\\hspace{2.3cm}}\\hspace{0.5cm}%
      专业年级：\\underline{\\hspace{2.5cm}}\\hspace{0.5cm}%
      授课教师：\\underline{\\hspace{2.3cm}}\\hspace{0.5cm}%
      考场教室号：\\underline{\\hspace{2.0cm}}\\hspace{0.5cm}%
      座号：\\underline{\\hspace{1.6cm}}%
    };
    \\draw[dashed, line width=0.8pt]
      ([xshift=20mm, yshift=-18mm]current page.north west) --
      ([xshift=20mm, yshift=20mm]current page.south west);
    \\node[fill=white, inner sep=2pt, font=\\zihao{5}\\songti] at ([xshift=20mm, yshift=-78mm]current page.north west) {线};
    \\node[fill=white, inner sep=2pt, font=\\zihao{5}\\songti] at ([xshift=20mm, yshift=-148mm]current page.north west) {订};
    \\node[fill=white, inner sep=2pt, font=\\zihao{5}\\songti] at ([xshift=20mm, yshift=-218mm]current page.north west) {装};
  \\end{tikzpicture}%
}

\\newcommand{\\examsection}[1]{%
  \\par\\needspace{5\\baselineskip}\\vspace{8pt}{\\zihao{-4}\\heiti #1}\\par\\nopagebreak[4]\\vspace{4pt}%
}

\\newenvironment{examitem}[1]{%
  \\par\\noindent\\textbf{#1}\\hspace{0.35em}%
}{%
  \\par\\vspace{3pt}%
}

\\newenvironment{examanswer}{%
  \\par\\vspace{2pt}\\begingroup\\color{answerblue}\\noindent\\textbf{${ansPrefixLabel}}\\hspace{0.25em}%
}{%
  \\par\\endgroup\\vspace{8pt}%
}

\\begin{document}
\\DrawBindingLine
\\begin{center}
  {\\zihao{3}\\heiti ${title}}${answerSubtitleLine}\\\\[8pt]
  {\\zihao{5}\\heiti
    \\underline{\\hspace{0.6em}\\textbf{${year}}\\hspace{0.6em}}年\\underline{\\hspace{0.5em}${semester}\\hspace{0.5em}}季学期\\quad
    考试科目：\\underline{\\hspace{0.8em}${subject}\\hspace{0.8em}}\\quad
    学院：\\underline{\\hspace{0.8em}${college}\\hspace{0.8em}}
  }\\\\[6pt]
  {\\zihao{5}\\heiti
    试卷类型：\\underline{\\hspace{0.8em}${paperType}\\hspace{0.8em}}卷\\quad
    命题人：\\underline{\\hspace{0.8em}${author}\\hspace{0.8em}}\\quad
    审核人：${reviewerField}
  }\\\\[6pt]
  {\\zihao{5}{\\heiti 考试说明：}{\\kaishu 本课程为闭卷考试，共\\,\\underline{\\,\\pageref{LastPage}\\,}\\,页，除考场规定的必需用品外还可携带的文具有\\,\\underline{\\,${stationery}\\,}\\,。}}\\\\[6pt]
  \\renewcommand{\\arraystretch}{1.8}
  ${scoreTableTex}
\\end{center}
\\vspace{4pt}

${bodyLines.join('\n\n')}

\\end{document}
`;
}
