/**
 * XeLaTeX (.tex) generator faithfully reproducing the exact layout of
 * "中国海洋大学全日制本科课程期末考试试卷 (2023秋季学期数学物理方程期末考试A)"
 * with optional blue-text reference answers (`showAnswers: true`).
 */

export const CN_NUMERALS = [
  '零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '二十一', '二十二', '二十三', '二十四', '二十五', '二十六', '二十七', '二十八', '二十九', '三十'
];

export function toChineseNumber(n) {
  if (n >= 0 && n < CN_NUMERALS.length) return CN_NUMERALS[n];
  return String(n);
}

/**
 * Format section header exactly matching 2023A style:
 * - Uniform scores: "一、简答题（共 3 题，每题 3 分，共 9 分）"
 * - Varying scores: "五、综合题（共 2 题，每题 10、11 分，共 21 分）"
 */
export function formatSectionHeading(sectionIdx, typeName, items) {
  const cnIdx = toChineseNumber(sectionIdx + 1);
  const count = items.length;
  const scores = items.map(it => Number(it.score) || 0);
  const total = scores.reduce((a, b) => a + b, 0);
  const allEqual = scores.length > 0 && scores.every(s => s === scores[0]);
  const perText = allEqual
    ? `每题 ${scores[0]} 分`
    : `每题 ${scores.join('、')} 分`;
  return `${cnIdx}、${typeName}（共 ${count} 题，${perText}，共 ${total} 分）`;
}

/**
 * Escape plain text outside of $...$ / $$...$$ math regions for XeLaTeX.
 * Keeps math regions untouched while converting $$...$$ to \[...\] for clean spacing.
 */
export function prepareLatexBody(text) {
  if (!text) return '';
  const BOLD_OPEN = '\uE000BOLD_OPEN\uE001';
  const BOLD_CLOSE = '\uE000BOLD_CLOSE\uE001';
  const prepped = String(text)
    .replace(/\r\n/g, '\n')
    .replace(/\*\*([^\n]+?)\*\*/g, `${BOLD_OPEN}$1${BOLD_CLOSE}`);

  // Split into display math ($$...$$), inline math ($...$), and text segments
  const tokenRegex = /(\$\$[\s\S]*?\$\$|\$(?!\$)[\s\S]*?\$)/g;
  const parts = prepped.split(tokenRegex);

  return parts.map((part, idx) => {
    if (idx % 2 === 1) {
      // Math segment
      if (part.startsWith('$$') && part.endsWith('$$')) {
        const inner = part.slice(2, -2).trim();
        return `\n\\[\n${inner}\n\\]\n`;
      }
      return part;
    } else {
      // Plain text segment: escape LaTeX special chars
      let t = part
        .replace(/\\/g, '\\textbackslash{}')
        .replace(/\{/g, '\\{')
        .replace(/\}/g, '\\}')
        .replace(/%/g, '\\%')
        .replace(/#/g, '\\#')
        .replace(/&/g, '\\&')
        .replace(/_/g, '\\_')
        .replace(/\^/g, '\\textasciicircum{}')
        .replace(/~/g, '\\textasciitilde{}');
      t = t.replaceAll(BOLD_OPEN, '\\textbf{').replaceAll(BOLD_CLOSE, '}');
      // Turn line breaks between text lines into clean paragraph breaks
      t = t.replace(/\n+/g, '\n\n');
      return t;
    }
  }).join('');
}

function escPlain(s) {
  return String(s || '')
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([%#&_{}])/g, '\\$1')
    .replace(/\^/g, '\\textasciicircum{}')
    .replace(/~/g, '\\textasciitilde{}');
}

/**
 * Build complete standalone XeLaTeX document replicating 2023A exam PDF.
 * @param {object} config - Exam header metadata
 * @param {Array} sections - Array of { typeName, items: [{ question, score }] }
 * @param {boolean} showAnswers - Whether to include blue-colored reference answers
 * @returns {string} Complete .tex source code
 */
export function generateXeLaTeX(config, sections, showAnswers = false) {
  const title = escPlain(config.title || '中国海洋大学全日制本科课程期末考试模拟试卷（一）');
  const year = escPlain(config.year || '2026');
  const semester = escPlain(config.semester || '秋');
  const subject = escPlain(config.subject || '数学物理方程');
  const college = escPlain(config.college || '海德学院');
  const paperType = escPlain(config.paperType || '模拟（一）');
  const author = escPlain(config.author || '方钟波');
  const reviewer = escPlain(config.reviewer || '');
  const stationery = escPlain(config.stationery || '无');
  const answerSubtitleLine = showAnswers && config.answerBadge !== false
    ? `\\\\[4pt]{\\zihao{4}\\heiti\\color{answerblue}参考答案与解析}`
    : '';

  const reviewerField = reviewer
    ? `\\underline{\\hspace{0.8em}${reviewer}\\hspace{0.8em}}`
    : `\\underline{\\hspace{3.0cm}}`;

  let bodyLines = [];
  sections.forEach((sec, sIdx) => {
    const heading = escPlain(formatSectionHeading(sIdx, sec.typeName, sec.items));
    bodyLines.push(`\\examsection{${heading}}`);
    sec.items.forEach((item, qIdx) => {
      const stemTex = prepareLatexBody(item.question.stem).trim();
      const scoreTag = item.showItemScore ? `（${item.score}分）` : '';
      bodyLines.push(`\\begin{examitem}{${qIdx + 1}.}${scoreTag}${stemTex}\\end{examitem}`);
      if (showAnswers) {
        let ansTex = prepareLatexBody(item.question.answer).trim();
        if (item.question.answer_note) {
          ansTex += `\n\n{\\small\\itshape ${prepareLatexBody(item.question.answer_note).trim()}}`;
        }
        bodyLines.push(`\\begin{examanswer}\n${ansTex}\n\\end{examanswer}`);
      } else {
        // Leave comfortable vertical whitespace between questions on blank exam
        const gap = sec.typeName === '简答题' ? '4pt' : '10pt';
        bodyLines.push(`\\vspace{${gap}}`);
      }
    });
  });

  return `% !TEX program = xelatex
% 由「中国海洋大学《数学物理方程》真题库与智能组卷系统」自动生成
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

% 复刻 2023 秋季学期 A 卷页脚：+---------数学物理方程------- 第 X 页 共 Y 页 +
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
  \\par\\noindent\\begin{minipage}{\\linewidth}\\textbf{#1}\\hspace{0.35em}%
}{%
  \\end{minipage}\\par\\vspace{3pt}%
}

\\newenvironment{examanswer}{%
  \\par\\vspace{2pt}\\begingroup\\color{answerblue}\\noindent\\textbf{【参考答案】}\\hspace{0.25em}%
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
  \\begin{tabular}{|>{\\centering\\arraybackslash}m{1.35cm}|*{8}{>{\\centering\\arraybackslash}m{0.92cm}|}>{\\centering\\arraybackslash}m{1.2cm}|}
    \\hline
    题号 & 一 & 二 & 三 & 四 & 五 & 六 & 七 & 八 & 总分 \\\\
    \\hline
    得分 & & & & & & & & & \\\\
    \\hline
  \\end{tabular}
\\end{center}
\\vspace{4pt}

${bodyLines.join('\n\n')}

\\end{document}
`;
}
