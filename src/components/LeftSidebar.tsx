import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Lock,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  ClassSection,
  CourseInfo,
  CourseSelection,
  Dataset,
  GroupPlan,
  Member,
  PosterSettings,
  ScheduleObjective,
  SolverConstraints,
  TNMode,
} from '../types/tkb';
import { buildCourseMembershipMap } from '../engine/groupSolver';
import { getConflictWeeksWithList } from '../engine/conflict';
import { formatDayLabel, formatDayShort } from '../utils/export';

interface LeftSidebarProps {
  dataset: Dataset;
  members: Member[];
  activeMemberId: string;
  onSelectActiveMember: (id: string) => void;
  onAddMember: (name: string) => void;
  onRenameMember: (id: string, name: string) => void;
  onDeleteMember: (id: string) => void;
  onAddCourse: (memberId: string, courseCode: string) => void;
  onRemoveCourse: (memberId: string, courseCode: string) => void;
  onUpdateCourse: (memberId: string, courseCode: string, patch: Partial<CourseSelection>) => void;
  onSwapSSHForMember: (memberId: string, fromCode: string, toCode: string) => void;
  constraints: SolverConstraints;
  onChangeConstraints: (patch: Partial<SolverConstraints>) => void;
  onSolve: () => void;
  solving: boolean;
  plans: GroupPlan[];
  diagnostics: string[];
  elapsedMs: number;
  selectedPlanId: string | null;
  previewPlanId: string | null;
  onPreviewPlan: (planId: string | null) => void;
  onApplyPlan: (planId: string) => void;
  activeSchedules: Record<string, ClassSection[]>;
  onManualToggleClass: (memberId: string, cls: ClassSection, syncGroup: boolean) => void;
  posterSettings: PosterSettings;
  onChangePosterSettings: (patch: Partial<PosterSettings>) => void;
  sidebarTab: 'auto' | 'manual' | 'customize';
  onChangeSidebarTab: (tab: 'auto' | 'manual' | 'customize') => void;
  manualSearchSeed: string;
}

export function LeftSidebar({
  dataset,
  members,
  activeMemberId,
  onSelectActiveMember,
  onAddMember,
  onRenameMember,
  onDeleteMember,
  onAddCourse,
  onRemoveCourse,
  onUpdateCourse,
  onSwapSSHForMember,
  constraints,
  onChangeConstraints,
  onSolve,
  solving,
  plans,
  diagnostics,
  elapsedMs,
  selectedPlanId,
  previewPlanId,
  onPreviewPlan,
  onApplyPlan,
  activeSchedules,
  onManualToggleClass,
  posterSettings,
  onChangePosterSettings,
  sidebarTab,
  onChangeSidebarTab,
  manualSearchSeed,
}: LeftSidebarProps) {
  const [courseQuery, setCourseQuery] = useState('');
  const [expandedCourse, setExpandedCourse] = useState<string | null>(null);
  const [addingMember, setAddingMember] = useState(false);
  const [newMemberName, setNewMemberName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState('');

  // Manual browser filters
  const [manualQuery, setManualQuery] = useState('');
  const [manualType, setManualType] = useState('');
  const [manualProgram, setManualProgram] = useState(constraints.defaultProgram);
  const [manualSchool, setManualSchool] = useState('');
  const [hideConflicts, setHideConflicts] = useState(false);
  const [syncGroupOnSwap, setSyncGroupOnSwap] = useState(true);

  const effectiveManualQuery = manualQuery || manualSearchSeed;

  const activeMember = members.find((m) => m.id === activeMemberId) || members[0];
  const courseByCode = useMemo(() => {
    const m = new Map<string, CourseInfo>();
    for (const c of dataset.courses) m.set(c.code, c);
    return m;
  }, [dataset.courses]);

  const membershipMap = useMemo(() => buildCourseMembershipMap(members), [members]);

  const classCountByCourse = useMemo(() => {
    const map = new Map<string, { main: number; tn: number }>();
    const prog = constraints.defaultProgram;
    for (const c of dataset.classes) {
      if (prog && c.program && c.program !== prog) continue;
      const cur = map.get(c.courseCode) || { main: 0, tn: 0 };
      if (c.type === 'TN') cur.tn++;
      else if (c.type === 'LT+BT' || c.type === 'BT' || c.type === 'TH' || c.type === 'TT') cur.main++;
      map.set(c.courseCode, cur);
    }
    return map;
  }, [dataset.classes, constraints.defaultProgram]);

  const searchResults = useMemo(() => {
    const q = courseQuery.trim().toLowerCase();
    if (!q) return [];
    const added = new Set(activeMember?.courses.map((c) => c.courseCode) || []);
    return dataset.courses
      .filter((c) => !added.has(c.code))
      .filter(
        (c) =>
          c.code.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q) ||
          c.nameEn.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [courseQuery, dataset.courses, activeMember]);

  const activeCredits = useMemo(() => {
    if (!activeMember) return 0;
    return activeMember.courses.reduce(
      (sum, sel) => sum + (courseByCode.get(sel.courseCode)?.credits || 0),
      0
    );
  }, [activeMember, courseByCode]);

  const activeMemberClasses = activeSchedules[activeMember?.id || ''] || [];
  const activeMemberClassIds = useMemo(
    () => new Set(activeMemberClasses.map((c) => c.id)),
    [activeMemberClasses]
  );

  const manualResults = useMemo(() => {
    const q = effectiveManualQuery.trim().toLowerCase();
    const list: { cls: ClassSection; conflictWeeks: number[]; isActive: boolean }[] = [];
    for (const cls of dataset.classes) {
      if (manualType && cls.type !== manualType) continue;
      if (manualProgram && cls.program !== manualProgram) continue;
      if (manualSchool && cls.school !== manualSchool) continue;
      if (q) {
        const hay = `${cls.id} ${cls.courseCode} ${cls.courseName} ${cls.note}`.toLowerCase();
        if (!hay.includes(q)) continue;
      } else if (activeMember) {
        // When no search text, default to classes of active member's selected courses
        const memberCodes = new Set(activeMember.courses.map((c) => c.courseCode));
        if (!memberCodes.has(cls.courseCode)) continue;
      }
      const isActive = activeMemberClassIds.has(cls.id);
      const others = activeMemberClasses.filter(
        (x) => x.id !== cls.id && !(x.courseCode === cls.courseCode && x.type === cls.type)
      );
      const conflictWeeks = isActive
        ? []
        : getConflictWeeksWithList(cls, others, constraints.allowDifferentWeeksOverlap);
      if (hideConflicts && conflictWeeks.length > 0 && !isActive) continue;
      list.push({ cls, conflictWeeks, isActive });
      if (list.length >= 60) break;
    }
    return list;
  }, [
    dataset.classes,
    manualType,
    manualProgram,
    manualSchool,
    effectiveManualQuery,
    activeMember,
    activeMemberClassIds,
    activeMemberClasses,
    constraints.allowDifferentWeeksOverlap,
    hideConflicts,
  ]);

  const toggleOffDay = (day: number) => {
    const exists = constraints.mandatoryOffDays.includes(day);
    onChangeConstraints({
      mandatoryOffDays: exists
        ? constraints.mandatoryOffDays.filter((d) => d !== day)
        : [...constraints.mandatoryOffDays, day].sort((a, b) => a - b),
    });
  };

  return (
    <aside className="no-print flex h-full w-full flex-col border-r border-slate-800/80 bg-[#10141d] md:w-[372px] md:shrink-0">
      {/* Tabs */}
      <div className="grid shrink-0 grid-cols-3 gap-1 border-b border-slate-800/80 bg-[#0d1118] p-1.5">
        {[
          { id: 'auto' as const, label: 'Tự xếp', icon: Wand2 },
          { id: 'manual' as const, label: 'Chọn lớp', icon: Search },
          { id: 'customize' as const, label: 'Tùy chỉnh', icon: SlidersHorizontal },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = sidebarTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => onChangeSidebarTab(tab.id)}
              className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition ${
                active
                  ? 'bg-blue-600/20 text-blue-300 ring-1 ring-blue-500/40'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable body */}
      <div className="flex-1 overflow-y-auto p-3">
        {sidebarTab === 'auto' && activeMember && (
          <div className="space-y-4">
            {/* Member Selector */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <Users className="h-3.5 w-3.5 text-blue-400" />
                  Thành viên nhóm ({members.length})
                </span>
                <button
                  onClick={() => setAddingMember((v) => !v)}
                  className="flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-blue-400 transition hover:bg-blue-500/10"
                >
                  <UserPlus className="h-3 w-3" />
                  Thêm bạn
                </button>
              </div>

              {addingMember && (
                <form
                  className="mb-2 flex gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newMemberName.trim()) return;
                    onAddMember(newMemberName.trim());
                    setNewMemberName('');
                    setAddingMember(false);
                  }}
                >
                  <input
                    autoFocus
                    value={newMemberName}
                    onChange={(e) => setNewMemberName(e.target.value)}
                    placeholder="Tên bạn (vd: Minh, Dũng...)"
                    className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="cursor-pointer rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
                  >
                    Thêm
                  </button>
                </form>
              )}

              <div className="flex flex-wrap gap-1.5">
                {members.map((m) => {
                  const isActive = m.id === activeMember.id;
                  return (
                    <div
                      key={m.id}
                      onClick={() => onSelectActiveMember(m.id)}
                      onDoubleClick={() => {
                        setRenamingId(m.id);
                        setRenameVal(m.name);
                      }}
                      className={`group flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                        isActive
                          ? 'border-blue-500/60 bg-slate-800 text-white shadow-sm'
                          : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700 hover:bg-slate-800/70'
                      }`}
                      title="Bấm để sửa môn · Nháy đúp để đổi tên"
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: m.color }}
                      />
                      {renamingId === m.id ? (
                        <input
                          autoFocus
                          value={renameVal}
                          onChange={(e) => setRenameVal(e.target.value)}
                          onBlur={() => {
                            if (renameVal.trim()) onRenameMember(m.id, renameVal.trim());
                            setRenamingId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              if (renameVal.trim()) onRenameMember(m.id, renameVal.trim());
                              setRenamingId(null);
                            } else if (e.key === 'Escape') {
                              setRenamingId(null);
                            }
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className="w-16 rounded bg-slate-950 px-1 text-xs text-white focus:outline-none"
                        />
                      ) : (
                        <span>{m.name}</span>
                      )}
                      <span className="font-mono-code text-[10px] text-slate-400">
                        {m.courses.length}
                      </span>
                      {members.length > 1 && isActive && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteMember(m.id);
                          }}
                          className="ml-0.5 cursor-pointer rounded p-0.5 text-slate-500 hover:bg-red-500/20 hover:text-red-400"
                          title={`Xóa ${m.name}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Quick SSH1141 <-> SSH1121 toggle when member takes either */}
              {(activeMember.courses.some((c) => c.courseCode === 'SSH1141') ||
                activeMember.courses.some((c) => c.courseCode === 'SSH1121')) &&
                activeMember.id === 'sang' && (
                  <button
                    onClick={() => {
                      const has1141 = activeMember.courses.some((c) => c.courseCode === 'SSH1141');
                      onSwapSSHForMember(
                        activeMember.id,
                        has1141 ? 'SSH1141' : 'SSH1121',
                        has1141 ? 'SSH1121' : 'SSH1141'
                      );
                    }}
                    className="mt-2 flex w-full cursor-pointer items-center justify-between rounded-lg border border-purple-500/30 bg-purple-500/10 px-2.5 py-1.5 text-[11px] font-medium text-purple-200 transition hover:bg-purple-500/20"
                  >
                    <span className="flex items-center gap-1.5">
                      <ArrowLeftRight className="h-3 w-3" />
                      {activeMember.courses.some((c) => c.courseCode === 'SSH1141')
                        ? 'Sáng đang chọn SSH1141 (chung Khôi)'
                        : 'Sáng đang chọn SSH1121 (học riêng)'}
                    </span>
                    <span className="font-semibold text-purple-300">Đổi môn</span>
                  </button>
                )}
            </div>

            {/* Course search */}
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-500" />
              <input
                value={courseQuery}
                onChange={(e) => setCourseQuery(e.target.value)}
                placeholder={`Thêm học phần cho ${activeMember.name} (vd: EE2022...)`}
                className="w-full rounded-xl border border-slate-700/80 bg-[#171c28] py-2 pr-3 pl-9 text-xs text-slate-100 placeholder-slate-500 focus:border-blue-500 focus:outline-none"
              />
              {searchResults.length > 0 && (
                <div className="absolute right-0 left-0 z-20 mt-1 max-h-60 overflow-y-auto rounded-xl border border-slate-700 bg-[#161b26] shadow-xl">
                  {searchResults.map((c) => {
                    const others = membershipMap.get(c.code) || [];
                    return (
                      <button
                        key={c.code}
                        onClick={() => {
                          onAddCourse(activeMember.id, c.code);
                          setCourseQuery('');
                        }}
                        className="flex w-full cursor-pointer items-center justify-between gap-2 border-b border-slate-800/80 px-3 py-2 text-left transition last:border-b-0 hover:bg-slate-800/80"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-code text-xs font-semibold text-blue-400">
                              {c.code}
                            </span>
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                              {c.credits} TC
                            </span>
                            {c.hasTN && (
                              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                                TN
                              </span>
                            )}
                            {others.length > 0 && (
                              <span className="truncate rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                                {others.map((o) => o.name).join(', ')} cũng học
                              </span>
                            )}
                          </div>
                          <div className="truncate text-xs text-slate-200">{c.name}</div>
                        </div>
                        <Plus className="h-4 w-4 shrink-0 text-slate-400" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Selected course list for active member */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Học phần của {activeMember.name} ({activeMember.courses.length})
                </span>
                <span className="font-mono-code text-[11px] font-semibold text-slate-300">
                  {activeCredits} TÍN CHỈ
                </span>
              </div>

              <div className="space-y-1.5">
                {activeMember.courses.length === 0 && (
                  <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/40 p-4 text-center text-xs text-slate-500">
                    Chưa có học phần nào. Tìm ở ô trên để thêm môn.
                  </div>
                )}
                {activeMember.courses.map((sel) => {
                  const info = courseByCode.get(sel.courseCode);
                  const counts = classCountByCourse.get(sel.courseCode) || { main: 0, tn: 0 };
                  const peers = (membershipMap.get(sel.courseCode) || []).filter(
                    (m) => m.id !== activeMember.id
                  );
                  const isExp = expandedCourse === `${activeMember.id}:${sel.courseCode}`;
                  const hasTN = Boolean(info?.hasTN || counts.tn > 0);
                  const isPinned = Boolean(sel.pinnedMainId || sel.pinnedBTId || sel.pinnedTNId);

                  return (
                    <div
                      key={sel.courseCode}
                      className="rounded-xl border border-slate-800/90 bg-[#161b26] transition hover:border-slate-700"
                    >
                      <div className="flex items-start justify-between gap-2 p-2.5">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono-code text-xs font-semibold text-blue-400">
                              {sel.courseCode}
                            </span>
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                              {info?.credits ?? 0} TC
                            </span>
                            {isPinned && (
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                                Đã ghim
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-xs font-semibold text-slate-100">
                            {info?.name || sel.courseCode}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-400">
                            <span>
                              {counts.main} lớp phù hợp{hasTN ? ` · ${counts.tn} TN` : ''}
                            </span>
                            {peers.length > 0 && (
                              <span className="inline-flex items-center gap-1 rounded bg-indigo-500/15 px-1.5 py-0.5 font-medium text-indigo-300">
                                Chung: {peers.map((p) => p.name).join(', ')}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {hasTN && (
                            <button
                              onClick={() =>
                                onUpdateCourse(activeMember.id, sel.courseCode, {
                                  needTN: !sel.needTN,
                                })
                              }
                              title="Bật/tắt xếp lớp Thí nghiệm (TN)"
                              className={`cursor-pointer rounded-md px-1.5 py-1 text-[10px] font-bold transition ${
                                sel.needTN
                                  ? 'border border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                                  : 'border border-slate-700 bg-slate-800/70 text-slate-500 hover:text-slate-300'
                              }`}
                            >
                              TN
                            </button>
                          )}
                          <button
                            onClick={() =>
                              setExpandedCourse(
                                isExp ? null : `${activeMember.id}:${sel.courseCode}`
                              )
                            }
                            className="cursor-pointer rounded-md p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white"
                            title="Ghim lớp / lọc ghi chú"
                          >
                            {isExp ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            onClick={() => onRemoveCourse(activeMember.id, sel.courseCode)}
                            className="cursor-pointer rounded-md p-1 text-slate-500 transition hover:bg-red-500/15 hover:text-red-400"
                            title="Xóa học phần"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {isExp && (
                        <div className="space-y-2 border-t border-slate-800/80 bg-[#121620] p-2.5 text-[11px]">
                          <div className="grid grid-cols-2 gap-2">
                            <label className="space-y-1">
                              <span className="text-slate-400">Ghim LT / Chính</span>
                              <input
                                value={sel.pinnedMainId || ''}
                                onChange={(e) =>
                                  onUpdateCourse(activeMember.id, sel.courseCode, {
                                    pinnedMainId: e.target.value.trim() || undefined,
                                  })
                                }
                                placeholder="vd: 179422"
                                className="font-mono-code w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white placeholder-slate-600 focus:border-blue-500 focus:outline-none"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-slate-400">Ghim TN</span>
                              <input
                                value={sel.pinnedTNId || ''}
                                onChange={(e) =>
                                  onUpdateCourse(activeMember.id, sel.courseCode, {
                                    pinnedTNId: e.target.value.trim() || undefined,
                                  })
                                }
                                placeholder="vd: 777564"
                                className="font-mono-code w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white placeholder-slate-600 focus:border-blue-500 focus:outline-none"
                              />
                            </label>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <label className="space-y-1">
                              <span className="text-slate-400">Lọc ghi chú</span>
                              <input
                                value={sel.noteFilter || ''}
                                onChange={(e) =>
                                  onUpdateCourse(activeMember.id, sel.courseCode, {
                                    noteFilter: e.target.value || undefined,
                                  })
                                }
                                placeholder="vd: K70C"
                                className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white placeholder-slate-600 focus:border-blue-500 focus:outline-none"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="text-slate-400">Chương trình riêng</span>
                              <select
                                value={sel.programOverride || ''}
                                onChange={(e) =>
                                  onUpdateCourse(activeMember.id, sel.courseCode, {
                                    programOverride: e.target.value || undefined,
                                  })
                                }
                                className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white focus:border-blue-500 focus:outline-none"
                              >
                                <option value="">Theo mặc định</option>
                                {dataset.meta.programs.map((p) => (
                                  <option key={p} value={p}>
                                    {p}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Group Constraints */}
            <div className="space-y-3 rounded-xl border border-slate-800/90 bg-[#141923] p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Ràng buộc chung cả nhóm
              </div>

              {/* Hard LT/BT rule indicator */}
              <div className="flex items-center justify-between rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 py-2 text-[11px]">
                <span className="flex items-center gap-1.5 font-medium text-blue-200">
                  <Lock className="h-3.5 w-3.5 text-blue-400" />
                  Lớp LT/BT học chung môn
                </span>
                <span className="rounded bg-blue-500/20 px-1.5 py-0.5 text-[10px] font-bold text-blue-300">
                  BẮT BUỘC 100%
                </span>
              </div>

              {/* TN Mode selector */}
              <div>
                <div className="mb-1.5 text-[11px] text-slate-400">Chế độ lớp Thí nghiệm (TN)</div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'prefer_shared', label: 'Ưu tiên chung' },
                      { id: 'require_shared', label: 'Ép chung 100%' },
                      { id: 'independent', label: 'Tự do' },
                    ] as { id: TNMode; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => onChangeConstraints({ tnMode: opt.id })}
                      className={`cursor-pointer rounded-lg border px-1.5 py-1.5 text-[10px] font-semibold transition ${
                        constraints.tnMode === opt.id
                          ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                          : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Mandatory off days */}
              <div>
                <div className="mb-1.5 text-[11px] text-slate-400">Ngày bắt buộc nghỉ (cả nhóm)</div>
                <div className="grid grid-cols-6 gap-1">
                  {[2, 3, 4, 5, 6, 7].map((d) => {
                    const active = constraints.mandatoryOffDays.includes(d);
                    return (
                      <button
                        key={d}
                        onClick={() => toggleOffDay(d)}
                        className={`cursor-pointer rounded-lg border py-1.5 text-xs font-semibold transition ${
                          active
                            ? 'border-blue-500 bg-blue-600/25 text-blue-200'
                            : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                        }`}
                      >
                        {formatDayShort(d)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-[11px]">
                  <span className="text-slate-400">Ưu tiên xếp lịch</span>
                  <select
                    value={constraints.objective}
                    onChange={(e) =>
                      onChangeConstraints({ objective: e.target.value as ScheduleObjective })
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="balanced">Cân bằng</option>
                    <option value="fewest_days">Ít ngày học nhất</option>
                    <option value="morning">Ưu tiên buổi sáng</option>
                    <option value="afternoon">Ưu tiên buổi chiều</option>
                  </select>
                </label>

                <label className="space-y-1 text-[11px]">
                  <span className="text-slate-400">Chương trình mặc định</span>
                  <select
                    value={constraints.defaultProgram}
                    onChange={(e) => onChangeConstraints({ defaultProgram: e.target.value })}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="">Tất cả</option>
                    {dataset.meta.programs.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-[11px]">
                  <span className="text-slate-400">Tránh trước giờ</span>
                  <select
                    value={constraints.avoidBeforeMin ?? ''}
                    onChange={(e) =>
                      onChangeConstraints({
                        avoidBeforeMin: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="">Không giới hạn</option>
                    <option value="420">07:00 (tránh 06:45)</option>
                    <option value="480">08:00</option>
                    <option value="540">09:00</option>
                    <option value="720">12:00 (chỉ chiều)</option>
                  </select>
                </label>
                <label className="space-y-1 text-[11px]">
                  <span className="text-slate-400">Tránh sau giờ</span>
                  <select
                    value={constraints.avoidAfterMin ?? ''}
                    onChange={(e) =>
                      onChangeConstraints({
                        avoidAfterMin: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="">Không giới hạn</option>
                    <option value="720">12:00 (chỉ sáng)</option>
                    <option value="1050">17:30 (tránh tối)</option>
                    <option value="1110">18:30</option>
                  </select>
                </label>
              </div>

              <div className="space-y-1.5 pt-0.5 text-[11px] text-slate-300">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={constraints.allowDifferentWeeksOverlap}
                    onChange={(e) =>
                      onChangeConstraints({ allowDifferentWeeksOverlap: e.target.checked })
                    }
                    className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-900 text-blue-500"
                  />
                  Cho phép ghép cùng giờ khác tuần (TN/BT)
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={constraints.includeEnded}
                    onChange={(e) => onChangeConstraints({ includeEnded: e.target.checked })}
                    className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-900 text-blue-500"
                  />
                  Bao gồm lớp đã “Kết thúc ĐK”
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={constraints.hideFull}
                    onChange={(e) => onChangeConstraints({ hideFull: e.target.checked })}
                    className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-900 text-blue-500"
                  />
                  Ẩn lớp đã đầy (SLĐK ≥ SL_Max)
                </label>
              </div>
            </div>

            {/* Solve Button */}
            <button
              onClick={onSolve}
              disabled={solving}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-blue-600/25 transition hover:bg-blue-500 disabled:cursor-wait disabled:opacity-60"
            >
              <Wand2 className="h-4 w-4" />
              {solving ? 'Đang tính phương án...' : 'Tự động xếp lịch cả nhóm'}
            </button>

            {/* Diagnostics */}
            {diagnostics.length > 0 && (
              <div className="space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                {diagnostics.map((d, idx) => (
                  <div key={idx}>{d}</div>
                ))}
              </div>
            )}

            {/* Plan List */}
            {plans.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-300">
                    Tìm thấy {plans.length} phương án
                  </span>
                  <span className="text-slate-500">{elapsedMs} ms · Bấm để xem</span>
                </div>
                <div className="space-y-1.5">
                  {plans.map((p, idx) => {
                    const isApplied = selectedPlanId === p.id && !previewPlanId;
                    const isPreview = previewPlanId === p.id;
                    const sharedMainCount = Object.keys(p.sharedMainMap).length;
                    return (
                      <div
                        key={p.id}
                        onClick={() => onPreviewPlan(p.id)}
                        className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border p-2.5 transition ${
                          isPreview
                            ? 'border-blue-500 bg-blue-500/15'
                            : isApplied
                            ? 'border-emerald-500/50 bg-emerald-500/10'
                            : 'border-slate-800 bg-[#161b26] hover:border-slate-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold text-white">
                              Phương án #{idx + 1}
                            </span>
                            <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                              TN chung {p.sharedTNStats.matchedCourses}/{p.sharedTNStats.totalSharedTNCourses}
                            </span>
                            {p.metrics.commonOffDays.length > 0 && (
                              <span className="rounded bg-blue-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-blue-300">
                                Nghỉ {p.metrics.commonOffDays.map(formatDayShort).join(', ')}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 text-[10px] text-slate-400">
                            {sharedMainCount}/{sharedMainCount} chung LT/BT · TB {p.metrics.avgStudyDays} ngày học · {p.metrics.totalEarlyClasses} ca 06:45
                          </div>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onApplyPlan(p.id);
                          }}
                          className={`shrink-0 cursor-pointer rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                            isApplied
                              ? 'bg-emerald-600/30 text-emerald-200'
                              : 'bg-emerald-600 text-white hover:bg-emerald-500'
                          }`}
                        >
                          {isApplied ? 'Đang dùng' : 'Áp dụng'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {sidebarTab === 'manual' && activeMember && (
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-2 text-[11px]">
              <span className="text-slate-300">
                Đang chỉnh lịch cho{' '}
                <strong style={{ color: activeMember.color }}>{activeMember.name}</strong>
              </span>
              <select
                value={activeMember.id}
                onChange={(e) => onSelectActiveMember(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[11px] text-white"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-500" />
              <input
                value={effectiveManualQuery}
                onChange={(e) => setManualQuery(e.target.value)}
                placeholder="Tìm mã lớp (179422), mã HP, tên môn..."
                className="w-full rounded-xl border border-slate-700/80 bg-[#171c28] py-2 pr-8 pl-9 text-xs text-slate-100 placeholder-slate-500 focus:border-blue-500 focus:outline-none"
              />
              {effectiveManualQuery && (
                <button
                  onClick={() => setManualQuery('')}
                  className="absolute top-2.5 right-2.5 cursor-pointer text-slate-500 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <select
                value={manualType}
                onChange={(e) => setManualType(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-1.5 text-[11px] text-slate-200 focus:border-blue-500 focus:outline-none"
              >
                <option value="">Loại lớp</option>
                {dataset.meta.types.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <select
                value={manualProgram}
                onChange={(e) => setManualProgram(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-1.5 text-[11px] text-slate-200 focus:border-blue-500 focus:outline-none"
              >
                <option value="">Chương trình</option>
                {dataset.meta.programs.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <select
                value={manualSchool}
                onChange={(e) => setManualSchool(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-1.5 text-[11px] text-slate-200 focus:border-blue-500 focus:outline-none"
              >
                <option value="">Viện/Trường</option>
                {dataset.meta.schools.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5 text-[11px] text-slate-300">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={syncGroupOnSwap}
                  onChange={(e) => setSyncGroupOnSwap(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-900 text-blue-500"
                />
                Đồng bộ đổi lớp sang anh em học cùng môn (LT/BT)
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={hideConflicts}
                  onChange={(e) => setHideConflicts(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-900 text-blue-500"
                />
                Ẩn lớp trùng tuần với lịch hiện tại
              </label>
            </div>

            <div className="space-y-1.5">
              {manualResults.map(({ cls, conflictWeeks, isActive }) => {
                const isConflict = conflictWeeks.length > 0;
                const peers = membershipMap.get(cls.courseCode) || [];
                return (
                  <div
                    key={cls.id}
                    onClick={() => onManualToggleClass(activeMember.id, cls, syncGroupOnSwap)}
                    className={`cursor-pointer rounded-xl border p-2.5 text-xs transition ${
                      isActive
                        ? 'border-blue-500/70 bg-blue-500/15'
                        : isConflict
                        ? 'border-red-500/40 bg-red-950/30 hover:border-red-500/70'
                        : 'border-slate-800 bg-[#161b26] hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-code font-bold text-blue-400">{cls.id}</span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                          {cls.type}
                        </span>
                        <span className="font-mono-code text-[10px] text-slate-400">
                          {cls.courseCode}
                        </span>
                      </div>
                      {isActive ? (
                        <span className="rounded bg-blue-500/30 px-1.5 py-0.5 text-[10px] font-semibold text-blue-200">
                          Đang chọn
                        </span>
                      ) : isConflict ? (
                        <span className="rounded bg-red-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-red-300">
                          Trùng tuần
                        </span>
                      ) : (
                        <Plus className="h-3.5 w-3.5 text-slate-400" />
                      )}
                    </div>
                    <div className="mt-1 truncate font-medium text-slate-100">{cls.courseName}</div>
                    <div className="mt-1 space-y-0.5 text-[10px] text-slate-400">
                      {cls.sessions.length > 0 ? (
                        cls.sessions.map((s, si) => (
                          <div key={si}>
                            {formatDayLabel(s.day)} {s.timeText} · {s.room || 'Chờ phòng'} · Tuần{' '}
                            {s.weeksText}
                          </div>
                        ))
                      ) : (
                        <div>Chưa xếp lịch</div>
                      )}
                      {cls.note && <div className="text-slate-500">{cls.note}</div>}
                      {peers.length > 1 && (
                        <div className="text-indigo-300">
                          Học chung: {peers.map((p) => p.name).join(', ')}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              {manualResults.length === 0 && (
                <div className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500">
                  Không có lớp phù hợp bộ lọc.
                </div>
              )}
            </div>
          </div>
        )}

        {sidebarTab === 'customize' && (
          <div className="space-y-3 text-xs">
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-slate-400">Tiêu đề chính Poster</span>
              <input
                value={posterSettings.title}
                onChange={(e) => onChangePosterSettings({ title: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-slate-400">Dòng phụ / Nhóm</span>
              <input
                value={posterSettings.subtitle}
                onChange={(e) => onChangePosterSettings({ subtitle: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-slate-400">Tên phương án</span>
              <input
                value={posterSettings.planLabel}
                onChange={(e) => onChangePosterSettings({ planLabel: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-slate-400">Cột Thứ Bảy</span>
              <select
                value={posterSettings.saturdayMode}
                onChange={(e) =>
                  onChangePosterSettings({
                    saturdayMode: e.target.value as 'auto' | 'show' | 'hide',
                  })
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
              >
                <option value="auto">Tự động (hiện khi có lớp T7)</option>
                <option value="show">Luôn hiện Thứ Bảy</option>
                <option value="hide">Luôn ẩn Thứ Bảy</option>
              </select>
            </label>
            <div className="space-y-2 rounded-xl border border-slate-800 bg-[#141923] p-3">
              <label className="flex cursor-pointer items-center gap-2 text-slate-200">
                <input
                  type="checkbox"
                  checked={posterSettings.showClassmateBadges}
                  onChange={(e) =>
                    onChangePosterSettings({ showClassmateBadges: e.target.checked })
                  }
                  className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-900 text-blue-500"
                />
                Hiện nhãn bạn học chung trên từng ô môn
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-slate-200">
                <input
                  type="checkbox"
                  checked={posterSettings.compactLightTheme}
                  onChange={(e) =>
                    onChangePosterSettings({ compactLightTheme: e.target.checked })
                  }
                  className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-900 text-blue-500"
                />
                Chế độ nền sáng kiểu bảng in ở tab “Bảng TKB gọn”
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-slate-200">
                <input
                  type="checkbox"
                  checked={posterSettings.showNote}
                  onChange={(e) => onChangePosterSettings({ showNote: e.target.checked })}
                  className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-900 text-blue-500"
                />
                Hiện hộp ghi chú ở đáy Poster
              </label>
            </div>
            {posterSettings.showNote && (
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-slate-400">Nội dung ghi chú</span>
                <textarea
                  rows={3}
                  value={posterSettings.customNote}
                  onChange={(e) => onChangePosterSettings({ customNote: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                />
              </label>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
