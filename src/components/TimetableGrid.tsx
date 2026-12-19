import { AlertTriangle, Clock, Users } from 'lucide-react';
import { useMemo } from 'react';
import type { ClassSection, ClassSession, Member, PosterSettings } from '../types/tkb';
import { findConflictingClassIds } from '../engine/conflict';
import { compressWeeks } from '../engine/parser';
import { computeCredits, formatDayLabel, formatDayShort } from '../utils/export';

interface TimetableGridProps {
  member: Member;
  allMembers: Member[];
  classes: ClassSection[];
  allMemberSchedules: Record<string, ClassSection[]>;
  selectedWeek: number | null;
  onSelectWeek: (week: number | null) => void;
  posterSettings: PosterSettings;
  allowDifferentWeeksOverlap: boolean;
  onClickClass: (cls: ClassSection) => void;
  exportRef: React.RefObject<HTMLDivElement | null>;
}

const COURSE_COLORS = [
  { bg: 'bg-blue-500/20', border: 'border-blue-400/50', text: 'text-blue-100', sub: 'text-blue-200/80' },
  { bg: 'bg-emerald-500/20', border: 'border-emerald-400/50', text: 'text-emerald-100', sub: 'text-emerald-200/80' },
  { bg: 'bg-amber-500/20', border: 'border-amber-400/50', text: 'text-amber-100', sub: 'text-amber-200/80' },
  { bg: 'bg-violet-500/20', border: 'border-violet-400/50', text: 'text-violet-100', sub: 'text-violet-200/80' },
  { bg: 'bg-cyan-500/20', border: 'border-cyan-400/50', text: 'text-cyan-100', sub: 'text-cyan-200/80' },
  { bg: 'bg-rose-500/20', border: 'border-rose-400/50', text: 'text-rose-100', sub: 'text-rose-200/80' },
  { bg: 'bg-indigo-500/20', border: 'border-indigo-400/50', text: 'text-indigo-100', sub: 'text-indigo-200/80' },
  { bg: 'bg-teal-500/20', border: 'border-teal-400/50', text: 'text-teal-100', sub: 'text-teal-200/80' },
  { bg: 'bg-orange-500/20', border: 'border-orange-400/50', text: 'text-orange-100', sub: 'text-orange-200/80' },
  { bg: 'bg-fuchsia-500/20', border: 'border-fuchsia-400/50', text: 'text-fuchsia-100', sub: 'text-fuchsia-200/80' },
];

function colorForCourse(code: string) {
  let hash = 0;
  for (let i = 0; i < code.length; i++) hash = (hash * 31 + code.charCodeAt(i)) >>> 0;
  return COURSE_COLORS[hash % COURSE_COLORS.length];
}

interface PlacedBlock {
  cls: ClassSection;
  session: ClassSession;
  col: number;
  cols: number;
  isConflict: boolean;
}

function layoutDayBlocks(
  items: { cls: ClassSection; session: ClassSession; isConflict: boolean }[]
): PlacedBlock[] {
  const sorted = [...items].sort(
    (a, b) => a.session.startMin - b.session.startMin || b.session.endMin - a.session.endMin
  );
  const clusters: (typeof sorted)[] = [];
  for (const item of sorted) {
    let placed = false;
    for (const cluster of clusters) {
      const overlaps = cluster.some(
        (c) => item.session.startMin < c.session.endMin && c.session.startMin < item.session.endMin
      );
      if (overlaps) {
        cluster.push(item);
        placed = true;
        break;
      }
    }
    if (!placed) clusters.push([item]);
  }

  const out: PlacedBlock[] = [];
  for (const cluster of clusters) {
    const colEnds: number[] = [];
    const temp: { item: (typeof sorted)[number]; col: number }[] = [];
    for (const item of cluster) {
      let col = colEnds.findIndex((end) => end <= item.session.startMin);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(item.session.endMin);
      } else {
        colEnds[col] = item.session.endMin;
      }
      temp.push({ item, col });
    }
    const totalCols = Math.max(1, colEnds.length);
    for (const t of temp) {
      out.push({
        cls: t.item.cls,
        session: t.item.session,
        col: t.col,
        cols: totalCols,
        isConflict: t.item.isConflict,
      });
    }
  }
  return out;
}

export function TimetableGrid({
  member,
  allMembers,
  classes,
  allMemberSchedules,
  selectedWeek,
  onSelectWeek,
  posterSettings,
  allowDifferentWeeksOverlap,
  onClickClass,
  exportRef,
}: TimetableGridProps) {
  const allWeeks = useMemo(() => {
    const set = new Set<number>();
    for (const c of classes) {
      for (const s of c.sessions) for (const w of s.weeks) set.add(w);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [classes]);

  const conflictingIds = useMemo(
    () => findConflictingClassIds(classes, allowDifferentWeeksOverlap),
    [classes, allowDifferentWeeksOverlap]
  );

  // Map classId -> list of classmates sharing exact same classId
  const classMatesById = useMemo(() => {
    const map = new Map<string, Member[]>();
    for (const m of allMembers) {
      const mClasses = allMemberSchedules[m.id] || [];
      for (const c of mClasses) {
        const list = map.get(c.id) || [];
        if (!list.some((x) => x.id === m.id)) list.push(m);
        map.set(c.id, list);
      }
    }
    return map;
  }, [allMembers, allMemberSchedules]);

  const hasSaturday = classes.some((c) => c.sessions.some((s) => s.day === 7));
  const showSaturday =
    posterSettings.saturdayMode === 'show' ||
    (posterSettings.saturdayMode === 'auto' && hasSaturday);
  const days = showSaturday ? [2, 3, 4, 5, 6, 7] : [2, 3, 4, 5, 6];

  const studyDaySet = new Set<number>();
  let minHour = 7;
  let maxHour = 18;
  for (const c of classes) {
    for (const s of c.sessions) {
      if (s.day >= 2 && s.day <= 7) studyDaySet.add(s.day);
      if (s.startMin < 420) minHour = 6;
      if (s.endMin > 1080) maxHour = Math.min(22, Math.ceil(s.endMin / 60));
    }
  }
  const offDays = [2, 3, 4, 5, 6].filter((d) => !studyDaySet.has(d));
  const credits = computeCredits(classes);
  const unscheduled = classes.filter((c) => c.sessions.length === 0);

  const hourHeight = 62;
  const startMinBound = minHour * 60;
  const totalHeight = (maxHour - minHour) * hourHeight;
  const hours = Array.from({ length: maxHour - minHour + 1 }, (_, i) => minHour + i);

  return (
    <div className="space-y-3">
      {/* Week inspector bar */}
      <div className="no-print flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800/80 bg-[#10141d] px-3 py-2">
        <span className="mr-1 text-[11px] font-semibold text-slate-400">Soi từng tuần:</span>
        <button
          onClick={() => onSelectWeek(null)}
          className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
            selectedWeek === null
              ? 'bg-blue-600 text-white'
              : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
          }`}
        >
          Tất cả tuần
        </button>
        {allWeeks.map((w) => (
          <button
            key={w}
            onClick={() => onSelectWeek(selectedWeek === w ? null : w)}
            className={`font-mono-code cursor-pointer rounded-full px-2 py-1 text-[11px] font-medium transition ${
              selectedWeek === w
                ? 'bg-blue-600 text-white'
                : 'bg-slate-800/70 text-slate-400 hover:bg-slate-700 hover:text-slate-100'
            }`}
          >
            T{w}
          </button>
        ))}
      </div>

      {/* Poster Container (Exportable PNG) */}
      <div
        ref={exportRef}
        className="overflow-hidden rounded-2xl border border-slate-800/90 bg-[#0d1118] p-4 shadow-xl md:p-5"
      >
        {/* Poster header */}
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold tracking-tight text-white md:text-2xl">
              {posterSettings.title} — <span style={{ color: member.color }}>{member.name}</span>
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {posterSettings.subtitle} · {credits} tín chỉ · {classes.length} mã lớp
              {selectedWeek !== null ? ` · Đang lọc Tuần ${selectedWeek}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {conflictingIds.size > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-red-500/40 bg-red-500/15 px-3 py-1 text-xs font-bold text-red-300">
                <AlertTriangle className="h-3.5 w-3.5" />
                Có {conflictingIds.size} lớp trùng giờ
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-3 py-1 text-xs font-bold uppercase tracking-wide text-emerald-300">
              {offDays.length > 0
                ? `Nghỉ ${offDays.map(formatDayShort).join(', ')}`
                : 'Học cả 5 ngày'}
            </span>
          </div>
        </div>

        {/* Grid */}
        <div className="overflow-x-auto">
          <div className="min-w-[680px]">
            {/* Day headers */}
            <div className="grid" style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))` }}>
              <div />
              {days.map((d) => (
                <div
                  key={d}
                  className="border-b border-l border-slate-800/80 py-2 text-center text-[11px] font-bold uppercase tracking-wider text-blue-300"
                >
                  {formatDayLabel(d)}
                </div>
              ))}
            </div>

            {/* Time body */}
            <div
              className="relative grid"
              style={{
                gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))`,
                height: `${totalHeight}px`,
              }}
            >
              {/* Time labels */}
              <div className="relative">
                {hours.slice(0, -1).map((h) => (
                  <div
                    key={h}
                    className="font-mono-code absolute right-2 -translate-y-2 text-[10px] text-slate-500"
                    style={{ top: `${(h - minHour) * hourHeight}px` }}
                  >
                    {String(h).padStart(2, '0')}:00
                  </div>
                ))}
              </div>

              {/* Day columns */}
              {days.map((d) => {
                const rawItems: { cls: ClassSection; session: ClassSession; isConflict: boolean }[] = [];
                for (const c of classes) {
                  for (const s of c.sessions) {
                    if (s.day !== d) continue;
                    if (selectedWeek !== null && s.weeks.length > 0 && !s.weeks.includes(selectedWeek)) {
                      continue;
                    }
                    rawItems.push({
                      cls: c,
                      session: s,
                      isConflict: conflictingIds.has(c.id),
                    });
                  }
                }
                const placed = layoutDayBlocks(rawItems);

                return (
                  <div key={d} className="relative border-l border-slate-800/80">
                    {/* Hour horizontal rules */}
                    {hours.slice(0, -1).map((h) => (
                      <div
                        key={h}
                        className="absolute right-0 left-0 border-t border-slate-800/50"
                        style={{ top: `${(h - minHour) * hourHeight}px` }}
                      />
                    ))}

                    {placed.map((b, bi) => {
                      const top = ((b.session.startMin - startMinBound) / 60) * hourHeight;
                      const height = Math.max(
                        38,
                        ((b.session.endMin - b.session.startMin) / 60) * hourHeight - 2
                      );
                      const widthPct = 100 / b.cols;
                      const leftPct = b.col * widthPct;
                      const color = colorForCourse(b.cls.courseCode);
                      const mates = (classMatesById.get(b.cls.id) || []).filter(
                        (m) => m.id !== member.id
                      );
                      const shortName =
                        b.cls.type === 'TN' ? `TN ${b.cls.courseName}` : b.cls.courseName;

                      return (
                        <button
                          key={`${b.cls.id}-${bi}`}
                          onClick={() => onClickClass(b.cls)}
                          style={{
                            top: `${top + 1}px`,
                            height: `${height}px`,
                            left: `calc(${leftPct}% + 2px)`,
                            width: `calc(${widthPct}% - 4px)`,
                          }}
                          title={`${b.cls.courseCode} (${b.cls.type}) - ${b.cls.courseName}\nMã lớp: ${b.cls.id} · Phòng: ${b.session.room}\nTuần: ${compressWeeks(b.session.weeks)}\nBấm để xem / đổi lớp`}
                          className={`group absolute flex cursor-pointer flex-col overflow-hidden rounded-lg border px-2 py-1 text-left backdrop-blur-sm transition hover:z-20 hover:brightness-110 ${
                            b.isConflict
                              ? 'border-red-500 bg-red-950/80 text-red-100 ring-1 ring-red-500/50'
                              : `${color.bg} ${color.border} ${color.text}`
                          }`}
                        >
                          <div className="line-clamp-2 text-[11px] font-bold leading-tight">
                            {shortName}
                          </div>
                          {b.cols > 1 ? (
                            <>
                              <div className={`font-mono-code mt-0.5 truncate text-[9.5px] ${b.isConflict ? 'text-red-200' : color.sub}`}>
                                {b.session.timeText}
                              </div>
                              <div className={`font-mono-code truncate text-[9.5px] ${b.isConflict ? 'text-red-200/80' : color.sub}`}>
                                {b.cls.id} · {b.session.room || 'Chờ'}
                              </div>
                            </>
                          ) : (
                            <>
                              <div className={`font-mono-code mt-0.5 truncate text-[10px] ${b.isConflict ? 'text-red-200' : color.sub}`}>
                                {b.session.timeText} · {b.cls.id}
                              </div>
                              {height >= 58 && (
                                <div className={`truncate text-[10px] ${b.isConflict ? 'text-red-200/80' : color.sub}`}>
                                  {b.session.room || 'Chờ phòng'}
                                  {b.session.weeks.length > 0 && b.session.weeks.length < 14
                                    ? ` · T${compressWeeks(b.session.weeks)}`
                                    : ''}
                                </div>
                              )}
                            </>
                          )}
                          {posterSettings.showClassmateBadges && height >= 72 && (
                            <div className="mt-auto flex flex-wrap items-center gap-1 pt-0.5">
                              {mates.length > 0 ? (
                                <span className="inline-flex items-center gap-1 rounded bg-slate-950/45 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                                  <Users className="h-2.5 w-2.5 shrink-0" />
                                  <span className="truncate">
                                    {mates.map((m) => m.name).join(', ')}
                                  </span>
                                </span>
                              ) : (
                                <span className="rounded bg-slate-950/35 px-1.5 py-0.5 text-[9px] text-slate-300/80">
                                  Riêng
                                </span>
                              )}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Unscheduled strip (e.g. PH1131 TN 777564) */}
        {unscheduled.length > 0 && (
          <div className="mt-4 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <Clock className="h-3.5 w-3.5" />
              Lớp chưa xếp lịch ({unscheduled.length})
            </div>
            <div className="flex flex-wrap gap-2">
              {unscheduled.map((c) => {
                const mates = (classMatesById.get(c.id) || []).filter((m) => m.id !== member.id);
                return (
                  <button
                    key={c.id}
                    onClick={() => onClickClass(c)}
                    className="cursor-pointer rounded-lg border border-amber-500/30 bg-slate-950/60 px-2.5 py-1.5 text-left text-xs transition hover:border-amber-400"
                  >
                    <span className="font-mono-code font-bold text-amber-300">{c.id}</span>
                    <span className="mx-1.5 text-slate-500">·</span>
                    <span className="font-medium text-slate-100">
                      {c.type} {c.courseCode} – {c.courseName}
                    </span>
                    {mates.length > 0 && (
                      <span className="ml-2 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                        Chung: {mates.map((m) => m.name).join(', ')}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Footer Note */}
        {posterSettings.showNote && posterSettings.customNote && (
          <div className="mt-4 rounded-xl border border-slate-800/90 bg-slate-900/60 px-3.5 py-2.5 text-xs text-slate-300">
            {posterSettings.customNote}
          </div>
        )}
      </div>
    </div>
  );
}
