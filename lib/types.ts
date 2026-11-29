export const knowledgeTypes = [
  "paper_note", "code_issue", "experiment_log", "meeting_note", "idea",
  "task", "risk", "requirement", "reflection",
] as const;

export type KnowledgeTypeValue = (typeof knowledgeTypes)[number];

export const artifactTypes = [
  "weekly_report", "competition_outline", "defense_ppt", "readme",
  "resume_description", "next_week_plan",
] as const;

export type ArtifactTypeValue = (typeof artifactTypes)[number];

export const scenarioOptions = [
  { value: "COURSE_DESIGN", label: "课程设计" },
  { value: "RESEARCH", label: "科研训练" },
  { value: "COMPETITION", label: "学科竞赛" },
  { value: "INNOVATION", label: "创新创业" },
  { value: "LAB_TASK", label: "实验室任务" },
] as const;

export type ProjectScenarioValue = (typeof scenarioOptions)[number]["value"];

export function getScenarioColor(scenarioValue: string) {
  switch (scenarioValue) {
    case "COURSE_DESIGN":
      return "bg-indigo-100/50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-400";
    case "RESEARCH":
      return "bg-teal-100/50 text-teal-700 dark:bg-teal-950/40 dark:text-teal-400";
    case "COMPETITION":
      return "bg-amber-100/50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400";
    case "INNOVATION":
      return "bg-rose-100/50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400";
    case "LAB_TASK":
      return "bg-slate-100/60 text-slate-700 dark:bg-slate-800/40 dark:text-slate-400";
    default:
      return "bg-[var(--paper)] text-[var(--navy)]";
  }
}

export const knowledgeTypeLabels: Record<KnowledgeTypeValue, string> = {
  paper_note: "论文笔记", code_issue: "代码问题", experiment_log: "实验记录",
  meeting_note: "会议纪要", idea: "灵感想法", task: "待办任务", risk: "项目风险",
  requirement: "材料要求", reflection: "阶段复盘",
};

export const artifactTypeLabels: Record<ArtifactTypeValue, string> = {
  weekly_report: "项目周报", competition_outline: "作品说明大纲", defense_ppt: "答辩 PPT 大纲",
  readme: "README 草稿", resume_description: "简历项目描述", next_week_plan: "下一周行动计划",
};

export function getKnowledgeTypeColor(typeValue: string) {
  switch (typeValue) {
    case "paper_note": 
      return "bg-[#EEF2FF] text-[#4338CA] dark:bg-[#312E81] dark:text-[#A5B4FC]";
    case "code_issue": 
      return "bg-[#FFF1F2] text-[#BE123C] dark:bg-[#881337] dark:text-[#FDA4AF]";
    case "experiment_log": 
      return "bg-[#ECFDF5] text-[#047857] dark:bg-[#064E3B] dark:text-[#6EE7B7]";
    case "meeting_note": 
      return "bg-[#F5F3FF] text-[#6D28D9] dark:bg-[#4C1D95] dark:text-[#C4B5FD]";
    case "idea": 
      return "bg-[#FFFBEB] text-[#B45309] dark:bg-[#78350F] dark:text-[#FCD34D]";
    case "task": 
      return "bg-[#F0F9FF] text-[#0369A1] dark:bg-[#0C4A6E] dark:text-[#7DD3FC]";
    case "risk": 
      return "bg-[#FEF2F2] text-[#B91C1C] dark:bg-[#7F1D1D] dark:text-[#FCA5A5]";
    case "requirement": 
      return "bg-[#FFF7ED] text-[#C2410C] dark:bg-[#7C2D12] dark:text-[#FDBA74]";
    case "reflection": 
      return "bg-[#F0FDFA] text-[#0F766E] dark:bg-[#134E4A] dark:text-[#5EEAD4]";
    default: 
      return "bg-[#F3F4F6] text-[#374151] dark:bg-[#374151] dark:text-[#D1D5DB]";
  }
}

export interface CardDraft {
  type: KnowledgeTypeValue;
  title: string;
  summary: string;
  keywords: string[];
  relatedTasks: string[];
  nextActions: string[];
  importance: number;
}

export interface LinkableCard {
  id: string;
  title: string;
  keywords: string[];
}

export interface CardLink {
  relatedCardId: string;
  relatedTitle: string;
  reason: string;
  score: number;
  sharedKeywords: string[];
}

export interface Suggestion {
  id: string;
  tone: "risk" | "action" | "insight" | "deadline";
  title: string;
  content: string;
  priority: number;
}

export const interventionTriggers = [
  "DEADLINE_NEAR",
  "RISK_UNHANDLED",
  "PROJECT_STALE",
  "EXPERIMENT_GAP",
  "MATERIAL_GAP",
  "DELIVERABLE_GAP",
] as const;
export type InterventionTriggerValue = (typeof interventionTriggers)[number];

export const interventionStatuses = ["OPEN", "ACCEPTED", "SNOOZED", "DISMISSED", "RESOLVED"] as const;
export type InterventionStatusValue = (typeof interventionStatuses)[number];

export const actionStatuses = ["TODO", "DOING", "BLOCKED", "DONE", "CANCELLED"] as const;
export type ActionStatusValue = (typeof actionStatuses)[number];
export const actionStatusesOpen = ["TODO", "DOING", "BLOCKED"] as const;
export function isOpenAction(action: { status: string; isSimulated?: boolean }) {
  return !action.isSimulated && actionStatusesOpen.some(status => status === action.status);
}

export const interventionTriggerLabels: Record<InterventionTriggerValue, string> = {
  DEADLINE_NEAR: "截止日期逼近",
  RISK_UNHANDLED: "风险尚未处理",
  PROJECT_STALE: "项目出现停滞",
  EXPERIMENT_GAP: "论文与实验存在缺口",
  MATERIAL_GAP: "参赛材料存在缺口",
  DELIVERABLE_GAP: "交付物证据存在缺口",
};

export const interventionStatusLabels: Record<InterventionStatusValue, string> = {
  OPEN: "待处理",
  ACCEPTED: "已接受",
  SNOOZED: "稍后提醒",
  DISMISSED: "已忽略",
  RESOLVED: "已解决",
};

export const actionStatusLabels: Record<ActionStatusValue, string> = {
  TODO: "待开始",
  DOING: "进行中",
  BLOCKED: "受阻",
  DONE: "已完成",
  CANCELLED: "已取消",
};

export interface AgentEvidence {
  rule: string;
  facts: string[];
  cardIds?: string[];
  artifactTypes?: string[];
  evaluatedAt?: string;
}

export interface CalendarApprovalPreview {
  payload: import("./calendar/contracts").CalendarEventProposal;
  target: { accountName?:string;accountEmail?:string;calendarSummary?:string;calendarId?:string };
  compensationPolicy?:string;
}
export interface ProposedAction {
  calendarPreview?: CalendarApprovalPreview;
  kind: "create_action" | "generate_artifact" | "create_calendar_event";
  label: string;
  title: string;
  description?: string;
  priority?: number;
  artifactType?: ArtifactTypeValue;
  connectionId?: string;
  startAt?: string;
  endAt?: string;
  timeZone?: string;
  allDay?: boolean;
  recurrence?: string | null;
  attendees?: Array<{ type: "open_id"; openId: string } | { type: "email"; email: string }>;
  attachments?: string[];
  dueAt?: string;
}

/** 逐句映射（模板绑定）：claim 文本在成果正文中逐字出现，cardIds 为该句绑定证据 */
export interface ArtifactClaimEntry {
  claimId: string;
  text: string;
  section: string;
  verification: "TEMPLATE_BOUND";
  cardIds: string[];
}

export type ArtifactClaimsStatus = "TEMPLATE_BOUND" | "UNMAPPED_MODEL";

export interface ArtifactClaims {
  status: ArtifactClaimsStatus;
  claims: ArtifactClaimEntry[];
}

/** audit 中的逐句核验结果 */
export interface ArtifactClaimAuditItem {
  claimId: string;
  text: string;
  section: string;
  verification: "TEMPLATE_BOUND" | "UNVERIFIED_SEMANTICS";
  cardIds: string[];
  state: "CURRENT" | "SUPERSEDED" | "UNCONFIRMED" | "MISSING" | "UNVERIFIED";
  stateLabel: string;
  cardStates: Array<{
    cardId: string;
    supportState: TemporalSupportState | "MISSING";
    topLevelState: TemporalTopLevelState | "UNKNOWN";
    reasonCode?: string;
    displayReason?: string;
    evidenceRefs?: TemporalEvidenceRef[];
    statusLabel: string;
  }>;
}

/** 成果生成时固化的证据引用快照：保存当时的卡片摘要，不随后续卡片编辑变化 */
export interface ArtifactGenerationRef {
  cardId: string;
  observedAt: string;
  titleSnapshot: string;
  summarySnapshot: string;
}

/** 对一条生成时引用的当前重新检查结果 */
export interface ArtifactAuditRecheckItem {
  cardId: string;
  titleSnapshot: string;
  summarySnapshot: string;
  supportState: TemporalSupportState;
  topLevelState: TemporalTopLevelState;
  reasonCode: string;
  displayReason: string;
  evidenceRefs: TemporalEvidenceRef[];
  statusLabel: string;
  supersededBy: TemporalCardSummary | null;
  /** 取代关系（若有）：新卡标题、确认时间与原因，构成 原决策 → 替代决策 链 */
  supersededByTitle: string | null;
  supersededConfirmedAt: string | null;
  supersededReason: string | null;
}

export type ArtifactClaimsAuditStatus =
  | "TEMPLATE_BOUND"
  | "UNMAPPED_MODEL"
  | "LEGACY_NO_CLAIMS"
  | "NONE";

export interface ArtifactAuditResponse {
  missionProvenance?: import("./types/missionArtifacts").MissionArtifactAudit;
  artifactId: string;
  artifactType: ArtifactTypeValue;
  generatedAt: string;
  /** 成果未保存逐句引用（旧成果或人工编辑版本），无法逐句回溯 */
  untraceable: boolean;
  /** 确定性模板文案，解释当前口径 */
  message: string;
  generationRefs: ArtifactGenerationRef[];
  recheck: ArtifactAuditRecheckItem[];
  /** E3：逐句映射核验；NONE = 未保存映射 */
  claimsStatus: ArtifactClaimsAuditStatus;
  claims: ArtifactClaimAuditItem[];
  recheckedAt: string;
}

export interface InterventionData {
  id: string;
  projectId: string;
  triggerType: InterventionTriggerValue;
  dedupeKey: string;
  status: InterventionStatusValue;
  severity: number;
  title: string;
  content: string;
  evidence: AgentEvidence;
  proposedActions: ProposedAction[];
  isSimulated: boolean;
  snoozedUntil: string | null;
  dismissReason?: string | null;
  handledAt?: string | null;
  evidenceCardId?: string | null;
  createdAt: string;
  updatedAt: string;
  actions?: ActionItemData[];
}

export interface ActionItemData {
  id: string;
  projectId: string;
  dedupeKey?: string | null;
  sourceInterventionId?: string | null;
  sourceCardId?: string | null;
  resultCardId?: string | null;
  title: string;
  description?: string | null;
  priority: number;
  status: ActionStatusValue;
  dueAt?: string | null;
  resultText?: string | null;
  isSimulated: boolean;
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AgentRunData {
  id: string;
  projectId: string;
  runType: "CAPTURE" | "EVALUATE" | "ACTION" | "ARTIFACT" | "CHAT";
  status: "SUCCESS" | "PARTIAL" | "FALLBACK" | "FAILED";
  provider: string;
  trace: Record<string, unknown>;
  fallbackReason?: string | null;
  durationMs?: number | null;
  createdAt: string;
}

export interface AgentCitation {
  assessment?: import("./evidence/assessment").EvidenceAssessment;
  cardId: string;
  title: string;
  excerpt: string;
  relevance?: number;
  current?: boolean;
  supportState?: TemporalSupportState;
  topLevelState?: TemporalTopLevelState;
  reasonCode?: string;
  displayReason?: string;
  evidenceRefs?: TemporalEvidenceRef[];
  supersededBy?: TemporalCardSummary | null;
  temporalReason?: string | null;
}

export const evidenceSupportStates = ["SUPPORTED", "CONTESTED", "INSUFFICIENT"] as const;
export type EvidenceSupportState = (typeof evidenceSupportStates)[number];

export interface ProjectEvidenceRef {
  kind: "project_status" | "intervention";
  entityId: string;
  label: string;
  detail: string;
  observedAt: string;
}

export interface EvidenceClaim {
  assessments?: import("./evidence/assessment").EvidenceAssessment[];
  text: string;
  support: EvidenceSupportState;
  cardIds: string[];
  supersededCardIds: string[];
  projectRefs?: ProjectEvidenceRef[];
}

export interface EvidenceTrustReceipt {
  schemaVersion?: 2;
  supportState: EvidenceSupportState;
  abstained: boolean;
  claims: EvidenceClaim[];
  retrievalMode: "hybrid" | "semantic_only" | "keyword_fallback" | "project_state" | "none";
  refusalReason: string | null;
  evaluatedAt: string;
}

export interface AgentChatResponse {
  continuationSuggestion?: import("./types/copilotContinuation").CopilotContinuationSuggestion;
  message: string;
  citations: AgentCitation[];
  proposedActions: ProposedAction[];
  runId: string;
  fallback: boolean;
  trustReceipt?: EvidenceTrustReceipt;
}

export interface ProjectMetrics {
  cardCount: number;
  relationCount: number;
  associationRate: number;
  traceabilityRate: number;
  interventionCount: number;
  acceptedInterventionCount: number;
  acceptanceRate: number;
  actionCount: number;
  completedActionCount: number;
  actionCompletionRate: number;
  closedLoopCount: number;
  artifactCount: number;
  artifactCoverageRate: number;
  simulatedExcluded: number;
}


export interface AgentExecutionResult<T> {
  prompt?: { id: string; version: string; purpose: string; outputSchemaVersion: number };
  finishReason?: string | null;
  requestIdentity?: string | null;
  usage?: { inputTokens: number | null; outputTokens: number | null };
  usageUnknown?: boolean;
  data: T;
  provider: string;
  status: "SUCCESS" | "PARTIAL" | "FALLBACK" | "FAILED";
  fallbackReason?: string | null;
  durationMs: number;
  rawResponse?: string | null;
}

export interface CardSearchResult {
  cardId: string;
  title: string;
  summary: string;
  type: KnowledgeTypeValue;
  score: number;
  semanticScore: number;
  keywordScore: number;
  recencyScore: number;
  importanceScore: number;
  reason: string;
  source: string;
  retrievalMode: "hybrid" | "semantic_only" | "keyword_fallback";
  createdAt: string;
  current: boolean;
  supportState: TemporalSupportState;
  topLevelState: TemporalTopLevelState;
  reasonCode: string;
  displayReason: string;
  evidenceRefs: TemporalEvidenceRef[];
  supersededBy: TemporalCardSummary | null;
  temporalReason: string | null;
}

export const cardRelationTypes = [
  "RELATED", "SUPPORTS", "CONTRADICTS", "SUPERSEDES", "DERIVED_FROM",
] as const;

export type CardRelationTypeValue = (typeof cardRelationTypes)[number];

export type TemporalSupportState =
  | "SUPPORTED"
  | "SUPERSEDED"
  | "CONFLICT"
  | "PENDING"
  | "REVOKED"
  | "INSUFFICIENT";

export type TemporalDecisionStatus =
  | "CURRENT"
  | "SUPERSEDED"
  | "CONFLICT"
  | "PENDING"
  | "REVOKED"
  | "INSUFFICIENT";

/** 面向跨端展示的统一顶层状态；supportState/status 保留细分兼容语义。 */
export type TemporalTopLevelState = "CURRENT" | "SUPERSEDED" | "CONTESTED" | "UNKNOWN";

/** 时态只描述记录与当前结论的关系，不代表事实经过独立核验。 */
export const temporalStateLabels: Record<TemporalTopLevelState, string> = {
  CURRENT: "当前有效",
  SUPERSEDED: "已被取代",
  CONTESTED: "存在争议",
  UNKNOWN: "暂不能确定",
};

export interface TemporalEvidenceRef {
  entityKind: "card" | "relation";
  entityId: string;
  field: string;
  observedAt: string;
  relationType?: CardRelationTypeValue;
}

export interface TemporalCardSummary {
  id: string;
  title: string;
  summary: string;
  createdAt: string;
}

export interface TemporalRelationData {
  id: string;
  relationType: CardRelationTypeValue;
  reason: string;
  confidence: number | null;
  confirmed: boolean;
  confirmedAt: string | null;
  revokedAt: string | null;
  validFrom: string | null;
  validTo: string | null;
  createdAt: string;
  currentCard: TemporalCardSummary;
  relatedCard: TemporalCardSummary;
}

export interface TemporalDecisionItem {
  card: TemporalCardSummary;
  current: boolean;
  status: TemporalDecisionStatus;
  statusLabel: string;
  supportState: TemporalSupportState;
  topLevelState: TemporalTopLevelState;
  reasonCode: string;
  displayReason: string;
  evidenceRefs: TemporalEvidenceRef[];
  supersededBy: TemporalCardSummary | null;
  temporalReason: string | null;
  relations: TemporalRelationData[];
  /** 最近一次人工确认来源的时间（来源声明，不改变时态状态） */
  confirmedSourceAt?: string | null;
}

export interface TemporalTimelineResponse {
  projectId: string;
  asOf: string;
  enabled: boolean;
  items: TemporalDecisionItem[];
}

export interface MilestoneData {
  id: string;
  projectId: string;
  title: string;
  targetDate?: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
  deliverables: DeliverableData[];
}

export interface DeliverableData {
  id: string;
  milestoneId: string;
  title: string;
  expectedEvidence: string[];
  status: string;
  createdAt: string;
  updatedAt: string;
  evidences?: DeliverableEvidenceData[];
}

export interface DeliverableEvidenceData {
  id: string;
  deliverableId: string;
  cardId?: string | null;
  attachmentId?: string | null;
  evidenceType: string;
  confirmed: boolean;
  createdAt: string;
}

export interface AttachmentData {
  id: string;
  projectId: string;
  type: string;
  storageKey: string;
  fileName: string;
  mimeType: string;
  size: number;
  sha256: string;
  extractedText?: string | null;
  extractionStatus: string;
  extractionError?: string | null;
  createdAt: string;
}
