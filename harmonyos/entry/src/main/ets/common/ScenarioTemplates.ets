/** 大众化建项模板（鸿蒙端）：与后端 lib/templates/scenarioTemplates.ts 同源，映射到既有 ProjectScenario 枚举。 */

export const VALID_PROJECT_SCENARIOS: string[] = ['COURSE_DESIGN', 'RESEARCH', 'COMPETITION', 'INNOVATION', 'LAB_TASK'];

export class ScenarioTemplate {
  id: string = '';
  label: string = '';
  scenario: string = '';
  titleHint: string = '';
  goalHint: string = '';
  phaseHint: string = '';
  firstAction: string = '';

  constructor(id: string, label: string, scenario: string, titleHint: string, goalHint: string, phaseHint: string, firstAction: string) {
    this.id = id;
    this.label = label;
    this.scenario = scenario;
    this.titleHint = titleHint;
    this.goalHint = goalHint;
    this.phaseHint = phaseHint;
    this.firstAction = firstAction;
  }
}

export const SCENARIO_TEMPLATES: ScenarioTemplate[] = [
  new ScenarioTemplate('THESIS', '论文 / 毕业设计', 'RESEARCH', '毕业论文：实验与写作',
    '完成论文初稿并通过中期检查', '先锁定期刊或答辩要求，再安排实验与写作节奏', '列出论文要求与截止时间，确定本周要跑的实验'),
  new ScenarioTemplate('JOB_HUNT', '求职 / 实习', 'LAB_TASK', '秋招求职准备',
    '拿下目标岗位的面试机会', '先定目标岗位与投递节奏，再准备简历与面试', '整理目标岗位清单，完成一版针对性简历'),
  new ScenarioTemplate('COMPETITION', '竞赛 / 比赛', 'COMPETITION', '创新竞赛作品开发',
    '完成可演示的作品并提交参赛材料', '先确认评审口径，再拆分原型、材料与答辩', '读取赛题与评审标准，列出作品最小可演示版本'),
  new ScenarioTemplate('WORK_PROJECT', '工作 / 产品项目', 'INNOVATION', '产品迭代项目',
    '按期交付可验收的版本', '先对齐验收标准与依赖，再安排里程碑', '写下本版本的验收标准与需要协同的人'),
  new ScenarioTemplate('EXAM_PREP', '考试 / 课程复习', 'COURSE_DESIGN', '期末复习计划',
    '覆盖全部考点并完成两轮模拟', '先盘点考点与薄弱项，再安排复习与模拟', '列出考试范围与最薄弱的三个考点'),
  new ScenarioTemplate('LIFE_MILESTONE', '生活 / 个人里程碑', 'LAB_TASK', '个人里程碑计划',
    '在计划时间内完成这件重要的事', '先明确里程碑与可投入时间，再拆成每周一步', '写下里程碑日期，以及本周可以推进的最小一步')
];
