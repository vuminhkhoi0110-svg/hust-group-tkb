import { toPng } from 'html-to-image';
import {
  CheckCircle2,
  Grid3X3,
  LayoutGrid,
  Loader2,
  Table2,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ClassSection,
  CourseSelection,
  Dataset,
  GroupPlan,
  Member,
  PosterSettings,
  SolverConstraints,
} from './types/tkb';
import {
  createEmptyMember,
  DEFAULT_CONSTRAINTS,
  DEFAULT_FOUR_FRIENDS_PRESET,
  DEFAULT_POSTER_SETTINGS,
} from './data/presets';
import { parseExcelWorkbook } from './engine/parser';
import { buildCourseMembershipMap, solveGroupSchedules } from './engine/groupSolver';
import {
  decodeShareState,
  downloadTextFile,
  encodeShareState,
  generateICS,
} from './utils/export';
import { Header } from './components/Header';
import { LeftSidebar } from './components/LeftSidebar';
import { TimetableGrid } from './components/TimetableGrid';
import { GroupComparisonView } from './components/GroupComparisonView';
import { CompactTableView } from './components/CompactTableView';
import { QLDTModal } from './components/QLDTModal';

const STORAGE_KEY = 'hust-group-tkb-state-v1';

interface PersistedState {
  members: Member[];
  constraints: SolverConstraints;
  posterSettings: PosterSettings;
}

function loadInitialState(): PersistedState {
  if (typeof window !== 'undefined') {
    if (window.location.hash.startsWith('#share=')) {
      const shared = decodeShareState(window.location.hash);
      if (shared && shared.members.length > 0) {
        return {
          members: shared.members,
          constraints: { ...DEFAULT_CONSTRAINTS, ...shared.constraints },
          posterSettings: DEFAULT_POSTER_SETTINGS,
        };
      }
    }
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedState>;
        if (Array.isArray(parsed.members) && parsed.members.length > 0) {
          return {
            members: parsed.members,
            constraints: { ...DEFAULT_CONSTRAINTS, ...(parsed.constraints || {}) },
            posterSettings: { ...DEFAULT_POSTER_SETTINGS, ...(parsed.posterSettings || {}) },
          };
        }
      }
    } catch {
      // ignore corrupted storage
    }
  }
  return {
    members: structuredClone(DEFAULT_FOUR_FRIENDS_PRESET),
    constraints: { ...DEFAULT_CONSTRAINTS },
    posterSettings: { ...DEFAULT_POSTER_SETTINGS },
  };
}

export function App() {
  const [initial] = useState<PersistedState>(() => loadInitialState());
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [members, setMembers] = useState<Member[]>(initial.members);
  const [constraints, setConstraints] = useState<SolverConstraints>(initial.constraints);
  const [posterSettings, setPosterSettings] = useState<PosterSettings>(initial.posterSettings);

  const [activeMemberId, setActiveMemberId] = useState<string>(initial.members[0]?.id || 'khoi');
  const [mainView, setMainView] = useState<'grid' | 'compact' | 'group'>('grid');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<'auto' | 'manual' | 'customize'>('auto');
  const [manualSearchSeed, setManualSearchSeed] = useState('');
  const [selectedWeek, setSelectedWeek] = useState<number | null>(null);

  const [plans, setPlans] = useState<GroupPlan[]>([]);
  const [diagnostics, setDiagnostics] = useState<string[]>([]);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [solving, setSolving] = useState(false);

  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [previewPlanId, setPreviewPlanId] = useState<string | null>(null);
  const [manualOverrideSchedules, setManualOverrideSchedules] = useState<Record<
    string,
    ClassSection[]
  > | null>(null);

  const [qldtOpen, setQldtOpen] = useState(false);
  const [qldtMemberId, setQldtMemberId] = useState<string>(initial.members[0]?.id || 'khoi');
  const [toast, setToast] = useState<string | null>(null);
  const [exportingPNG, setExportingPNG] = useState(false);

  const gridExportRef = useRef<HTMLDivElement | null>(null);
  const compactExportRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Save state to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ members, constraints, posterSettings })
      );
    } catch {
      // ignore quota errors
    }
  }, [members, constraints, posterSettings]);

  const runSolver = useCallback(
    (ds: Dataset, mbs: Member[], c: SolverConstraints, quiet = false) => {
      setSolving(true);
      window.setTimeout(() => {
        const res = solveGroupSchedules(ds, mbs, c);
        setPlans(res.plans);
        setDiagnostics(res.diagnostics);
        setElapsedMs(res.elapsedMs);
        setPreviewPlanId(null);
        setManualOverrideSchedules(null);
        if (res.plans.length > 0) {
          setSelectedPlanId(res.plans[0].id);
          if (!quiet) {
            showToast(
              `Tìm thấy ${res.plans.length} phương án trong ${res.elapsedMs} ms (100% chung LT/BT)!`
            );
          }
        } else {
          setSelectedPlanId(null);
          if (!quiet) showToast('Không tìm thấy phương án thỏa mãn ràng buộc.');
        }
        setSolving(false);
      }, 10);
    },
    [showToast]
  );

  // Load default pre-bundled dataset
  useEffect(() => {
    let cancelled = false;
    fetch('/data/tkb-20262.json')
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<Dataset>;
      })
      .then((ds) => {
        if (cancelled) return;
        setDataset(ds);
        runSolver(ds, initial.members, initial.constraints, true);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(`Không thể tải dữ liệu TKB: ${err.message}`);
      });
    return () => {
      cancelled = true;
    };
  }, [initial.constraints, initial.members, runSolver]);

  const activePlan = useMemo(() => {
    if (previewPlanId) return plans.find((p) => p.id === previewPlanId) || null;
    if (selectedPlanId) return plans.find((p) => p.id === selectedPlanId) || null;
    return plans[0] || null;
  }, [plans, previewPlanId, selectedPlanId]);

  const effectiveSchedules = useMemo<Record<string, ClassSection[]>>(() => {
    if (manualOverrideSchedules && !previewPlanId) return manualOverrideSchedules;
    return activePlan?.memberSchedules || {};
  }, [manualOverrideSchedules, previewPlanId, activePlan]);

  const activeMember = useMemo(
    () => members.find((m) => m.id === activeMemberId) || members[0],
    [members, activeMemberId]
  );

  const classById = useMemo(() => {
    const m = new Map<string, ClassSection>();
    if (!dataset) return m;
    for (const c of dataset.classes) m.set(c.id, c);
    return m;
  }, [dataset]);

  const handleUploadExcel = async (file: File) => {
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseExcelWorkbook(buf);
      setDataset(parsed);
      setPosterSettings((s) => ({
        ...s,
        title: `Thời khóa biểu kỳ ${parsed.meta.semester}`,
      }));
      showToast(
        `Đã nạp ${parsed.meta.totalClasses.toLocaleString('vi-VN')} lớp từ ${file.name}!`
      );
      runSolver(parsed, members, constraints, false);
    } catch (err) {
      showToast(`Lỗi đọc file Excel: ${err instanceof Error ? err.message : 'không xác định'}`);
    }
  };

  const handleLoadPreset = () => {
    const fresh = structuredClone(DEFAULT_FOUR_FRIENDS_PRESET);
    setMembers(fresh);
    setConstraints({ ...DEFAULT_CONSTRAINTS });
    setActiveMemberId(fresh[0].id);
    setSelectedWeek(null);
    if (dataset) runSolver(dataset, fresh, { ...DEFAULT_CONSTRAINTS }, false);
    showToast('Đã khôi phục mẫu 4 anh em: Khôi, Lợi, Hiển, Sáng.');
  };

  const handleAddMember = (name: string) => {
    const m = createEmptyMember(members.length, name);
    setMembers((prev) => [...prev, m]);
    setActiveMemberId(m.id);
    showToast(`Đã thêm thành viên ${m.name}.`);
  };

  const handleRenameMember = (id: string, name: string) => {
    setMembers((prev) => prev.map((m) => (m.id === id ? { ...m, name } : m)));
  };

  const handleDeleteMember = (id: string) => {
    setMembers((prev) => {
      const next = prev.filter((m) => m.id !== id);
      if (activeMemberId === id && next[0]) setActiveMemberId(next[0].id);
      return next;
    });
  };

  const handleAddCourse = (memberId: string, courseCode: string) => {
    const info = dataset?.courses.find((c) => c.code === courseCode);
    setMembers((prev) =>
      prev.map((m) => {
        if (m.id !== memberId) return m;
        if (m.courses.some((c) => c.courseCode === courseCode)) return m;
        return {
          ...m,
          courses: [...m.courses, { courseCode, needTN: Boolean(info?.hasTN) }],
        };
      })
    );
  };

  const handleRemoveCourse = (memberId: string, courseCode: string) => {
    setMembers((prev) =>
      prev.map((m) =>
        m.id === memberId
          ? { ...m, courses: m.courses.filter((c) => c.courseCode !== courseCode) }
          : m
      )
    );
  };

  const handleUpdateCourse = (
    memberId: string,
    courseCode: string,
    patch: Partial<CourseSelection>
  ) => {
    setMembers((prev) =>
      prev.map((m) =>
        m.id === memberId
          ? {
              ...m,
              courses: m.courses.map((c) =>
                c.courseCode === courseCode ? { ...c, ...patch } : c
              ),
            }
          : m
      )
    );
  };

  const handleSwapSSHForMember = (memberId: string, fromCode: string, toCode: string) => {
    const nextMembers = members.map((m) => {
      if (m.id !== memberId) return m;
      return {
        ...m,
        courses: m.courses.map((c) =>
          c.courseCode === fromCode ? { ...c, courseCode: toCode } : c
        ),
      };
    });
    setMembers(nextMembers);
    showToast(`Đã đổi sang ${toCode} và đang xếp lại lịch nhóm...`);
    if (dataset) runSolver(dataset, nextMembers, constraints, false);
  };

  const handleManualToggleClass = (memberId: string, cls: ClassSection, syncGroup: boolean) => {
    const base = structuredClone(effectiveSchedules);
    const membership = buildCourseMembershipMap(members);
    const targets =
      syncGroup && cls.type !== 'TN'
        ? (membership.get(cls.courseCode) || []).map((m) => m.id)
        : [memberId];

    // If this class belongs to paired LT/BT, bring its parent LT along
    const toAdd: ClassSection[] = [cls];
    if (cls.type === 'BT' && cls.parentId && cls.parentId !== cls.id) {
      const parent = classById.get(cls.parentId);
      if (parent && parent.type === 'LT') toAdd.unshift(parent);
    }

    const activeList = base[memberId] || [];
    const alreadyHas = activeList.some((c) => c.id === cls.id);

    for (const tid of targets) {
      const cur = base[tid] || [];
      if (alreadyHas) {
        base[tid] = cur.filter((c) => c.id !== cls.id);
      } else {
        // Remove previous class(es) of same course & slot-type before adding
        const filtered =
          cls.type === 'TN'
            ? cur.filter((c) => !(c.courseCode === cls.courseCode && c.type === 'TN'))
            : cur.filter((c) => !(c.courseCode === cls.courseCode && c.type !== 'TN'));
        base[tid] = [...filtered, ...toAdd];
      }
    }

    setManualOverrideSchedules(base);
    setPreviewPlanId(null);
    if (alreadyHas) {
      showToast(`Đã gỡ lớp ${cls.id} (${cls.courseCode}).`);
    } else if (targets.length > 1) {
      showToast(`Đã đổi sang lớp ${cls.id} và đồng bộ cho ${targets.length} anh em!`);
    } else {
      showToast(`Đã chọn lớp ${cls.id} (${cls.courseCode}).`);
    }
  };

  const handleExportICS = () => {
    if (!activeMember) return;
    const classes = effectiveSchedules[activeMember.id] || [];
    if (classes.length === 0) {
      showToast('Chưa có lớp nào để xuất .ics.');
      return;
    }
    const content = generateICS(activeMember.name, classes);
    downloadTextFile(`TKB-${activeMember.name}-20262.ics`, content, 'text/calendar;charset=utf-8');
    showToast(`Đã tải file lịch .ics cho ${activeMember.name}!`);
  };

  const handleShare = async () => {
    const encoded = encodeShareState({
      v: 1,
      members,
      constraints,
    });
    const url = `${window.location.origin}${window.location.pathname}#share=${encoded}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Đã copy link chia sẻ nhóm! Gửi qua Zalo/Messenger là mở đúng cấu hình ngay.');
    } catch {
      window.location.hash = `share=${encoded}`;
      showToast('Đã cập nhật link chia sẻ trên thanh địa chỉ trình duyệt.');
    }
  };

  const handleExportPNG = async () => {
    const targetRef = mainView === 'compact' ? compactExportRef : gridExportRef;
    const node = targetRef.current;
    if (!node || !activeMember) {
      showToast('Hãy chuyển sang tab Lưới tuần hoặc Bảng TKB gọn để xuất ảnh PNG.');
      return;
    }
    try {
      setExportingPNG(true);
      const dataUrl = await toPng(node, {
        pixelRatio: 2,
        backgroundColor:
          mainView === 'compact' && posterSettings.compactLightTheme ? '#ffffff' : '#0d1118',
      });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `TKB-${activeMember.name}-${mainView === 'compact' ? 'bang' : 'tuan'}-20262.png`;
      a.click();
      showToast(`Đã tải ảnh TKB của ${activeMember.name}!`);
    } catch {
      showToast('Xuất ảnh PNG thất bại. Hãy thử lại hoặc dùng chụp màn hình.');
    } finally {
      setExportingPNG(false);
    }
  };

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b0e14] p-6 text-center text-slate-200">
        <div className="max-w-md rounded-2xl border border-red-500/40 bg-red-950/30 p-6">
          <h1 className="text-lg font-bold text-red-200">Không tải được dữ liệu thời khóa biểu</h1>
          <p className="mt-2 text-sm text-red-300/80">{loadError}</p>
        </div>
      </div>
    );
  }

  if (!dataset || !activeMember) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#0b0e14] text-slate-300">
        <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
        <div className="text-sm font-medium">
          Đang nạp 8.756 lớp học phần HUST kỳ 2026.2...
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#0b0e14] text-slate-100 md:h-screen md:overflow-hidden">
      <Header
        meta={dataset.meta}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        onUploadExcel={handleUploadExcel}
        onLoadPreset={handleLoadPreset}
        onOpenQLDT={() => {
          setQldtMemberId(activeMember.id);
          setQldtOpen(true);
        }}
        onExportICS={handleExportICS}
        onShare={handleShare}
        onExportPNG={handleExportPNG}
        exportingPNG={exportingPNG}
      />

      <div className="flex flex-1 flex-col md:flex-row md:overflow-hidden">
        {sidebarOpen && (
          <LeftSidebar
            dataset={dataset}
            members={members}
            activeMemberId={activeMember.id}
            onSelectActiveMember={setActiveMemberId}
            onAddMember={handleAddMember}
            onRenameMember={handleRenameMember}
            onDeleteMember={handleDeleteMember}
            onAddCourse={handleAddCourse}
            onRemoveCourse={handleRemoveCourse}
            onUpdateCourse={handleUpdateCourse}
            onSwapSSHForMember={handleSwapSSHForMember}
            constraints={constraints}
            onChangeConstraints={(patch) => setConstraints((prev) => ({ ...prev, ...patch }))}
            onSolve={() => runSolver(dataset, members, constraints, false)}
            solving={solving}
            plans={plans}
            diagnostics={diagnostics}
            elapsedMs={elapsedMs}
            selectedPlanId={selectedPlanId}
            previewPlanId={previewPlanId}
            onPreviewPlan={(id) => setPreviewPlanId(id)}
            onApplyPlan={(id) => {
              setSelectedPlanId(id);
              setPreviewPlanId(null);
              setManualOverrideSchedules(null);
              showToast(`Đã áp dụng ${id.replace('plan-', 'Phương án #')}!`);
            }}
            activeSchedules={effectiveSchedules}
            onManualToggleClass={handleManualToggleClass}
            posterSettings={posterSettings}
            onChangePosterSettings={(patch) =>
              setPosterSettings((prev) => ({ ...prev, ...patch }))
            }
            sidebarTab={sidebarTab}
            onChangeSidebarTab={setSidebarTab}
            manualSearchSeed={manualSearchSeed}
          />
        )}

        {/* Main workspace */}
        <main className="flex-1 overflow-y-auto p-3 md:p-4">
          {/* Top view & member switcher bar */}
          <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
            {/* Member quick tabs */}
            <div className="flex flex-wrap items-center gap-1.5">
              {members.map((m) => {
                const isAct = m.id === activeMember.id && mainView !== 'group';
                return (
                  <button
                    key={m.id}
                    onClick={() => {
                      setActiveMemberId(m.id);
                      if (mainView === 'group') setMainView('grid');
                    }}
                    className={`flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                      isAct
                        ? 'border-blue-500/60 bg-slate-800 text-white shadow-sm'
                        : 'border-slate-800 bg-[#10141d] text-slate-400 hover:border-slate-700 hover:text-slate-200'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: m.color }}
                    />
                    {m.name}
                  </button>
                );
              })}

              <button
                onClick={() => setMainView('group')}
                className={`flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  mainView === 'group'
                    ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                    : 'border-slate-800 bg-[#10141d] text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                So sánh cả nhóm
              </button>
            </div>

            {/* View mode toggle */}
            <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-[#10141d] p-1">
              {[
                { id: 'grid' as const, label: 'Lưới tuần', icon: LayoutGrid },
                { id: 'compact' as const, label: 'Bảng TKB gọn', icon: Table2 },
                { id: 'group' as const, label: 'Ma trận chung', icon: Grid3X3 },
              ].map((v) => {
                const Icon = v.icon;
                const active = mainView === v.id;
                return (
                  <button
                    key={v.id}
                    onClick={() => setMainView(v.id)}
                    className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      active
                        ? 'bg-blue-600/25 text-blue-200'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{v.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Preview Banner */}
          {previewPlanId && (
            <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-500/40 bg-blue-500/15 px-3.5 py-2 text-xs text-blue-100">
              <span>
                Đang xem trước <strong>{previewPlanId.replace('plan-', 'Phương án #')}</strong>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => {
                    setSelectedPlanId(previewPlanId);
                    setPreviewPlanId(null);
                    setManualOverrideSchedules(null);
                    showToast(`Đã áp dụng ${previewPlanId.replace('plan-', 'Phương án #')}!`);
                  }}
                  className="cursor-pointer rounded-lg bg-emerald-600 px-3 py-1 font-semibold text-white hover:bg-emerald-500"
                >
                  Áp dụng
                </button>
                <button
                  onClick={() => setPreviewPlanId(null)}
                  className="cursor-pointer rounded-lg border border-slate-600 bg-slate-800 px-3 py-1 font-semibold text-slate-200 hover:bg-slate-700"
                >
                  Hủy
                </button>
              </div>
            </div>
          )}

          {/* Content */}
          {mainView === 'grid' && (
            <TimetableGrid
              member={activeMember}
              allMembers={members}
              classes={effectiveSchedules[activeMember.id] || []}
              allMemberSchedules={effectiveSchedules}
              selectedWeek={selectedWeek}
              onSelectWeek={setSelectedWeek}
              posterSettings={posterSettings}
              allowDifferentWeeksOverlap={constraints.allowDifferentWeeksOverlap}
              onClickClass={(cls) => {
                setManualSearchSeed(cls.courseCode);
                setSidebarOpen(true);
                setSidebarTab('manual');
              }}
              exportRef={gridExportRef}
            />
          )}

          {mainView === 'compact' && (
            <CompactTableView
              member={activeMember}
              allMembers={members}
              classes={effectiveSchedules[activeMember.id] || []}
              allMemberSchedules={effectiveSchedules}
              posterSettings={posterSettings}
              semester={dataset.meta.semester}
              exportRef={compactExportRef}
            />
          )}

          {mainView === 'group' && (
            <GroupComparisonView
              dataset={dataset}
              members={members}
              schedules={effectiveSchedules}
              onSelectMemberTimetable={(id) => {
                setActiveMemberId(id);
                setMainView('grid');
              }}
              onOpenQLDTForMember={(id) => {
                setQldtMemberId(id);
                setQldtOpen(true);
              }}
            />
          )}
        </main>
      </div>

      <QLDTModal
        open={qldtOpen}
        onClose={() => setQldtOpen(false)}
        members={members}
        initialMemberId={qldtMemberId}
        schedules={effectiveSchedules}
        activePlan={activePlan}
        onToast={showToast}
      />

      {toast && (
        <div className="no-print fixed right-4 bottom-4 z-50 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-[#121a22] px-4 py-2.5 text-xs font-semibold text-emerald-200 shadow-2xl">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
