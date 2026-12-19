import type { Member, PosterSettings, SolverConstraints } from '../types/tkb';

export const MEMBER_PALETTE = [
  '#3b82f6', // Blue
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#a855f7', // Purple
  '#f43f5e', // Rose
  '#06b6d4', // Cyan
  '#84cc16', // Lime
  '#ec4899', // Pink
];

export const DEFAULT_CONSTRAINTS: SolverConstraints = {
  defaultProgram: 'CT CHUẨN',
  mandatoryOffDays: [],
  objective: 'balanced',
  avoidBeforeMin: null,
  avoidAfterMin: null,
  allowDifferentWeeksOverlap: true,
  includeEnded: false,
  hideFull: false,
  tnMode: 'prefer_shared',
};

export const DEFAULT_POSTER_SETTINGS: PosterSettings = {
  title: 'Thời khóa biểu kỳ 2026.2',
  subtitle: 'HUST · Nhóm 4 anh em (Khôi · Lợi · Hiển · Sáng)',
  planLabel: 'Phương án tối ưu',
  saturdayMode: 'auto',
  showClassmateBadges: true,
  showNote: true,
  customNote: 'Lưu ý: Lớp LT/BT được đồng bộ chung 100% cho các anh em học cùng môn. Các môn TN được ưu tiên xếp chung tối đa.',
  compactLightTheme: true,
};

export const DEFAULT_FOUR_FRIENDS_PRESET: Member[] = [
  {
    id: 'khoi',
    name: 'Khôi',
    color: '#3b82f6',
    courses: [
      { courseCode: 'MI2110', needTN: true },
      { courseCode: 'EE2022', needTN: true },
      { courseCode: 'PH1131', needTN: true },
      { courseCode: 'EE3288', needTN: false },
      { courseCode: 'EE2031', needTN: true },
      { courseCode: 'SSH1141', needTN: false },
      { courseCode: 'ED3220', needTN: false },
      { courseCode: 'PE2202', needTN: false },
      { courseCode: 'PE2501', needTN: false },
      { courseCode: 'ME3123', needTN: false },
    ],
  },
  {
    id: 'loi',
    name: 'Lợi',
    color: '#10b981',
    courses: [
      { courseCode: 'EE2022', needTN: true },
      { courseCode: 'EE2031', needTN: true },
      { courseCode: 'EE2110', needTN: true },
      { courseCode: 'EE3288', needTN: false },
      { courseCode: 'PH1131', needTN: true },
      { courseCode: 'SSH1111', needTN: false },
    ],
  },
  {
    id: 'hien',
    name: 'Hiển',
    color: '#f59e0b',
    courses: [
      { courseCode: 'MI2110', needTN: true },
      { courseCode: 'EE2022', needTN: true },
      { courseCode: 'PH1131', needTN: true },
      { courseCode: 'EE3288', needTN: false },
      { courseCode: 'EE2031', needTN: true },
      { courseCode: 'PE2202', needTN: false },
      { courseCode: 'MI1121', needTN: false },
      { courseCode: 'EE2000', needTN: true },
      { courseCode: 'PE1025', needTN: false },
    ],
  },
  {
    id: 'sang',
    name: 'Sáng',
    color: '#a855f7',
    courses: [
      { courseCode: 'MI2110', needTN: true },
      { courseCode: 'EE2110', needTN: true },
      { courseCode: 'SSH1141', needTN: false },
      { courseCode: 'PE2501', needTN: false },
      { courseCode: 'PE1025', needTN: false },
      { courseCode: 'ME3123', needTN: false },
      { courseCode: 'EE2022', needTN: true },
      { courseCode: 'PH1131', needTN: true },
      { courseCode: 'EE3288', needTN: false },
    ],
  },
];

export function createEmptyMember(existingCount: number, name?: string): Member {
  const id = `member-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  return {
    id,
    name: name?.trim() || `Bạn ${existingCount + 1}`,
    color: MEMBER_PALETTE[existingCount % MEMBER_PALETTE.length],
    courses: [],
  };
}
