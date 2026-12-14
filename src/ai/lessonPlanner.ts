export interface LessonInput {
  topic: string;
  audience: string;
  minutes: number;
  content: string;
  effects: string;
}
export function planLesson(input: LessonInput, canvas: { width: number; height: number }) {
  if (!input.topic.trim()) throw Error('请填写课件主题');
  if (!Number.isInteger(input.minutes) || input.minutes < 1 || input.minutes > 240)
    throw Error('课时须为1–240分钟');
  const points = input.content
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const effects = input.effects
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (points.length > 30 || effects.length > 30)
    throw Error('内容要点和效果各最多30条，请合并相近条目');
  const units = points.length ? points : [`${input.topic.trim()}的核心概念与关键步骤`];
  const pages: { title: string; content: string; effect: string }[] = [
    {
      title: `${input.topic.trim()}：情境与目标`,
      content: `面向${input.audience.trim() || '一般学习者'}，设计一个与主题相关的导入问题，列出本课学习目标和所需前置知识。`,
      effect: '按教学顺序逐步呈现目标，不自动泄露答案。',
    },
  ];
  // Each requested content/effect is retained verbatim; longer lessons get a practice page per unit.
  const practiceEach = input.minutes >= units.length * 6 + 4;
  for (const [i, unit] of units.entries()) {
    pages.push({
      title: `要点 ${i + 1}：${unit}`,
      content: `讲解以下要点：${unit}。提供简短解释、一个具体例子和可视化布局；只使用可核实事实，材料不足处标记待补充。`,
      effect: effects[i] || '讲解内容单击逐步出现，避免单页信息过密。',
    });
    if (practiceEach)
      pages.push({
        title: `练习 ${i + 1}：${unit}`,
        content: `围绕“${unit}”设计一道检查理解的题目，包含提问、解题提示、答案与反馈，答案初始隐藏。`,
        effect: '点击“查看答案”触发答案出现，点击不应误触翻页。',
      });
  }
  for (let i = units.length; i < effects.length; i++)
    pages.push({
      title: `效果演示 ${i + 1}`,
      content: `围绕“${input.topic.trim()}”准备实现该效果所需的文字、对象与操作说明；明确触发对象、目标对象、初始状态和结束状态。`,
      effect: effects[i],
    });
  if (!practiceEach)
    pages.push({
      title: '理解检查',
      content: `综合检查${units.join('、')}，给出练习、提示和答案。`,
      effect: '答案初始隐藏，点击按钮后显示。',
    });
  pages.push({
    title: '回顾与迁移',
    content: `归纳${units.join('、')}；设计一个应用问题，并列出课后任务。`,
    effect: '单击依次呈现总结，最后显示课后任务。',
  });
  const prompt = `请按下列分页需求设计一份可在OpenClass Studio中制作的教学课件，补全逐页教学内容与素材清单。不要声称已经生成工程。
输出模式：如果同时提供了OpenClass Studio操作规范与授权上下文，必须以该规范为准，只返回一个json代码块，包含可执行计划或notice，不输出教学方案正文；否则按逐页结构输出教学方案，供教师审核。
主题：${input.topic.trim()}
受众：${input.audience.trim() || '一般学习者'}
总时长：${input.minutes}分钟
画布：${canvas.width} × ${canvas.height} px（所有页面共用）
建议页数：${pages.length}页；这是按要点与课时生成的可编辑初稿。每页平均约${(input.minutes / pages.length).toFixed(1)}分钟，请按教学难度调整分配。
每页请给出：标题、教学目标、完整可用文案、对象布局、素材需求、触发对象与目标、初始可见性、动画步骤/时长/结束策略、讲解建议。遵守以下分页顺序，保留全部用户效果；遇到不明确的条件列为待确认，不自行忽略。
离线约束：图片/音视频/字体必须使用本地可提供素材，不依赖CDN或在线服务。支持文字、局部文字样式、图片、形状、普通动画、自定义关键帧、关键词/热点触发序列及页面跳转；条件变量、AI实时交互、第三方插件尚不支持。无法实现的效果应明确列出可行替代方案供用户选择，不假称完成。
${pages.map((p, i) => `\n第${i + 1}页｜${p.title}\n内容要求：${p.content}\n效果要求：${p.effect}`).join('\n')}

原始内容要点：\n${input.content.trim() || '未提供，请围绕主题提出内容建议，并标注需要确认的事实。'}
原始效果要求：\n${input.effects.trim() || '未指定，采用适度的逐步呈现。'}

无操作上下文时，请在逐页方案末尾汇总所需素材和待确认事项。要生成操作JSON，请使用OpenClass Studio“半自动 AI 辅助”中最新生成的操作规范及授权上下文，将整份分页需求作为用户需求；每批最多50个操作，超出时返回notice建议拆分，不能默默省略页面。`;
  return { pages, prompt };
}
