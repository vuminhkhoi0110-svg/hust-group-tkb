export interface ClassSession {
  day: number; // 2..7 (Thứ 2..Thứ 7)
  startMin: number;
  endMin: number;
  timeText: string;
  periodStart: number | null;
  periodEnd: number | null;
  shift: string;
  weeks: number[];
  weeksText: string;
  room: string;
}

export interface ClassSection {
  id: string;
  parentId: string;
  courseCode: string;
  courseName: string;
  credits: number;
  school: string;
  program: string;
  type: string; // 'LT+BT' | 'LT' | 'BT' | 'TN' | 'TH' | ...
  note: string;
  status: string;
  term: string;
  needTN: boolean;
  enrolled: number | null;
  max: number | null;
  sessions: ClassSession[];
}

export interface CourseInfo {
  code: string;
  name: string;
  nameEn: string;
  credits: number;
  mass: string;
  school: string;
  hasTN: boolean;
  programs: string[];
}

export interface DatasetMeta {
  semester: string;
  updatedAt: string;
  title: string;
  totalClasses: number;
  totalCourses: number;
  weeks: number[];
  programs: string[];
  schools: string[];
  types: string[];
}

export interface Dataset {
  meta: DatasetMeta;
  courses: CourseInfo[];
  classes: ClassSection[];
}

export interface CourseSelection {
  courseCode: string;
  needTN: boolean;
  programOverride?: string;
  noteFilter?: string;
  tnNoteFilter?: string;
  pinnedMainId?: string;
  pinnedBTId?: string;
  pinnedTNId?: string;
}

export interface Member {
  id: string;
  name: string;
  color: string;
  courses: CourseSelection[];
}

export type ScheduleObjective = 'balanced' | 'fewest_days' | 'morning' | 'afternoon';
export type TNMode = 'prefer_shared' | 'require_shared' | 'independent';

export interface SolverConstraints {
  defaultProgram: string; // '' for all, or 'CT CHUẨN', 'ELITECH', ...
  mandatoryOffDays: number[]; // [2..7]
  objective: ScheduleObjective;
  avoidBeforeMin: number | null; // e.g., 480 for 08:00
  avoidAfterMin: number | null; // e.g., 1050 for 17:30
  allowDifferentWeeksOverlap: boolean;
  includeEnded: boolean;
  hideFull: boolean;
  tnMode: TNMode;
}

export interface SharedTNDetail {
  allSame: boolean;
  byMember: Record<string, string>; // memberId -> classId
  maxGroupSize: number;
  totalMembers: number;
}

export interface GroupPlanMetrics {
  avgStudyDays: number;
  commonOffDays: number[];
  totalEarlyClasses: number; // startMin < 480 (06:45)
  memberOffDays: Record<string, number[]>;
  memberStudyDays: Record<string, number[]>;
  memberCredits: Record<string, number>;
  totalGapMinutes: number;
}

export interface GroupPlan {
  id: string;
  score: number;
  memberSchedules: Record<string, ClassSection[]>;
  sharedMainMap: Record<string, string[]>; // courseCode -> classIds shared by >=2 members
  sharedTNStats: {
    matchedCourses: number;
    totalSharedTNCourses: number;
    perCourse: Record<string, SharedTNDetail>;
  };
  metrics: GroupPlanMetrics;
}

export interface SolveResult {
  plans: GroupPlan[];
  diagnostics: string[];
  elapsedMs: number;
}

export interface PosterSettings {
  title: string;
  subtitle: string;
  planLabel: string;
  saturdayMode: 'auto' | 'show' | 'hide';
  showClassmateBadges: boolean;
  showNote: boolean;
  customNote: string;
  compactLightTheme: boolean;
}
