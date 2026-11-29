import { ReminderCompletionOutcome } from './Reminder';

export class ActionSourceIntervention {
  id: string = '';
  title: string = '';
  triggerType: string = '';
}

export class ActionCardRef {
  id: string = '';
  title: string = '';
}

export class ActionItem {
  id: string = '';
  projectId: string = '';
  title: string = '';
  status: string = '';
  description: string | undefined = undefined;
  priority: number = 3;
  dependencyVersion: number = 1;
  dueAt: string | undefined = undefined;
  resultText: string | undefined = undefined;
  isSimulated: boolean = false;
  sourceInterventionId: string | undefined = undefined;
  sourceCardId: string | undefined = undefined;
  resultCardId: string | undefined = undefined;
  completedAt: string | undefined = undefined;
  createdAt: string = '';
  updatedAt: string = '';
  sourceIntervention: ActionSourceIntervention | undefined = undefined;
  sourceCard: ActionCardRef | undefined = undefined;
  resultCard: ActionCardRef | undefined = undefined;
}

export class ActionsResponse {
  actions: ActionItem[] = [];
}

export class ActionUpdateResponse {
  action: ActionItem = new ActionItem();
}

export class ActionCreateResponse {
  action: ActionItem = new ActionItem();
  reused: boolean = false;
}

/** 完成行动 + 提醒处置的完整响应（服务端 reminderOutcome 为 null 表示没有询问过） */
export class ActionCompleteResponse {
  action: ActionItem = new ActionItem();
  reminderOutcome: ReminderCompletionOutcome | null = null;
  reminderNotice: string | null = null;
}

// ---- F1 行动可行性 ----

export class FeasibilityDependency {
  requirementId: string = '';
  targetKind: string = '';
  targetId: string = '';
  targetTitle: string | null = null;
  hard: boolean = true;
  state: string = 'UNKNOWN';
  note: string = '';
}

export class FeasibilityAssessment {
  actionId: string = '';
  dependencyVersion: number = 1;
  feasibility: string = 'UNKNOWN';
  dependencies: FeasibilityDependency[] = [];
  overdue: boolean = false;
  deadline: string | null = null;
  estimateMinutes: number | null = null;
  estimateNote: string = '';
  assessedAt: string = '';
  summary: string = '';
}

export class FeasibilityRequirementBody {
  targetKind: string = 'action';
  targetId: string = '';
  hard: boolean = true;
  note: string | undefined = undefined;
}

export class FeasibilityInput {
  actionId: string = '';
  addRequirements: FeasibilityRequirementBody[] | undefined = undefined;
  removeRequirementIds: string[] | undefined = undefined;
  expectedVersion: number | undefined = undefined;
  // null = 显式清空估时；undefined = 不修改
  estimatedMinutes: number | null | undefined = undefined;
}

export class ActionCreateInput {
  title: string = '';
  description: string | undefined = undefined;
  priority: number = 3;
}

export class ActionDueAtInput {
  dueAt: string | null = null;
}

export class ActionEditInput {
  title: string = '';
  description: string | null = null;
  dueAt?: string | null;
}
