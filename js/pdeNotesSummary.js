/**
 * 《数学物理方程》知识点精要总结 & 按章节完整笔记 PDF 目录
 * 结构：
 * - PDE_NOTES_PDF_CHAPTERS：按章切割的 LaTeX 完整笔记 PDF（支持单章预览/导出与整本导出）
 * - PDE_NOTES_SECTIONS：四大横向对比总表（含三线学术对照表）+ 四章核心公式精要
 */

export const PDE_NOTES_META = {
  courseId: 'pde',
  title: '《数学物理方程》知识点总结',
  subtitle: '核心公式链 · 四类边界三线对照表 · 证明工具速查',
  badge: '核心公式 · 速查'
};

export const PDE_NOTES_PDF_CHAPTERS = [
  {
    id: 'ch1',
    label: '第一章',
    title: '第一章 波动方程',
    subtitle: '方程导出 · 定解条件与分类 · 达朗贝尔与延拓 · 分离变量与驻波 · 高维球平均与降维 · 波传播衰减与能量不等式',
    file: './assets/notes/pde-notes-ch1-wave.pdf',
    downloadName: '数学物理方程-第一章-波动方程.pdf',
    isFull: false
  },
  {
    id: 'ch2',
    label: '第二章',
    title: '第二章 热传导方程',
    subtitle: '三维热传导导出与扩散法则 · 分离变量与第三类边界 · 傅里叶变换与柯西问题 · 极值原理与衰减估计',
    file: './assets/notes/pde-notes-ch2-heat.pdf',
    downloadName: '数学物理方程-第二章-热传导方程.pdf',
    isFull: false
  },
  {
    id: 'ch3',
    label: '第三章',
    title: '第三章 调和方程',
    subtitle: '内外边值问题 · 狄利克雷变分原理 · 格林公式与平均值定理 · 格林函数与静电原像法 · 强极值原理与唯一性',
    file: './assets/notes/pde-notes-ch3-harmonic.pdf',
    downloadName: '数学物理方程-第三章-调和方程.pdf',
    isFull: false
  },
  {
    id: 'ch4',
    label: '第四章',
    title: '第四章 PDE 的分类与总结',
    subtitle: '二元二阶线性方程分类 · 特征方程与七步化标准型 · 典型变系数与特里科米混合型方程',
    file: './assets/notes/pde-notes-ch4-classification.pdf',
    downloadName: '数学物理方程-第四章-PDE的分类与总结.pdf',
    isFull: false
  },
  {
    id: 'full',
    label: '完整版',
    title: '完整版笔记（全四章合订）',
    subtitle: '包含封面、完整目录与第一至第四章全部推导内容，支持整本下载与离线打印',
    file: './assets/notes/pde-notes-full.pdf',
    downloadName: '数学物理方程-完整笔记.pdf',
    isFull: true
  }
];

export const PDE_NOTES_SECTIONS = [
  // =========================================================================
  // 总表 01：分离变量法：边界条件、特征方程与解结构三线对照表
  // =========================================================================
  {
    id: 'compare-eigen',
    group: 'compare',
    groupLabel: '横向对比总表',
    badge: '总表 01',
    title: '分离变量法：边界条件、特征方程与解结构对照',
    subtitle: '四大标准边界公式链、波动方程 / 热传导方程三线对照表与边界齐次化速查',
    examHot: true,
    relatedKPs: [
      '分离变量法解波动方程初边值问题',
      '分离变量法解热传导方程初边值问题',
      '分离变量法解拉普拉斯方程边值问题',
      '非齐次方程与非齐次边界条件齐次化'
    ],
    blocks: [
      {
        type: 'card',
        title: '1. 四大标准齐次边界 ⇒ 特征值 $\\lambda_k$ 与特征函数 $X_k(x)$ 速记链',
        tags: ['直接引用', '必背'],
        markdown: `$$
\\begin{aligned}
u(0,t)=0,\\; u(l,t)=0 &\\implies X(0)=0,\\; X(l)=0 &&\\implies \\lambda_k=\\left(\\frac{k\\pi}{l}\\right)^2,\\; X_k(x)=\\sin\\frac{k\\pi}{l}x,\\quad k=1,2,3,\\dots \\\\[6pt]
u_x(0,t)=0,\\; u_x(l,t)=0 &\\implies X'(0)=0,\\; X'(l)=0 &&\\implies \\lambda_k=\\left(\\frac{k\\pi}{l}\\right)^2,\\; X_k(x)=\\cos\\frac{k\\pi}{l}x,\\quad k=0,1,2,\\dots \\\\[6pt]
u(0,t)=0,\\; u_x(l,t)=0 &\\implies X(0)=0,\\; X'(l)=0 &&\\implies \\lambda_k=\\left(\\frac{k+\\frac{1}{2}}{l}\\pi\\right)^2,\\; X_k(x)=\\sin\\frac{k+\\frac{1}{2}}{l}\\pi x,\\quad k=0,1,2,\\dots \\\\[6pt]
u_x(0,t)=0,\\; u(l,t)=0 &\\implies X'(0)=0,\\; X(l)=0 &&\\implies \\lambda_k=\\left(\\frac{k+\\frac{1}{2}}{l}\\pi\\right)^2,\\; X_k(x)=\\cos\\frac{k+\\frac{1}{2}}{l}\\pi x,\\quad k=0,1,2,\\dots
\\end{aligned}
$$

- **第三类混合边界（$\\sigma>0$）**：$u(0,t)=0,\\; u_x(l,t)+\\sigma u(l,t)=0 \\implies \\tan(\\sqrt{\\lambda}\\,l)=-\\dfrac{\\sqrt{\\lambda}}{\\sigma},\\; X_k(x)=\\sin(\\sqrt{\\lambda_k}\\,x),\\; \\left(\\dfrac{k-\\frac{1}{2}}{l}\\pi\\right)^2<\\lambda_k<\\left(\\dfrac{k\\pi}{l}\\right)^2\\;(k=1,2,\\dots)$。
- **正交归一化 $M_k=\\int_0^l X_k^2(x)\\,dx$**：D–D / D–N / N–D 为 $\\dfrac{l}{2}$；N–N 为 $M_0=l,\\;M_k=\\dfrac{l}{2}\\;(k\\ge 1)$；D–Robin 为 $\\dfrac{l}{2}+\\dfrac{\\sigma}{2(\\sigma^2+\\lambda_k)}$。`
      },
      {
        type: 'card',
        title: '2. 波动方程（$u_{tt}=a^2u_{xx}$）四种边界条件三线对照表',
        tags: ['波动方程', '三线总表'],
        markdown: `| 边界条件情况 | 位移问题方程 | 解 $\\lambda_k$ | 解 $X_k(x)$ | 时间解 $T_k(t)$ |
| :---: | :--- | :---: | :---: | :--- |
| 情况（1） | $\\begin{cases} X''(x)+\\lambda X(x)=0 \\\\ X(0)=0,\\; X(l)=0 \\end{cases}$ | $\\left(\\dfrac{k\\pi}{l}\\right)^2$ | $\\sin\\left(\\dfrac{k\\pi}{l}x\\right)$ | $A_k\\cos\\left(\\dfrac{k\\pi a}{l}t\\right)+B_k\\sin\\left(\\dfrac{k\\pi a}{l}t\\right)$ |
| 情况（2） | $\\begin{cases} X''(x)+\\lambda X(x)=0 \\\\ X'(0)=0,\\; X'(l)=0 \\end{cases}$ | $\\left(\\dfrac{k\\pi}{l}\\right)^2$ | $\\cos\\left(\\dfrac{k\\pi}{l}x\\right)$ | $k=0:\\; A_0+B_0 t$<br>$k\\ge 1:\\; A_k\\cos\\left(\\dfrac{k\\pi a}{l}t\\right)+B_k\\sin\\left(\\dfrac{k\\pi a}{l}t\\right)$ |
| 情况（3） | $\\begin{cases} X''(x)+\\lambda X(x)=0 \\\\ X(0)=0,\\; X'(l)=0 \\end{cases}$ | $\\left(\\dfrac{k+\\frac{1}{2}}{l}\\pi\\right)^2$ | $\\sin\\left(\\dfrac{k+\\frac{1}{2}}{l}\\pi x\\right)$ | $A_k\\cos\\left(\\dfrac{(k+\\frac{1}{2})\\pi a}{l}t\\right)+B_k\\sin\\left(\\dfrac{(k+\\frac{1}{2})\\pi a}{l}t\\right)$ |
| 情况（4） | $\\begin{cases} X''(x)+\\lambda X(x)=0 \\\\ X'(0)=0,\\; X(l)=0 \\end{cases}$ | $\\left(\\dfrac{k+\\frac{1}{2}}{l}\\pi\\right)^2$ | $\\cos\\left(\\dfrac{k+\\frac{1}{2}}{l}\\pi x\\right)$ | $A_k\\cos\\left(\\dfrac{(k+\\frac{1}{2})\\pi a}{l}t\\right)+B_k\\sin\\left(\\dfrac{(k+\\frac{1}{2})\\pi a}{l}t\\right)$ |

| 边界条件情况 | 边界条件 | 最终解 $u(x,t)$ | $k$ 取值范围 |
| :---: | :--- | :--- | :---: |
| 情况（1） | $u(0,t)=0$<br>$u(l,t)=0$ | $\\displaystyle\\sum_{k=1}^{\\infty}\\left[A_k\\cos\\left(\\frac{k\\pi a}{l}t\\right)+B_k\\sin\\left(\\frac{k\\pi a}{l}t\\right)\\right]\\sin\\left(\\frac{k\\pi}{l}x\\right)$ | $k=1,2,3,\\dots$ |
| 情况（2） | $u_x(0,t)=0$<br>$u_x(l,t)=0$ | $\\displaystyle A_0+B_0 t+\\sum_{k=1}^{\\infty}\\left[A_k\\cos\\left(\\frac{k\\pi a}{l}t\\right)+B_k\\sin\\left(\\frac{k\\pi a}{l}t\\right)\\right]\\cos\\left(\\frac{k\\pi}{l}x\\right)$ | $k=0,1,2,\\dots$ |
| 情况（3） | $u(0,t)=0$<br>$u_x(l,t)=0$ | $\\displaystyle\\sum_{k=0}^{\\infty}\\left[A_k\\cos\\left(\\frac{(k+\\frac{1}{2})\\pi a}{l}t\\right)+B_k\\sin\\left(\\frac{(k+\\frac{1}{2})\\pi a}{l}t\\right)\\right]\\sin\\left(\\frac{(k+\\frac{1}{2})\\pi}{l}x\\right)$ | $k=0,1,2,\\dots$ |
| 情况（4） | $u_x(0,t)=0$<br>$u(l,t)=0$ | $\\displaystyle\\sum_{k=0}^{\\infty}\\left[A_k\\cos\\left(\\frac{(k+\\frac{1}{2})\\pi a}{l}t\\right)+B_k\\sin\\left(\\frac{(k+\\frac{1}{2})\\pi a}{l}t\\right)\\right]\\cos\\left(\\frac{(k+\\frac{1}{2})\\pi}{l}x\\right)$ | $k=0,1,2,\\dots$ |

- **系数公式（初值 $u|_{t=0}=\\varphi,\\;u_t|_{t=0}=\\psi$）**：情况（1）（3）（4）及情况（2）之 $k\\ge 1$ 均为 $A_k=\\dfrac{2}{l}\\int_0^l\\varphi(x)X_k(x)\\,dx$，$B_k=\\dfrac{2}{l\\,a\\sqrt{\\lambda_k}}\\int_0^l\\psi(x)X_k(x)\\,dx$；情况（2）之 $k=0$ 为 $A_0=\\dfrac{1}{l}\\int_0^l\\varphi(x)\\,dx,\\;B_0=\\dfrac{1}{l}\\int_0^l\\psi(x)\\,dx$。`
      },
      {
        type: 'card',
        title: '3. 热传导方程（$u_t=a^2u_{xx}$）四种边界条件三线对照表',
        tags: ['热传导方程', '三线总表'],
        markdown: `| 边界条件 | 位移问题方程 | 解 $\\lambda_k$ | 解 $X_k(x)$ | $k$ 取值范围 |
| :--- | :--- | :---: | :---: | :---: |
| $u(0,t)=0$<br>$u(l,t)=0$ | $\\begin{cases} X''(x)+\\lambda X(x)=0 \\\\ X(0)=0,\\; X(l)=0 \\end{cases}$ | $\\left(\\dfrac{k\\pi}{l}\\right)^2$ | $\\sin\\left(\\dfrac{k\\pi x}{l}\\right)$ | $k=1,2,3,\\dots$ |
| $u_x(0,t)=0$<br>$u_x(l,t)=0$ | $\\begin{cases} X''(x)+\\lambda X(x)=0 \\\\ X'(0)=0,\\; X'(l)=0 \\end{cases}$ | $\\left(\\dfrac{k\\pi}{l}\\right)^2$ | $\\cos\\left(\\dfrac{k\\pi x}{l}\\right)$ | $k=0,1,2,\\dots$ |
| $u(0,t)=0$<br>$u_x(l,t)=0$ | $\\begin{cases} X''(x)+\\lambda X(x)=0 \\\\ X(0)=0,\\; X'(l)=0 \\end{cases}$ | $\\left(\\dfrac{(2k+1)\\pi}{2l}\\right)^2$ | $\\sin\\left(\\dfrac{(2k+1)\\pi x}{2l}\\right)$ | $k=0,1,2,\\dots$ |
| $u_x(0,t)=0$<br>$u(l,t)=0$ | $\\begin{cases} X''(x)+\\lambda X(x)=0 \\\\ X'(0)=0,\\; X(l)=0 \\end{cases}$ | $\\left(\\dfrac{(2k+1)\\pi}{2l}\\right)^2$ | $\\cos\\left(\\dfrac{(2k+1)\\pi x}{2l}\\right)$ | $k=0,1,2,\\dots$ |

| 边界条件 | 时间解 $T_k(t)$ | 最终解 $u(x,t)$ | $A_k$ 的计算公式 |
| :--- | :---: | :--- | :--- |
| $u(0,t)=0$<br>$u(l,t)=0$ | $A_k e^{-a^2\\frac{k^2\\pi^2}{l^2}t}$ | $\\displaystyle\\sum_{k=1}^{\\infty}A_k\\sin\\left(\\frac{k\\pi x}{l}\\right)e^{-a^2\\frac{k^2\\pi^2}{l^2}t}$ | $\\displaystyle\\frac{2}{l}\\int_0^l\\varphi(x)\\sin\\left(\\frac{k\\pi x}{l}\\right)dx$ |
| $u_x(0,t)=0$<br>$u_x(l,t)=0$ | $A_k e^{-a^2\\frac{k^2\\pi^2}{l^2}t}$ | $\\displaystyle A_0+\\sum_{k=1}^{\\infty}A_k\\cos\\left(\\frac{k\\pi x}{l}\\right)e^{-a^2\\frac{k^2\\pi^2}{l^2}t}$ | $k=0:\\;\\dfrac{1}{l}\\int_0^l\\varphi(x)\\,dx$<br>$k\\ge 1:\\;\\dfrac{2}{l}\\int_0^l\\varphi(x)\\cos\\left(\\dfrac{k\\pi x}{l}\\right)dx$ |
| $u(0,t)=0$<br>$u_x(l,t)=0$ | $A_k e^{-a^2\\frac{(2k+1)^2\\pi^2}{4l^2}t}$ | $\\displaystyle\\sum_{k=0}^{\\infty}A_k\\sin\\left(\\frac{(2k+1)\\pi x}{2l}\\right)e^{-a^2\\frac{(2k+1)^2\\pi^2}{4l^2}t}$ | $\\displaystyle\\frac{2}{l}\\int_0^l\\varphi(x)\\sin\\left(\\frac{(2k+1)\\pi x}{2l}\\right)dx$ |
| $u_x(0,t)=0$<br>$u(l,t)=0$ | $A_k e^{-a^2\\frac{(2k+1)^2\\pi^2}{4l^2}t}$ | $\\displaystyle\\sum_{k=0}^{\\infty}A_k\\cos\\left(\\frac{(2k+1)\\pi x}{2l}\\right)e^{-a^2\\frac{(2k+1)^2\\pi^2}{4l^2}t}$ | $\\displaystyle\\frac{2}{l}\\int_0^l\\varphi(x)\\cos\\left(\\frac{(2k+1)\\pi x}{2l}\\right)dx$ |

- **矩形域调和方程** $u_{xx}+u_{yy}=0\\;(0<x<a,0<y<b)$：$\\dfrac{X''}{X}=-\\dfrac{Y''}{Y}=-\\lambda \\implies Y_k(y)=A_k\\cosh(\\sqrt{\\lambda_k}\\,y)+B_k\\sinh(\\sqrt{\\lambda_k}\\,y)$（或 $A_k e^{\\sqrt{\\lambda_k}\\,y}+B_k e^{-\\sqrt{\\lambda_k}\\,y}$）。
- **耗散热传导** $u_t=a^2 u_{xx}-b^2 u$：令 $u=e^{-b^2 t}v$ 化为标准热传导方程 $v_t=a^2 v_{xx}$。`
      },
      {
        type: 'details',
        summary: '展开：特征方程 $\\sigma^2+\\lambda=0$（$\\Delta=-4\\lambda$）完整三种情形判别推导',
        markdown: `### $1^\\circ$ $\\Delta>0$（$\\lambda<0$）：$\\sigma=\\pm\\sqrt{-\\lambda}$，$X(x)=C_1 e^{\\sqrt{-\\lambda}\\,x}+C_2 e^{-\\sqrt{-\\lambda}\\,x}$
- **D–D / N–N / D–N / N–D**：系数行列式非零 $\\Rightarrow C_1=C_2=0$（平凡解，舍去）。
- **D–Robin（$\\sigma_0>0$）**：行列式 $\\begin{vmatrix}1 & 1\\\\ (\\sqrt{-\\lambda}+\\sigma_0)e^{\\sqrt{-\\lambda}\\,l} & (-\\sqrt{-\\lambda}+\\sigma_0)e^{-\\sqrt{-\\lambda}\\,l}\\end{vmatrix}\\ne 0 \\Rightarrow C_1=C_2=0$（舍去）。

### $2^\\circ$ $\\Delta=0$（$\\lambda=0$）：$\\sigma=0$，$X(x)=C_1+C_2 x$
- **D–D / D–N / N–D / D–Robin**：均得 $C_1=C_2=0$（平凡解，舍去）。
- **N–N（唯一非平凡）**：$X'(0)=X'(l)=C_2=0 \\Rightarrow \\lambda_0=0,\\; X_0(x)=1$。

### $3^\\circ$ $\\Delta<0$（$\\lambda>0$）：$\\sigma=\\pm\\sqrt{\\lambda}\\,i$，$X(x)=C_1\\cos(\\sqrt{\\lambda}\\,x)+C_2\\sin(\\sqrt{\\lambda}\\,x)$
- **D–D**：$C_1=0,\\;\\sin(\\sqrt{\\lambda}\\,l)=0\\Rightarrow\\sqrt{\\lambda}\\,l=k\\pi\\;(k\\ge 1)$；
- **N–N**：$C_2=0,\\;\\sin(\\sqrt{\\lambda}\\,l)=0\\Rightarrow\\sqrt{\\lambda}\\,l=k\\pi\\;(k\\ge 1)$，合并 $\\lambda_0=0$ 记 $k\\ge 0$；
- **D–N / N–D**：$\\cos(\\sqrt{\\lambda}\\,l)=0\\Rightarrow\\sqrt{\\lambda}\\,l=(k+\\frac{1}{2})\\pi\\;(k\\ge 0)$；
- **D–Robin**：$C_1=0,\\;\\tan(\\sqrt{\\lambda}\\,l)=-\\frac{\\sqrt{\\lambda}}{\\sigma_0}$，令 $\\alpha=\\sqrt{\\lambda}\\,l$，图解法得 $\\alpha_k\\in((k-\\frac{1}{2})\\pi,k\\pi)$，正交归一化 $M_k=\\frac{l}{2}+\\frac{\\sigma_0}{2(\\sigma_0^2+\\lambda_k)}$。`
      },
      {
        type: 'card',
        title: '4. 一般 IBVP 三分解与边界齐次化（令 $u=w+v$）',
        tags: ['齐次化'],
        markdown: `一般 IBVP 拆为 **(I) 仅含非齐次初值 + (II) 仅含非齐次源项 + (III) 仅含非齐次边界**；常用辅助函数 $v(x,t)$：
$$
\\begin{aligned}
u(0,t)=\\mu_1,\\;u(l,t)=\\mu_2 &\\implies v=\\mu_1(t)+\\frac{x}{l}[\\mu_2(t)-\\mu_1(t)] &&(v_{xx}=0) \\\\[4pt]
u(0,t)=\\mu_1,\\;u_x(l,t)=\\mu_2 &\\implies v=\\mu_1(t)+x\\mu_2(t) &&(v_{xx}=0) \\\\[4pt]
u_x(0,t)=\\mu_1,\\;u(l,t)=\\mu_2 &\\implies v=\\mu_2(t)+(x-l)\\mu_1(t) &&(v_{xx}=0) \\\\[4pt]
u_x(0,t)=\\mu_1,\\;u_x(l,t)=\\mu_2 &\\implies v=x\\mu_1(t)+\\frac{x^2}{2l}[\\mu_2(t)-\\mu_1(t)] &&\\left(v_{xx}=\\frac{\\mu_2-\\mu_1}{l}\\right)
\\end{aligned}
$$
- 定常源项 $f(x)$ 配常值边界：直接解 $a^2 v''(x)+f(x)=0$ 配原边界，一步化为齐次问题 (I)。`
      }
    ]
  },

  // =========================================================================
  // 总表 02：三类边界条件 & 线性/非线性分类
  // =========================================================================
  {
    id: 'compare-bc',
    group: 'compare',
    groupLabel: '横向对比总表',
    badge: '总表 02',
    title: '三类边界条件对照 & 线性/非线性 PDE 分类',
    subtitle: 'Dirichlet / Neumann / Robin 跨方程对照 + 线性、半线性、拟线性、完全非线性判定',
    examHot: true,
    relatedKPs: ['三类边界条件与初始条件', '典型方程的导出与定解问题建模', '定解问题的适定性'],
    blocks: [
      {
        type: 'card',
        title: '1. 三类边界条件跨方程对照',
        tags: ['简答必背'],
        markdown: `| 类型 | 波动方程（张力 $T$，刚度 $k$） | 热传导方程（导热 $k$，换热 $k_1$） | 调和/泊松方程（稳态） |
| :--- | :--- | :--- | :--- |
| **第一类 Dirichlet** | 位移：$u\\big|_{\\partial\\Omega}=\\mu$（$\\mu=0$ 固定） | 温度：$u\\big|_{\\partial\\Omega}=\\mu$ | DBVP：$u\\big|_{\\partial\\Omega}=\\varphi$ |
| **第二类 Neumann** | 外力（$\\mu=g/T$）：$\\left.\\dfrac{\\partial u}{\\partial\\vec{n}}\\right|_{\\partial\\Omega}=\\mu$（$\\mu=0$ 自由） | 热流（$dQ=-k\\frac{\\partial u}{\\partial\\vec{n}}dSdt$）：$\\left.\\dfrac{\\partial u}{\\partial\\vec{n}}\\right|_{\\partial\\Omega}=\\mu$（$\\mu=0$ 绝热） | NBVP：$\\left.\\dfrac{\\partial u}{\\partial\\vec{n}}\\right|_{\\partial\\Omega}=\\varphi$<br>有解必要条件：$\\int_{\\partial\\Omega}\\varphi\\,dS=0$ |
| **第三类 Robin** | 弹性支承（$\\sigma=\\dfrac{k}{T}>0$）：<br>$\\left.\\left(\\dfrac{\\partial u}{\\partial\\vec{n}}+\\sigma u\\right)\\right|_{\\partial\\Omega}=\\mu$ | 牛顿冷却（$\\sigma=\\dfrac{k_1}{k},\\;\\mu=\\sigma u_1$）：<br>$\\left.\\left(\\dfrac{\\partial u}{\\partial\\vec{n}}+\\sigma u\\right)\\right|_{\\partial\\Omega}=\\mu$ | RBVP：$\\left.\\left(\\dfrac{\\partial u}{\\partial\\vec{n}}+\\sigma u\\right)\\right|_{\\partial\\Omega}=\\varphi$（$\\sigma>0$ 唯一） |

- 适定性三要素：**存在性**、**唯一性**、**稳定性**（解连续依赖于定解数据）。`
      },
      {
        type: 'card',
        title: '2. 偏微分方程的线性与非线性分类',
        tags: ['概念对照'],
        markdown: `| 类型 | 特征 | 数学示例 |
| :--- | :--- | :--- |
| **线性（L）** | 未知函数及其各阶偏导均为一次，系数仅含自变量 | $a(x,y)u_x+b(x,y)u_y+c(x,y)u=f(x,y)$ |
| **半线性** | 最高阶偏导线性且系数仅含自变量，低阶项可非线性 | $a(x,y)u_x+b(x,y)u_y+c(x,y,u)u=0$；$u_t+uu_x=u_{xx}$ |
| **拟线性** | 最高阶偏导线性，但其系数可含 $u$ 或低阶导数 | $(1+u_y^2)u_{xx}-2u_xu_yu_{xy}+(1+u_x^2)u_{yy}=0$ |
| **完全非线性** | 最高阶偏导本身呈非线性（高次幂/乘积/复合） | $a(x,y,u,u_x,u_y)u_x+b(x,y,u,u_x,u_y)u_y+c(x,y,u)u=0$ |`
      }
    ]
  },

  // =========================================================================
  // 总表 03：三大典型方程 & 一/二/三维波动对比
  // =========================================================================
  {
    id: 'compare-pde',
    group: 'compare',
    groupLabel: '横向对比总表',
    badge: '总表 03',
    title: '三大典型方程 & 一/二/三维波动方程对比',
    subtitle: '双曲 / 抛物 / 椭圆性态横评 + 惠更斯原理、弥散现象与长时衰减速率',
    examHot: true,
    relatedKPs: [
      '高维波动方程（泊松公式与降维法）',
      '决定区域、依赖区域与影响区域',
      '热传导方程解的指数衰减性',
      '定解问题的适定性'
    ],
    blocks: [
      {
        type: 'card',
        title: '1. 波动方程 / 热传导方程 / 调和方程 核心性质对比',
        tags: ['横评'],
        markdown: `| 对比项 | 波动方程（双曲型） | 热传导方程（抛物型） | 调和/泊松方程（椭圆型） |
| :--- | :--- | :--- | :--- |
| **标准式** | $u_{tt}=a^2\\Delta u+f$ | $u_t=a^2\\Delta u+f$ | $-\\Delta u=f$ / $\\Delta u=0$ |
| **初值 & 时间性** | 2 个 IC；时间可逆 | 1 个 IC；时间不可逆 | 无 IC；与时间无关（稳态） |
| **古典解空间** | $C^{2,2}$ | $C^{2,1}$ | DBVP：$C^2(\\Omega)\\cap C(\\bar{\\Omega})$；N/RBVP：$C^2(\\Omega)\\cap C^1(\\bar{\\Omega})$ |
| **传播 & 光滑性** | 有限波速 $a$；不自动光滑化 | 无限速度；$t>0$ 瞬时 $C^\\infty$ | 全局耦合；内点 $C^\\infty$ |
| **长时衰减** | 1D 无衰减；3D $t^{-1}$；$N$ 维 $t^{-\\frac{N-1}{2}}$ | 有界域 $e^{-\\lambda_1 a^2 t}$；CP $t^{-\\frac{N}{2}}$ | 3D 外域 $\\lim_{r\\to\\infty}u=0$；2D 外域有界 |`
      },
      {
        type: 'card',
        title: '2. 一维 / 二维 / 三维波动方程 Cauchy 问题对比',
        tags: ['必考对比'],
        markdown: `| 维数 | 求解法 | 初值要求 | 依赖区域 | 传播形态 | 惠更斯原理 & 后效 |
| :---: | :--- | :---: | :--- | :--- | :--- |
| **1D** | 达朗贝尔法 | $\\varphi\\in C^2,\\;\\psi\\in C^1$ | 区间 $[x-at,x+at]$ | 左右行波 | 有 $\\psi$ 时存在后效 |
| **2D** | 降维法 | $\\varphi\\in C^3,\\;\\psi\\in C^2$ | 实心圆盘 $\\Sigma_{at}^x: |\\xi-x|\\le at$ | **圆盘传播** | **只有前阵面（无波尾）**，不成立（**弥散/后效现象**） |
| **3D** | 球平均法 | $\\varphi\\in C^3,\\;\\psi\\in C^2$ | 空心球面 $\\partial B_{at}(x): |\\xi-x|=at$ | **球面传播** | **有前阵面与后阵面**，**成立（无后效现象）** |`
      }
    ]
  },

  // =========================================================================
  // 总表 04：唯一性与稳定性证明工具箱
  // =========================================================================
  {
    id: 'compare-proof',
    group: 'compare',
    groupLabel: '横向对比总表',
    badge: '总表 04',
    title: '唯一性与稳定性证明工具箱',
    subtitle: '能量泛函、积分因子、辅助函数、障碍函数与强极值原理一表汇总',
    examHot: true,
    relatedKPs: [
      '波动方程能量积分与唯一性/稳定性',
      '热传导方程极值原理与唯一性/稳定性',
      '调和函数平均值公式与极值原理',
      '调和方程能量积分法与唯一性'
    ],
    blocks: [
      {
        type: 'card',
        title: '各定解问题核心泛函与辅助函数汇总',
        tags: ['证明速查'],
        markdown: `| 问题 | 方法 | 核心泛函 / 辅助函数 | 关键步 |
| :--- | :--- | :--- | :--- |
| **波动 IBVP** | 能量积分法 | $E(t)=\\int_\\Omega(u_t^2+a^2|\\nabla u|^2)\\,dv$，$E_0(t)=\\int_\\Omega u^2\\,dv$ | 同乘 $2u_t$ + 散度/第一格林公式；$E'-E\\le\\int f^2 dv$ 乘积分因子 $e^{-t}$ |
| **2D 波动 CP** | 特征锥局部能量 | 锥 $K:(x-x_0)^2+(y-y_0)^2\\le(R-at)^2$，$E(\\Omega_t)$ | 拆 $u_t^2=u_t^2(\\cos^2\\alpha+\\sin^2\\alpha)$ 配完全平方 $\\Rightarrow E'(\\Omega_t)\\le 0$ |
| **热传导弱极值** | 反证辅助函数 | $v(x,t)=u(x,t)+\\dfrac{M-m}{4l^2}(x-x^*)^2$ | $v_t-a^2 v_{xx}=-a^2\\frac{M-m}{2l^2}<0$ 与内极大点 $v_t-a^2v_{xx}\\ge 0$ 矛盾 |
| **热传导 Robin** | 指数变换 | $v=u e^{-\\lambda t}\\;(\\lambda>0)$ | $v_t=a^2 v_{xx}-\\lambda v$ 无正内极大，右端 $v_x\\ge 0\\Rightarrow hv\\le\\mu_2 e^{-\\lambda t}$ |
| **热传导 Neumann** | 代换转 Robin | $\\tilde{u}=(l-x+1)u$，$v=\\tilde{u}e^{-\\lambda t}$ | 右端 $u_x(l,t)=\\mu_2 \\Rightarrow \\tilde{u}_x(l,t)+\\tilde{u}(l,t)=\\mu_2$ |
| **热传导 CP** | 障碍函数 | $v=\\dfrac{4B}{L^2}\\left[\\dfrac{1}{2}(x-x_0)^2+a^2 t\\right]$（稳定性 $+\\eta$） | 比较得 $|w|\\le v$，令 $L\\to\\infty$ 得 $|w(x_0,t_0)|=0$（或 $\\le\\eta$） |
| **调和极值原理** | 平均值 + 折线 | $u(M_0)=\\dfrac{1}{4\\pi R^2}\\iint_{\\partial B_R(M_0)}u\\,dS$ | 球内恒等 $\\Rightarrow$ 折线有限球覆盖 $K_1,\\dots,K_n$ 传播至全域 |
| **调和外域 DBVP** | 截断大球 $\\Gamma_R$ | $w=u_1-u_2$，域 $\\Omega'\\cap B_R(0)$ | $\\lim_{r\\to\\infty}w=0$ 取充分大 $R$ 与有界域极值原理矛盾 |
| **调和强极值 (Hopf)** | 障碍函数 | $w=u-u(M_0)-\\varepsilon v$，$v(r)=e^{-ar^2}-e^{-aR^2}$ | 内法向 $\\vec{n}$（或内斜向 $\\vec{\\nu}$）：极小点 $\\frac{\\partial u}{\\partial\\vec{n}}>0$，极大点 $<0$（外法向相反） |
| **调和 N/DBVP 唯一** | 强极值 / 能量法 | 强极值（$C^2(\\Omega)\\cap C(\\bar{\\Omega})$）；能量 $J(u)=\\frac{1}{2}\\int_\\Omega|\\nabla u|^2dV$（$C^2(\\Omega)\\cap C^1(\\bar{\\Omega})$） | NBVP 内问题差常数唯一；NBVP 外问题配 $\\lim_{r\\to\\infty}u=0$ 绝对唯一 |`
      }
    ]
  },

  // =========================================================================
  // 第一章：波动方程
  // =========================================================================
  {
    id: 'ch1-wave',
    group: 'chapter',
    groupLabel: '分章知识点',
    badge: '第一章 · 波动方程',
    title: '第一章：波动方程',
    subtitle: '导出与叠加 · 达朗贝尔与三区域 · 延拓与齐次化 · 驻波 · 球平均与降维 · 传播衰减与能量',
    examHot: true,
    relatedKPs: [
      '典型方程的导出与定解问题建模',
      '一维波动方程达朗贝尔公式与行波法',
      '半无界波动方程与延拓法',
      '高维波动方程（泊松公式与降维法）',
      '决定区域、依赖区域与影响区域',
      '波动方程能量积分与唯一性/稳定性'
    ],
    blocks: [
      {
        type: 'card',
        title: '1.1–1.5 方程导出、叠加一致收敛、达朗贝尔公式与延拓齐次化',
        tags: ['一维核心'],
        markdown: `- **方程**：$u_{tt}=a^2 u_{xx}+f(x,t)$（$a^2=\\frac{T}{\\rho},\\;f=\\frac{F}{\\rho}$）；高维 $u_{tt}=a^2\\Delta u+f$。
- **叠加与一致收敛**：线性方程有限和直接成立；无穷级数须由 Weierstrass M 判别法（$|f_n|\\le M_n,\\;\\sum M_n$ 收敛）保证逐项求导。
- **达朗贝尔公式**（$\\xi=x-at,\\;\\eta=x+at\\Rightarrow v_{\\xi\\eta}=0\\Rightarrow u=F(x-at)+G(x+at)$；$\\varphi\\in C^2,\\;\\psi\\in C^1$）：
  $$u(x,t)=\\frac{\\varphi(x-at)+\\varphi(x+at)}{2}+\\frac{1}{2a}\\int_{x-at}^{x+at}\\psi(s)\\,ds$$
- **行波与算子分解**：$F(x-at)$ 右行波（$u_t+au_x=0$），$G(x+at)$ 左行波（$u_t-au_x=0$）；$(\\partial_t-a\\partial_x)(\\partial_t+a\\partial_x)u=0$。
- **三区域**（特征线斜率 $\\pm\\frac{1}{a}$）：依赖区间 $[x_0-at_0,x_0+at_0]$；决定区域（以 $[x_1,x_2]$ 为底的特征三角形）；影响区域 $x_1-at\\le x\\le x_2+at$。
- **半开界延拓（$x>0$，$x\\ge at$ 同达朗贝尔公式）**：
  $$
  \\begin{aligned}
  u(0,t)=0\\;(\\text{奇延拓},\\;0\\le x\\le at) &\\implies u=\\frac{\\varphi(x+at)-\\varphi(at-x)}{2}+\\frac{1}{2a}\\int_{at-x}^{at+x}\\psi(s)\\,ds \\\\[4pt]
  u_x(0,t)=0\\;(\\text{偶延拓},\\;0\\le x\\le at) &\\implies u=\\frac{\\varphi(x+at)+\\varphi(at-x)}{2}+\\frac{1}{2a}\\left(\\int_0^{at-x}+\\int_0^{at+x}\\right)\\psi(s)\\,ds
  \\end{aligned}
  $$
- **齐次化原理（Duhamel，$f\\in C^1$）**：引入 $w_{tt}=a^2 w_{xx}\\;(t>\\tau),\\;w(x,\\tau)=0,\\;w_t(x,\\tau)=f(x,\\tau)$，平移 $t'=t-\\tau$ 得
  $$u(x,t)=\\int_0^t w(x,t;\\tau)\\,d\\tau=\\frac{1}{2a}\\int_0^t\\int_{x-a(t-\\tau)}^{x+a(t-\\tau)}f(s,\\tau)\\,ds\\,d\\tau.$$`
      },
      {
        type: 'card',
        title: '1.6 分离变量相容性条件、驻波与 IBVP (II)/(III)',
        tags: ['驻波', 'IBVP'],
        markdown: `- **存在性相容条件（D–D）**：$\\varphi\\in C^3,\\;\\psi\\in C^2$ 且 $\\varphi(0)=\\varphi(l)=\\varphi''(0)=\\varphi''(l)=\\psi(0)=\\psi(l)=0$。
- **驻波法**：$u_k=N_k\\sin\\dfrac{k\\pi x}{l}\\sin(\\omega_k t+\\theta_k)$，$N_k=\\sqrt{A_k^2+B_k^2}$，圆频率（固有频率）$\\omega_k=\\dfrac{ak\\pi}{l}$（$\\omega_1$ 单音/基音，其余为泛音），初位相 $\\theta_k$；
  - **波腹（波幅）**：$x=\\dfrac{(2n+1)l}{2k}\\;(n=0,1,\\dots,k-1)$；**节点**：$x=\\dfrac{nl}{k}\\;(n=1,2,\\dots,k-1)$。
- **IBVP(II)（Duhamel 级数解）**：$u(x,t)=\\int_0^t\\sum_{k=1}^\\infty B_k(\\tau)\\sin\\dfrac{ak\\pi}{l}(t-\\tau)\\sin\\dfrac{k\\pi}{l}x\\,d\\tau$，$B_k(\\tau)=\\dfrac{2}{ak\\pi}\\int_0^l f(\\xi,\\tau)\\sin\\dfrac{k\\pi}{l}\\xi\\,d\\xi$。`
      },
      {
        type: 'card',
        title: '1.7–1.9 高维波动方程、波传播衰减与能量不等式',
        tags: ['高维公式', '能量'],
        markdown: `- **径向拉普拉斯**：$\\Delta u(r)=u_{rr}+\\dfrac{N-1}{r}u_r$；3D 令 $v=rM_u$ 化为 $v_{tt}=a^2 v_{rr}$。
- **球平均法引理**：$M_h(x,r)=\\dfrac{1}{4\\pi r^2}\\iint_{\\partial B_r(x)}h\\,d_r\\sigma$ 满足 $\\Delta M_h=(M_h)_{rr}+\\dfrac{2}{r}(M_h)_r$、$M_h|_{r=0}=h,\\;(M_h)_r|_{r=0}=0$。
- **三维泊松公式**（$\\varphi\\in C^3,\\;\\psi\\in C^2$）：
  $$u(x,t)=\\frac{\\partial}{\\partial t}\\left[\\frac{1}{4\\pi a^2 t}\\iint_{\\partial B_{at}(x)}\\varphi\\,dS\\right]+\\frac{1}{4\\pi a^2 t}\\iint_{\\partial B_{at}(x)}\\psi\\,dS=\\frac{\\partial}{\\partial t}\\big(tM_\\varphi(x,at)\\big)+tM_\\psi(x,at)$$
- **二维泊松公式（降维法）**（圆盘 $\\Sigma_{at}(x):(\\xi_1-x_1)^2+(\\xi_2-x_2)^2\\le(at)^2$）：
  $$u(x,t)=\\frac{1}{2\\pi a}\\left[\\frac{\\partial}{\\partial t}\\iint_{\\Sigma_{at}(x)}\\frac{\\varphi(\\xi_1,\\xi_2)\\,d\\xi_1d\\xi_2}{\\sqrt{(at)^2-|\\xi-x|^2}}+\\iint_{\\Sigma_{at}(x)}\\frac{\\psi(\\xi_1,\\xi_2)\\,d\\xi_1d\\xi_2}{\\sqrt{(at)^2-|\\xi-x|^2}}\\right]$$
- **波传播与衰减**：紧支集 $\\operatorname{supp} f=\\overline{\\{x\\mid f(x)\\ne 0\\}}$；3D 泊松公式展开为 $u(M,t)=\\frac{1}{4\\pi a^2 t^2}\\iint_{\\partial B_{at}(M)}[t\\psi+\\varphi+\\nabla\\varphi\\cdot\\overrightarrow{MM'}]\\,dS_{M'} \\implies |u|\\le Ct^{-1}$（1D 无衰减 $|u|\\le C$；$N$ 维 $t^{-\\frac{N-1}{2}}$）。
- **能量不等式（先验估计）**：$E(t)+E_0(t)\\le C_1(T)\\left[E_0(0)+E(0)+\\int_0^T\\iint_\\Omega f^2\\,dxdy\\,d\\tau\\right]$（积分因子 $I(t)=e^{-t}$）；2D 柯西问题特征锥 $E(\\Omega_t)\\le E(\\Omega_0)$，$E(\\Omega_t)+E_0(\\Omega_t)\\le C[E(\\Omega_0)+E_0(\\Omega_0)]$。`
      }
    ]
  },

  // =========================================================================
  // 第二章：热传导方程
  // =========================================================================
  {
    id: 'ch2-heat',
    group: 'chapter',
    groupLabel: '分章知识点',
    badge: '第二章 · 热传导方程',
    title: '第二章：热传导方程',
    subtitle: '导出与扩散法则 · 分离变量 · 傅里叶变换与热核 · 极值原理 · 衰减估计',
    examHot: true,
    relatedKPs: [
      '傅里叶变换的定义、性质与计算',
      '热传导方程初值问题与泊松公式',
      '热传导方程极值原理与唯一性/稳定性',
      '热传导方程解的指数衰减性',
      '分离变量法解热传导方程初边值问题'
    ],
    blocks: [
      {
        type: 'card',
        title: '2.1–2.3 方程导出、扩散法则与分离变量存在性',
        tags: ['建模', 'Robin'],
        markdown: `- **热传导方程**：傅里叶定律 $dQ=-k\\dfrac{\\partial u}{\\partial\\vec{n}}dSdt \\implies u_t=a^2\\Delta u+f$（$a^2=\\frac{k}{c\\rho}$，$f>0$ 热源，$f<0$ 冷源）。
- **非线性扩散拓展**：$u_t=a^2\\operatorname{div}(k\\nabla u)$：
  - $k=m u^{m-1}\\implies u_t=a^2\\Delta u^m$（$m>1$ 退化/慢扩散，$0<m<1$ 奇异/快扩散）；
  - $k=|\\nabla u|^{p-2}\\implies u_t=a^2\\Delta_p u$（$p>2$ 退化/慢扩散，$1<p<2$ 奇异/快扩散）。
- **第三类边界分离变量**：正交性 $(\\lambda_m-\\lambda_n)\\int_0^l X_m X_n\\,dx=[X_n'X_m-X_m'X_n]_0^l=0$；归一化 $M_k=\\dfrac{l}{2}+\\dfrac{\\sigma}{2(\\sigma^2+\\lambda_k)}$；$\\varphi$ 仅需有界即在 $t>0$ 绝对一致收敛可逐项求导。`
      },
      {
        type: 'card',
        title: '2.4 Fourier 变换、热核与柯西/半无界问题解',
        tags: ['高频计算'],
        markdown: `- **广义积分与主值**：$\\text{C.P.}\\int_{-\\infty}^{+\\infty}f(x)\\,dx=\\lim_{R\\to+\\infty}\\int_{-R}^R f(x)\\,dx$；绝对可积 $\\int_{-\\infty}^{+\\infty}|f(x)|\\,dx<\\infty$。
- **Fourier 变换存在条件**：$(-\\infty,+\\infty)$ 上有定义、$C^1$、绝对可积。
- **定义（$\\frac{1}{2\\pi}$ 仅在逆变换；$N$ 维逆变换为 $\\frac{1}{(2\\pi)^N}$）**：
  $$F[f(x)]=g(\\lambda)=\\int_{-\\infty}^{+\\infty}f(\\xi)e^{-i\\lambda\\xi}\\,d\\xi, \\qquad F^{-1}[g(\\lambda)]=\\frac{1}{2\\pi}\\int_{-\\infty}^{+\\infty}g(\\lambda)e^{i\\lambda x}\\,d\\lambda$$

| 性质 | 公式 |
| :--- | :--- |
| 线性 | $F[\\alpha_1 f_1+\\alpha_2 f_2]=\\alpha_1 F[f_1]+\\alpha_2 F[f_2]$ |
| 卷积 / 乘积 | $F[f_1*f_2]=F[f_1]\\cdot F[f_2]$；$F[f_1\\cdot f_2]=\\dfrac{1}{2\\pi}\\big(F[f_1]*F[f_2]\\big)$ |
| 导数 / 像导数 | $F[f^{(n)}(x)]=(i\\lambda)^n F[f(x)]$；$F[-ix\\,f(x)]=\\dfrac{d}{d\\lambda}F[f(x)]$ |
| 常用对 | $F[e^{-a|x|}]=\\dfrac{2a}{a^2+\\lambda^2}\\;(a>0)$；$F[e^{-a^2 x^2}]=\\dfrac{\\sqrt{\\pi}}{a}e^{-\\frac{\\lambda^2}{4a^2}}$ |

- **热核与柯西问题解**：$K(x,t)=F^{-1}[e^{-a^2\\lambda^2 t}]=\\dfrac{1}{2a\\sqrt{\\pi t}}e^{-\\frac{x^2}{4a^2 t}}$（$\\int_{-\\infty}^{+\\infty}K\\,dx=1$）；
  - **CP(I)**（$\\varphi$ 有界连续）：$u(x,t)=\\dfrac{1}{2a\\sqrt{\\pi t}}\\int_{-\\infty}^{+\\infty}\\varphi(\\xi)e^{-\\frac{(\\xi-x)^2}{4a^2 t}}\\,d\\xi=\\dfrac{1}{\\sqrt{\\pi}}\\int_{-\\infty}^{+\\infty}\\varphi(x+2a\\sqrt{t}\\,\\eta)e^{-\\eta^2}\\,d\\eta$；
  - **CP(II)**（Duhamel）：$u(x,t)=\\dfrac{1}{2a\\sqrt{\\pi}}\\int_0^t\\int_{-\\infty}^{+\\infty}\\dfrac{f(\\xi,\\tau)}{\\sqrt{t-\\tau}}e^{-\\frac{(\\xi-x)^2}{4a^2(t-\\tau)}}\\,d\\xi\\,d\\tau$；
  - **半无界（$x>0$）**：$u(0,t)=0$ 用奇延拓（核相减 $e^{-\\frac{(x-\\xi)^2}{4a^2 t}}-e^{-\\frac{(x+\\xi)^2}{4a^2 t}}$），$u_x(0,t)=0$ 用偶延拓（核相加 $+$）。`
      },
      {
        type: 'card',
        title: '2.5–2.7 极值原理与衰减估计',
        tags: ['极值 & 衰减'],
        markdown: `- **弱极值原理**：矩形 $R_T=\\{\\alpha\\le x\\le\\beta,\\;0\\le t\\le T\\}$ 上满足 $u_t=a^2 u_{xx}$（或 $u_t\\le a^2 u_{xx}$ 对极大值），则 $\\max_{R_T}u=\\max_{\\Gamma_T}u$、$\\min_{R_T}u=\\min_{\\Gamma_T}u$（$\\Gamma_T$ 为底边+两侧抛物边界）。
- **两类衰减**：
  - **有界域 IBVP**：指数衰减 $|u(x,t)|\\le C e^{-\\lambda_1 a^2 t}$（边界条件不改变衰减阶，仅改变 $\\lambda_1$）；
  - **无界域 CP**：$\\varphi$ 有界连续且 $\\varphi\\in L^1(\\mathbb{R})$ 时，代数衰减 $|u(x,t)|\\le C t^{-\\frac{1}{2}}$（$N$ 维 $t^{-\\frac{N}{2}}$）。`
      }
    ]
  },

  // =========================================================================
  // 第三章：调和方程
  // =========================================================================
  {
    id: 'ch3-harmonic',
    group: 'chapter',
    groupLabel: '分章知识点',
    badge: '第三章 · 调和方程',
    title: '第三章：调和方程',
    subtitle: '内外问题 · 变分原理 · 格林公式 · 平均值与极值 · 格林函数与静电原像法 · 强极值与 NBVP 唯一性',
    examHot: true,
    relatedKPs: [
      '调和方程内/外边值问题提法与适定性',
      '调和函数基本解与格林公式/积分表达式',
      '调和函数平均值公式与极值原理',
      '格林函数性质与静电源法（镜像法）',
      '调和方程能量积分法与唯一性'
    ],
    blocks: [
      {
        type: 'card',
        title: '3.1–3.3 位势、内外边值问题、变分原理',
        tags: ['核心公式'],
        markdown: `- **方程与特解**：调和方程 $\\Delta u=0$；泊松方程 $-\\Delta u=f$；体位势 $\\varphi=\\iiint_\\Omega\\frac{\\rho}{r}\\,dV$（$\\rho$ 满足 Hölder 条件 $|f(x)-f(y)|\\le L|x-y|^\\alpha$）满足 $-\\Delta\\varphi=4\\pi\\rho$，故 $-\\Delta u=f$ 特解为 $u=\\dfrac{1}{4\\pi}\\iiint_\\Omega\\dfrac{f}{r}\\,dV$。
- **外问题无无穷远条件失唯一反例**（$\\Delta u=0$ 于 $\\overline{B_1(0)}^c,\\;u|_{\\partial B_1}=1$）：3D 有 $u\\equiv 1$ 与 $\\frac{1}{r}$（补 $\\lim_{r\\to\\infty}u=0$ 唯一）；2D 有 $u\\equiv 1$ 与 $\\ln\\frac{1}{r}+1$（补有界唯一）。
- **Dirichlet 变分原理**：$J[u]=\\iint_\\Omega(\\frac{1}{2}|\\nabla u|^2-fu)\\,dxdy$，容许集 $V_0=\\{v\\in C^2(\\Omega)\\cap C^1(\\bar{\\Omega})\\mid v|_{\\Gamma}=0\\}$，则 $\\min_{v\\in V_0}J(v)=J(u) \\iff -\\Delta u=f,\\;u|_{\\partial\\Omega}=0$。`
      },
      {
        type: 'card',
        title: '3.4 格林公式、基本积分公式、平均值定理与极值原理',
        tags: ['格林公式'],
        markdown: `- **第一格林公式**：$\\iiint_\\Omega u\\Delta v\\,dV=\\iint_{\\partial\\Omega}u\\dfrac{\\partial v}{\\partial\\vec{n}}\\,dS-\\iiint_\\Omega\\nabla u\\cdot\\nabla v\\,dV$。
- **第二格林公式**：$\\iiint_\\Omega(u\\Delta v-v\\Delta u)\\,dV=\\iint_{\\partial\\Omega}\\left(u\\dfrac{\\partial v}{\\partial\\vec{n}}-v\\dfrac{\\partial u}{\\partial\\vec{n}}\\right)dS$；取 $v\\equiv 1 \\implies$ **NBVP 有解必要条件 $\\iint_{\\partial\\Omega}f\\,dS=0$**。
- **基本积分公式（3D 基本解 $\\frac{1}{r_{MM_0}}$，2D 基本解 $\\ln\\frac{1}{r_{MM_0}}$）**：
  - 3D（$-\\Delta u=f$，$M_0\\in\\Omega$）：$u(M_0)=-\\dfrac{1}{4\\pi}\\iint_{\\partial\\Omega}\\left(u\\dfrac{\\partial\\frac{1}{r_{MM_0}}}{\\partial\\vec{n}}-\\dfrac{1}{r_{MM_0}}\\dfrac{\\partial u}{\\partial\\vec{n}}\\right)dS+\\dfrac{1}{4\\pi}\\iiint_\\Omega\\dfrac{f}{r_{MM_0}}\\,dV$（若 $\\Delta u=f$ 则体积分前取负号；$\\Delta u=0$ 时按 $M_0\\in\\Omega / \\partial\\Omega / \\notin\\bar{\\Omega}$ 边界系数依次为 $-\\frac{1}{4\\pi},\\;-\\frac{1}{2\\pi},\\;0$）；
  - 2D（$\\Delta u=0$）：对应系数为 $-\\frac{1}{2\\pi},\\;-\\frac{1}{\\pi},\\;0$。
- **平均值定理**：$u(M_0)=\\dfrac{1}{4\\pi a^2}\\iint_{\\partial B_a(M_0)}u\\,dS$（2D 为 $\\dfrac{1}{2\\pi a}\\int_{\\partial D_a}u\\,ds$）；推出有界域极值原理 $\\max_{\\bar{\\Omega}}u=\\max_{\\partial\\Omega}u$、比较原理及内外 DBVP 唯一稳定性。`
      },
      {
        type: 'card',
        title: '3.5–3.6 格林函数、Dirac $\\delta$ 函数与静电原像法四大区域总表',
        tags: ['必背总表'],
        markdown: `- **格林函数**：3D $G(M,M_0)=\\dfrac{1}{4\\pi r_{MM_0}}-g$，2D $G=\\dfrac{1}{2\\pi}\\ln\\dfrac{1}{r_{MM_0}}-g$（$\\Delta g=0,\\;G|_{\\partial\\Omega}=0$）；DBVP 解 $u(M_0)=-\\iint_{\\partial\\Omega}f\\dfrac{\\partial G}{\\partial\\vec{n}}\\,dS$。
- **五大性质**：① $\\Delta G=0\\;(M\\ne M_0)$；② $G|_{\\partial\\Omega}=0$；③ $0<G<\\text{基本解}$；④ 对称性 $G(M_1,M_2)=G(M_2,M_1)$（由 $-\\Delta G=\\delta_{M_0}$ 及第二格林公式证）；⑤ $\\iint_{\\partial\\Omega}\\dfrac{\\partial G}{\\partial\\vec{n}}\\,dS=-1$。

| 区域 | 像点 $M_1$ 与像电荷 $Q$ | 格林函数 $G(M,M_0)$ | $\\left.\\dfrac{\\partial G}{\\partial\\vec{n}}\\right|_{\\partial\\Omega}$ | 泊松积分公式 |
| :--- | :--- | :--- | :--- | :--- |
| **3D 球域** $B_R(0)$ | $\\rho_1=\\dfrac{R^2}{\\rho_0},\\;Q=\\dfrac{R}{\\rho_0}$ | $\\dfrac{1}{4\\pi}\\left(\\dfrac{1}{r_{MM_0}}-\\dfrac{R}{\\rho_0 r_{MM_1}}\\right)$ | $-\\dfrac{R^2-\\rho_0^2}{4\\pi R(R^2+\\rho_0^2-2R\\rho_0\\cos\\gamma)^{3/2}}$ | $\\dfrac{R(R^2-\\rho_0^2)}{4\\pi}\\int_0^{2\\pi}\\int_0^\\pi\\dfrac{f\\sin\\theta\\,d\\theta d\\varphi}{(R^2+\\rho_0^2-2R\\rho_0\\cos\\gamma)^{3/2}}$ |
| **3D 上半空间** $z>0$ | $(x_0,y_0,-z_0),\\;Q=1$ | $\\dfrac{1}{4\\pi}\\left(\\dfrac{1}{r_{MM_0}}-\\dfrac{1}{r_{MM_1}}\\right)$ | $-\\dfrac{z_0}{2\\pi[(x-x_0)^2+(y-y_0)^2+z_0^2]^{3/2}}$ | $\\dfrac{z_0}{2\\pi}\\iint_{\\mathbb{R}^2}\\dfrac{f(x,y)\\,dxdy}{[(x-x_0)^2+(y-y_0)^2+z_0^2]^{3/2}}$ |
| **2D 圆域** $r<R$ | $\\rho_1=\\dfrac{R^2}{\\rho_0},\\;Q=\\dfrac{R}{\\rho_0}$ | $\\dfrac{1}{2\\pi}\\left(\\ln\\dfrac{1}{r_{MM_0}}-\\ln\\dfrac{R}{\\rho_0 r_{MM_1}}\\right)$ | $-\\dfrac{R^2-\\rho_0^2}{2\\pi R[R^2+\\rho_0^2-2R\\rho_0\\cos(\\theta-\\theta_0)]}$ | $\\dfrac{1}{2\\pi}\\int_0^{2\\pi}\\dfrac{(R^2-\\rho_0^2)f(\\theta)\\,d\\theta}{R^2+\\rho_0^2-2R\\rho_0\\cos(\\theta-\\theta_0)}$ |
| **2D 上半平面** $y>0$ | $(x_0,-y_0),\\;Q=1$ | $\\dfrac{1}{2\\pi}\\left(\\ln\\dfrac{1}{r_{MM_0}}-\\ln\\dfrac{1}{r_{MM_1}}\\right)$ | $-\\dfrac{y_0}{\\pi[(x-x_0)^2+y_0^2]}$ | $\\dfrac{y_0}{\\pi}\\int_{-\\infty}^{+\\infty}\\dfrac{f(x)\\,dx}{(x-x_0)^2+y_0^2}$ |`
      },
      {
        type: 'card',
        title: '3.7–3.8 强极值原理（内切球条件）与 NBVP 唯一性',
        tags: ['唯一性'],
        markdown: `- **强极值原理（Hopf 引理）**：$\\Omega$ 满足内切球条件，$u\\not\\equiv C$ 调和，取**内法向** $\\vec{n}$（或内斜向 $\\vec{\\nu}$）：
  $$u(M_0)\\text{ 极小}\\iff u(M)>u(M_0)\\implies \\frac{\\partial u(M_0)}{\\partial\\vec{n}}>0; \\qquad u(M_0)\\text{ 极大}\\iff u(M)<u(M_0)\\implies \\frac{\\partial u(M_0)}{\\partial\\vec{n}}<0$$
  （若改取**外法向**，不等号方向相反；障碍函数 $v(r)=e^{-ar^2}-e^{-aR^2}$）。
- **NBVP 唯一性**：内问题解差一常数唯一（$u_1-u_2\\equiv C$）；外问题配 $\\lim_{r\\to\\infty}u=0$ 绝对唯一（$u_1\\equiv u_2$）；能量法 $J(u)=\\frac{1}{2}\\iiint_\\Omega|\\nabla u|^2dV=\\frac{1}{2}\\iint_{\\partial\\Omega}u\\frac{\\partial u}{\\partial\\vec{n}}dS$ 亦可证，但要求 $u\\in C^2(\\Omega)\\cap C^1(\\bar{\\Omega})$ 比强极值原理更强。`
      }
    ]
  },

  // =========================================================================
  // 第四章：PDE 的分类与总结（含极坐标分离变量）
  // =========================================================================
  {
    id: 'ch4-classify',
    group: 'chapter',
    groupLabel: '分章知识点',
    badge: '第四章 · PDE 分类与总结',
    title: '第四章：二阶线性 PDE 分类、化标准型与极坐标分离变量',
    subtitle: '判别式分类 · 七步口诀「截换分反导代解」 · 变型方程汇总 · 极坐标分离变量',
    examHot: true,
    relatedKPs: [
      '二阶线性偏微分方程的分类',
      '二阶偏微分方程化为标准形式',
      '分离变量法解拉普拉斯方程边值问题'
    ],
    blocks: [
      {
        type: 'card',
        title: '4.1–4.2 二元二阶线性方程分类与化标准型总表',
        tags: ['必考', '七步口诀'],
        markdown: `一般形式 $a_{11}u_{xx}+2a_{12}u_{xy}+a_{22}u_{yy}+b_1u_x+b_2u_y+cu=f$，判别式 **$\\Delta=a_{12}^2-a_{11}a_{22}$**，特征方程 **$a_{11}(dy)^2-2a_{12}\\,dxdy+a_{22}(dx)^2=0$**（变换雅可比 $J=\\xi_x\\eta_y-\\xi_y\\eta_x\\ne 0$）：

| 类型 | 判别式 | 特征积分族 | 变量代换 $(\\xi,\\eta)$ | 标准形式 |
| :--- | :---: | :--- | :--- | :--- |
| **双曲型** | $\\Delta>0$ | $\\varphi_1(x,y)=c,\\;\\varphi_2(x,y)=c$ | $\\xi=\\varphi_1,\\;\\eta=\\varphi_2$ | $u_{\\xi\\eta}=Au_\\xi+Bu_\\eta+Cu+D$（或 $u_{\\alpha\\alpha}-u_{\\beta\\beta}=\\cdots$） |
| **抛物型** | $\\Delta=0$ | 重特征族 $\\varphi_1(x,y)=c$ | $\\xi=\\varphi_1$，任选独立 $\\eta=\\varphi_2$ | $u_{\\eta\\eta}=Au_\\xi+Bu_\\eta+Cu+D$ |
| **椭圆型** | $\\Delta<0$ | $\\varphi_1(x,y)\\pm i\\varphi_2(x,y)=c$ | $\\xi=\\operatorname{Re}\\varphi=\\varphi_1,\\;\\eta=\\operatorname{Im}\\varphi=\\varphi_2$ | $u_{\\xi\\xi}+u_{\\eta\\eta}=Au_\\xi+Bu_\\eta+Cu+D$ |

- **七步解题口诀**：**（1）截**（取二阶主部）→ **（2）换**（$u_{xx}\\to dy^2,\\;u_{yy}\\to dx^2,\\;u_{xy}\\to -dxdy$）→ **（3）分**（算 $\\Delta=a_{12}^2-a_{11}a_{22}$ 定类型）→ **（4）反**（解特征 ODE 得 $\\xi,\\eta$）→ **（5）导**（链式法则算一二阶偏导）→ **（6）代**（代入化标准型）→ **（7）解**。`
      },
      {
        type: 'card',
        title: '4.3 高频化标准型典型方程速查',
        tags: ['高频原题'],
        markdown: `| 原方程 | 区域与类型 | 特征变换 $(\\xi,\\eta)$ | 标准形式 |
| :--- | :--- | :--- | :--- |
| $y^2u_{xx}-x^2u_{yy}=0$ | $x\\ne 0,y\\ne 0$ 双曲 | $\\xi=\\frac{1}{2}(y^2+x^2),\\;\\eta=\\frac{1}{2}(y^2-x^2)$ | $u_{\\xi\\eta}=\\dfrac{\\eta}{2(\\xi^2-\\eta^2)}u_\\xi-\\dfrac{\\xi}{2(\\xi^2-\\eta^2)}u_\\eta$ |
| $x^2u_{xx}+2xyu_{xy}+y^2u_{yy}=0$ | $x\\ne 0,y\\ne 0$ 抛物 | $\\xi=\\frac{y}{x},\\;\\eta=y$ | $u_{\\eta\\eta}=0$ |
| $u_{xx}+x^2u_{yy}=0$ | $x>0$ 椭圆 | $\\xi=y,\\;\\eta=\\frac{1}{2}x^2$ | $u_{\\xi\\xi}+u_{\\eta\\eta}=-\\dfrac{1}{2\\eta}u_\\eta$ |
| **$yu_{xx}+u_{yy}=0$**（特里科米） | $y>0$ 椭圆；$y=0$ 抛物；$y<0$ 双曲 | $y>0$：$\\xi=x,\\;\\eta=\\frac{2}{3}y^{3/2}$<br>$y<0$：$\\xi,\\eta=x\\mp\\frac{2}{3}(-y)^{3/2}$ | $y>0$：$u_{\\xi\\xi}+u_{\\eta\\eta}=-\\dfrac{1}{3\\eta}u_\\eta$<br>$y<0$：$u_{\\xi\\eta}=\\dfrac{1}{6(\\xi-\\eta)}(u_\\xi-u_\\eta)$ |
| **$u_{xx}+yu_{yy}=0$** | $y>0$ 椭圆；$y=0$ 抛物；$y<0$ 双曲 | $y>0$：$\\xi=x,\\;\\eta=2\\sqrt{y}$<br>$y<0$：$\\xi,\\eta=x\\pm\\frac{2}{3}(-y)^{3/2}$ | $y>0$：$u_{\\xi\\xi}+u_{\\eta\\eta}+\\dfrac{1}{\\eta}u_\\eta=0$<br>$y<0$：$u_{\\xi\\eta}-\\dfrac{1}{6(\\xi-\\eta)}(u_\\xi-u_\\eta)=0$ |`
      },
      {
        type: 'card',
        title: '附：极坐标 Laplace 方程 $\\Delta u=u_{rr}+\\frac{1}{r}u_r+\\frac{1}{r^2}u_{\\theta\\theta}=0$ 分离变量',
        tags: ['欧拉方程'],
        markdown: `令 $u=R(r)\\Theta(\\theta)\\implies \\Theta''+\\lambda\\Theta=0,\\;r^2R''+rR'-\\lambda R=0$：

| 区域 | 角度条件 | $\\lambda_k$ 与 $\\Theta_k(\\theta)$ | 径向通解 $R_k(r)$ | 有界取舍 |
| :--- | :--- | :--- | :--- | :--- |
| **圆内 $r<R$** | 周期 $\\Theta(\\theta+2\\pi)=\\Theta(\\theta)$ | $\\lambda_k=k^2\\;(k\\ge 0)$，$\\{1,\\cos k\\theta,\\sin k\\theta\\}$ | $k=0$：$C_0+D_0\\ln r$<br>$k\\ge 1$：$C_k r^k+D_k r^{-k}$ | 舍 $\\ln r,\\;r^{-k}$ |
| **圆外 $r>R$** | 周期条件 | 同上 | 同上 | 舍 $\\ln r,\\;r^k$ |
| **圆环 $R_1<r<R_2$** | 周期条件 | 同上 | 全保留 | 内外边界联立 |
| **扇形 $0<\\theta<\\alpha$** | $\\theta=0,\\alpha$ 齐次 D/N | 类比 1D（如 D–D：$\\lambda_k=(\\frac{k\\pi}{\\alpha})^2$） | $C_k r^{\\sqrt{\\lambda_k}}+D_k r^{-\\sqrt{\\lambda_k}}$ | 圆心有界舍负幂 |`
      }
    ]
  }
];
