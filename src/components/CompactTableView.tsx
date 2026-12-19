import { useMemo } from 'react';
import type { ClassSection, ClassSession, Member, PosterSettings } from '../types/tkb';
import { compressWeeks } from '../engine/parser';
import { computeCredits, formatDayLabel, formatDayShort } from '../utils/export';

interface CompactTableViewProps {
  member: Member;
  allMembers: Member[];
  classes: ClassSection[];
  allMemberSchedules: Record<string, ClassSection[]>;
  posterSettings: PosterSettings;
  semester: string;
  exportRef: React.RefObject<HTMLDivElement | null>;
}

interface FlatRow {
  day: number;
  startMin: number;
  timeText: string;
  courseName: string;
  courseCode: string;
  classId: string;
  type: string;
  room: string;
  weeks: number[];
  weeksLabel: string;
  isTN: boolean;
  mates: string[];
}

export function CompactTableView({
  member,
  allMembers,
  classes,
  allMemberSchedules,
  posterSettings,
  semester,
  exportRef,
}: CompactTableViewProps) {
  const light = posterSettings.compactLightTheme;

  const classMatesById = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const m of allMembers) {
      if (m.id === member.id) continue;
      for (const c of allMemberSchedules[m.id] || []) {
        const list = map.get(c.id) || [];
        list.push(m.name);
        map.set(c.id, list);
      }
    }
    return map;
  }, [allMembers, allMemberSchedules, member.id]);

  const { dayGroups, unscheduled, offDays, hasEarly, credits, alternatingNotes } = useMemo(() => {
    const rows: FlatRow[] = [];
    const uns: ClassSection[] = [];
    const studyDays = new Set<number>();
    let early = false;

    for (const c of classes) {
      if (c.sessions.length === 0) {
        uns.push(c);
        continue;
      }
      for (const s of c.sessions as ClassSession[]) {
        studyDays.add(s.day);
        if (s.startMin < 480) early = true;
        rows.push({
          day: s.day,
          startMin: s.startMin,
          timeText: s.timeText,
          courseName: c.type === 'TN' ? `TN ${c.courseName}` : c.courseName,
          courseCode: c.courseCode,
          classId: c.id,
          type: c.type,
          room: s.room || 'Chờ phòng',
          weeks: s.weeks,
          weeksLabel:
            s.weeks.length >= 14 ? 'Cả kỳ' : compressWeeks(s.weeks),
          isTN: c.type === 'TN',
          mates: classMatesById.get(c.id) || [],
        });
      }
    }

    const groups: { day: number; rows: FlatRow[] }[] = [];
    const notes: string[] = [];
    for (const d of [2, 3, 4, 5, 6, 7]) {
      const list = rows
        .filter((r) => r.day === d)
        .sort((a, b) => a.startMin - b.startMin || a.classId.localeCompare(b.classId));
      if (list.length > 0) {
        groups.push({ day: d, rows: list });
        for (let i = 0; i < list.length; i++) {
          for (let j = i + 1; j < list.length; j++) {
            if (list[i].startMin === list[j].startMin) {
              notes.push(
                `${formatDayLabel(d)} lúc ${list[i].timeText} học xen kẽ giữa ${list[i].courseCode} (${list[i].weeksLabel}) và ${list[j].courseCode} (${list[j].weeksLabel}).`
              );
            }
          }
        }
      }
    }

    return {
      dayGroups: groups,
      unscheduled: uns,
      offDays: [2, 3, 4, 5, 6].filter((d) => !studyDays.has(d)),
      hasEarly: early,
      credits: computeCredits(classes),
      alternatingNotes: notes,
    };
  }, [classes, classMatesById]);

  const wrapperCls = light
    ? 'bg-white text-slate-900 border-slate-200'
    : 'bg-[#0d1118] text-slate-100 border-slate-800';
  const subCls = light ? 'text-slate-600' : 'text-slate-400';
  const theadCls = light
    ? 'bg-[#0f2942] text-white'
    : 'bg-[#162133] text-slate-200';
  const borderCls = light ? 'border-slate-200' : 'border-slate-800';

  return (
    <div
      ref={exportRef}
      className={`overflow-hidden rounded-2xl border shadow-xl ${wrapperCls}`}
    >
      {/* Top Emerald accent bar matching reference Ảnh 4 */}
      <div className="h-2 w-full bg-gradient-to-r from-emerald-700 via-teal-600 to-emerald-500" />

      <div className="p-5 md:p-7">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider">
          <span className="text-emerald-600">
            THỜI KHÓA BIỂU / HỌC KỲ {semester} · {credits} TÍN CHỈ
          </span>
          <span className="text-emerald-600">
            {offDays.length > 0
              ? `NGHỈ ${offDays.map(formatDayLabel).join(', ')}`
              : 'HỌC ĐỦ T2–T6'}
          </span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span
            className="flex h-9 w-9 items-center justify-center rounded-lg text-lg font-extrabold text-white"
            style={{ backgroundColor: member.color }}
          >
            {member.name.slice(0, 1).toUpperCase()}
          </span>
          <h2 className="text-2xl font-extrabold tracking-tight md:text-3xl">
            {member.name} · {hasEarly ? 'Có ca 06:45' : 'Không có ca trước 08:00'}
          </h2>
        </div>

        <p className={`mt-1.5 text-sm ${subCls}`}>
          {posterSettings.subtitle} · {classes.length} mã lớp ({unscheduled.length} lớp TN chưa xếp lịch).
        </p>

        {/* Compact grouped table */}
        <div className={`mt-5 overflow-x-auto rounded-xl border ${borderCls}`}>
          <table className="w-full min-w-[720px] border-collapse text-left text-xs">
            <thead>
              <tr className={`${theadCls} text-[11px] font-bold uppercase tracking-wide`}>
                <th className="w-12 px-2.5 py-2.5">Thứ</th>
                <th className="w-24 px-2.5 py-2.5">Giờ học</th>
                <th className="min-w-[190px] px-3 py-2.5">Học phần</th>
                <th className="w-20 px-2.5 py-2.5">Mã HP</th>
                <th className="w-20 px-2.5 py-2.5">Mã lớp</th>
                <th className="w-24 px-2.5 py-2.5">Phòng</th>
                <th className="w-24 px-2.5 py-2.5">Tuần học</th>
                <th className="w-32 px-2.5 py-2.5">Học cùng</th>
              </tr>
            </thead>
            <tbody>
              {dayGroups.map((g) =>
                g.rows.map((r, ri) => {
                  const rowBg = r.isTN
                    ? light
                      ? 'bg-amber-50'
                      : 'bg-amber-500/10'
                    : r.courseCode.startsWith('PE')
                    ? light
                      ? 'bg-emerald-50/80'
                      : 'bg-emerald-500/10'
                    : light
                    ? ri % 2 === 1
                      ? 'bg-slate-50/70'
                      : 'bg-white'
                    : ri % 2 === 1
                    ? 'bg-slate-900/40'
                    : 'bg-transparent';

                  return (
                    <tr key={`${g.day}-${r.classId}-${ri}`} className={`border-t ${borderCls} ${rowBg}`}>
                      {ri === 0 && (
                        <td
                          rowSpan={g.rows.length}
                          className={`border-r px-3 py-2.5 align-middle font-bold ${borderCls} ${
                            light ? 'bg-slate-50 text-slate-800' : 'bg-slate-900/80 text-slate-100'
                          }`}
                        >
                          {formatDayShort(g.day) === 'T2'
                            ? 'Hai'
                            : formatDayShort(g.day) === 'T3'
                            ? 'Ba'
                            : formatDayShort(g.day) === 'T4'
                            ? 'Tư'
                            : formatDayShort(g.day) === 'T5'
                            ? 'Năm'
                            : formatDayShort(g.day) === 'T6'
                            ? 'Sáu'
                            : 'Bảy'}
                        </td>
                      )}
                      <td className="font-mono-code px-3 py-2 font-semibold whitespace-nowrap">
                        {r.timeText}
                      </td>
                      <td
                        className={`px-3 py-2 font-semibold ${
                          r.isTN
                            ? light
                              ? 'text-amber-800'
                              : 'text-amber-300'
                            : r.courseCode.startsWith('PE')
                            ? light
                              ? 'text-emerald-800'
                              : 'text-emerald-300'
                            : ''
                        }`}
                      >
                        {r.courseName}
                      </td>
                      <td className={`font-mono-code px-3 py-2 ${subCls}`}>{r.courseCode}</td>
                      <td className="font-mono-code px-3 py-2 font-bold">{r.classId}</td>
                      <td className="px-3 py-2">{r.room}</td>
                      <td className="px-3 py-2 font-medium">{r.weeksLabel}</td>
                      <td className="px-3 py-2 text-[11px]">
                        {r.mates.length > 0 ? (
                          <span
                            className={`rounded px-1.5 py-0.5 font-semibold ${
                              light
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-blue-500/20 text-blue-300'
                            }`}
                          >
                            {r.mates.join(', ')}
                          </span>
                        ) : (
                          <span className={subCls}>Riêng</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
              {unscheduled.map((c) => {
                const mates = classMatesById.get(c.id) || [];
                return (
                  <tr
                    key={`uns-${c.id}`}
                    className={`border-t ${borderCls} ${light ? 'bg-amber-50/60' : 'bg-amber-500/10'}`}
                  >
                    <td className={`border-r px-3 py-2 font-semibold ${borderCls}`}>—</td>
                    <td className="px-3 py-2 italic">Chưa xếp</td>
                    <td className="px-3 py-2 font-semibold">
                      {c.type} {c.courseName}
                    </td>
                    <td className={`font-mono-code px-3 py-2 ${subCls}`}>{c.courseCode}</td>
                    <td className="font-mono-code px-3 py-2 font-bold">{c.id}</td>
                    <td className="px-3 py-2">—</td>
                    <td className="px-3 py-2">—</td>
                    <td className="px-3 py-2 text-[11px]">
                      {mates.length > 0 ? mates.join(', ') : 'Riêng'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Footnote */}
        {(alternatingNotes.length > 0 || posterSettings.customNote) && (
          <div
            className={`mt-4 rounded-xl border px-4 py-3 text-xs ${
              light
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
            }`}
          >
            {alternatingNotes.map((n, i) => (
              <div key={i} className="font-semibold">
                {n}
              </div>
            ))}
            {posterSettings.customNote && (
              <div className={alternatingNotes.length > 0 ? 'mt-1 opacity-90' : ''}>
                {posterSettings.customNote}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
