/** 行动生命周期纯函数契约：可执行的状态迁移、服务端状态映射与编辑校验。 */

export type ActionTransition = 'IN_PROGRESS' | 'BLOCKED' | 'TODO' | 'CANCELLED';

export const ACTION_EDIT_TITLE_MAX: number = 80;
export const ACTION_EDIT_DESCRIPTION_MAX: number = 2000;

/**
 * 允许的迁移。DONE 已带完成回执并写入复盘链，不允许回退覆盖 resultCardId；
 * CANCELLED 同样视为终态。
 */
export function allowedActionTransitions(status: string): ActionTransition[] {
  if (status === 'TODO') return ['IN_PROGRESS', 'BLOCKED', 'CANCELLED'];
  if (status === 'BLOCKED') return ['IN_PROGRESS', 'TODO', 'CANCELLED'];
  if (status === 'DOING') return ['BLOCKED', 'CANCELLED'];
  return [];
}

/** UI 迁移名映射到服务端 ActionStatus 枚举值（INTERNAL：进行中对应 DOING）。 */
export function actionStatusForTransition(transition: ActionTransition): string {
  if (transition === 'IN_PROGRESS') return 'DOING';
  return transition;
}

export function transitionLabel(transition: ActionTransition): string {
  if (transition === 'IN_PROGRESS') return '开始 / 恢复进行';
  if (transition === 'BLOCKED') return '标记阻塞';
  if (transition === 'TODO') return '放回待办';
  return '取消行动';
}

/** 二次确认文案：阻塞与取消都不静默执行。 */
export function transitionConfirmMessage(transition: ActionTransition, title: string): string {
  if (transition === 'BLOCKED') return `把「${title}」标记为阻塞？之后可以恢复进行。`;
  if (transition === 'CANCELLED') return `取消「${title}」？取消后不能直接恢复为进行中。`;
  return '';
}

/** 编辑校验：标题必填且有上限，说明不能无限长。 */
export function validateActionEditInput(title: string, description: string): string {
  const cleanTitle = title.trim();
  if (cleanTitle === '') return '请填写行动标题';
  if (cleanTitle.length > ACTION_EDIT_TITLE_MAX) return `行动标题需在 ${ACTION_EDIT_TITLE_MAX} 字以内`;
  if (description.trim().length > ACTION_EDIT_DESCRIPTION_MAX) return '行动说明需在 2000 字以内';
  return '';
}

/** 截止日输入（YYYY-MM-DD）→ 北京时间当天结束的 ISO 时间；非法输入返回空字符串。 */
export function dueAtIsoFromDateInput(value: string): string {
  const clean = value.trim();
  if (clean === '') return '';
  const parsed = Date.parse(`${clean}T23:59:59+08:00`);
  if (Number.isNaN(parsed)) return '';
  return new Date(parsed).toISOString();
}
