/**
 * 大众化建项模板：6 类常见个人项目心智，0 破坏地映射到既有 Prisma `ProjectScenario` 枚举。
 *
 * 数据库枚举保持不变（历史数据兼容），新增的大众叙事只存在于引导层：
 * 用户选择模板后只预填 scenario、标题/目标占位提示与首个建议行动。
 */

export const PROJECT_SCENARIO_VALUES = ["COURSE_DESIGN", "RESEARCH", "COMPETITION", "INNOVATION", "LAB_TASK"] as const;

export type ProjectScenarioValue = (typeof PROJECT_SCENARIO_VALUES)[number];

export type ScenarioTemplateId = "THESIS" | "JOB_HUNT" | "COMPETITION" | "WORK_PROJECT" | "EXAM_PREP" | "LIFE_MILESTONE";

export interface ScenarioTemplate {
  id: ScenarioTemplateId;
  label: string;
  scenario: ProjectScenarioValue;
  titleHint: string;
  goalHint: string;
  phaseHint: string;
  firstAction: string;
}

export const SCENARIO_TEMPLATES: ScenarioTemplate[] = [
  {
    id: "THESIS",
    label: "论文 / 毕业设计",
    scenario: "RESEARCH",
    titleHint: "毕业论文：实验与写作",
    goalHint: "完成论文初稿并通过中期检查",
    phaseHint: "先锁定期刊或答辩要求，再安排实验与写作节奏",
    firstAction: "列出论文要求与截止时间，确定本周要跑的实验",
  },
  {
    id: "JOB_HUNT",
    label: "求职 / 实习",
    scenario: "LAB_TASK",
    titleHint: "秋招求职准备",
    goalHint: "拿下目标岗位的面试机会",
    phaseHint: "先定目标岗位与投递节奏，再准备简历与面试",
    firstAction: "整理目标岗位清单，完成一版针对性简历",
  },
  {
    id: "COMPETITION",
    label: "竞赛 / 比赛",
    scenario: "COMPETITION",
    titleHint: "创新竞赛作品开发",
    goalHint: "完成可演示的作品并提交参赛材料",
    phaseHint: "先确认评审口径，再拆分原型、材料与答辩",
    firstAction: "读取赛题与评审标准，列出作品最小可演示版本",
  },
  {
    id: "WORK_PROJECT",
    label: "工作 / 产品项目",
    scenario: "INNOVATION",
    titleHint: "产品迭代项目",
    goalHint: "按期交付可验收的版本",
    phaseHint: "先对齐验收标准与依赖，再安排里程碑",
    firstAction: "写下本版本的验收标准与需要协同的人",
  },
  {
    id: "EXAM_PREP",
    label: "考试 / 课程复习",
    scenario: "COURSE_DESIGN",
    titleHint: "期末复习计划",
    goalHint: "覆盖全部考点并完成两轮模拟",
    phaseHint: "先盘点考点与薄弱项，再安排复习与模拟",
    firstAction: "列出考试范围与最薄弱的三个考点",
  },
  {
    id: "LIFE_MILESTONE",
    label: "生活 / 个人里程碑",
    scenario: "LAB_TASK",
    titleHint: "个人里程碑计划",
    goalHint: "在计划时间内完成这件重要的事",
    phaseHint: "先明确里程碑与可投入时间，再拆成每周一步",
    firstAction: "写下里程碑日期，以及本周可以推进的最小一步",
  },
];

export function scenarioTemplateById(id: string): ScenarioTemplate | undefined {
  return SCENARIO_TEMPLATES.find((template) => template.id === id);
}
