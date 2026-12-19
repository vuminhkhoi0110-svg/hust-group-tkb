import { CheckCircle2, ClipboardList, Eye, SplitSquareVertical } from 'lucide-react';
import { useMemo } from 'react';
import type { ClassSection, Dataset, Member } from '../types/tkb';
import { compressWeeks } from '../engine/parser';
import { computeCredits, formatDayLabel, formatDayShort } from '../utils/export';

interface GroupComparisonViewProps {
  dataset: Dataset;
  members: Member[];
  schedules: Record<string, ClassSection[]>;
  onSelectMemberTimetable: (memberId: string) => void;
  onOpenQLDTForMember: (memberId: string) => void;
}

export function GroupComparisonView({
  dataset,
  members,
  schedules,
  onSelectMemberTimetable,
  onOpenQLDTForMember,
}: GroupComparisonViewProps) {
  const courseByCode = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of dataset.courses) m.set(c.code, c.name);
    return m;
  }, [dataset.courses]);

  // Build shared courses table (enrolled by >= 2 members)
  const sharedRows = useMemo(() => {
    const courseMap = new Map<string, Member[]>();
    for (const m of members) {
      const seen = new Set<string>();
      for (const s of m.courses) {
        if (seen.has(s.courseCode)) continue;
        seen.add(s.courseCode);
        const list = courseMap.get(s.courseCode) || [];
        list.push(m);
        courseMap.set(s.courseCode, list);
      }
    }

    return Array.from(courseMap.entries())
      .filter(([, enrolled]) => enrolled.length >= 2)
      .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
      .map(([code, enrolled]) => {
        const mainByMember: Record<string, ClassSection[]> = {};
        const tnByMember: Record<string, ClassSection | undefined> = {};
        const tnEnrolled: Member[] = [];

        for (const m of enrolled) {
          const list = (schedules[m.id] || []).filter((c) => c.courseCode === code);
          mainByMember[m.id] = list.filter((c) => c.type !== 'TN');
          const tn = list.find((c) => c.type === 'TN');
          tnByMember[m.id] = tn;
          if (m.courses.find((s) => s.courseCode === code)?.needTN) tnEnrolled.push(m);
        }

        const mainSigs = new Set(
          enrolled.map((m) =>
            (mainByMember[m.id] || [])
              .map((c) => c.id)
              .sort()
              .join('+')
          )
        );
        const mainAllSame = mainSigs.size === 1 && !mainSigs.has('');
        const sampleMain = mainByMember[enrolled[0].id] || [];

        const tnIds = tnEnrolled.map((m) => tnByMember[m.id]?.id || '').filter(Boolean);
        const tnAllSame = tnEnrolled.length >= 2 && new Set(tnIds).size === 1 && tnIds.length === tnEnrolled.length;

        return {
          code,
          name: courseByCode.get(code) || code,
          enrolled,
          sampleMain,
          mainAllSame,
          mainByMember,
          tnEnrolled,
          tnByMember,
          tnAllSame,
        };
      });
  }, [members, schedules, courseByCode]);

  return (
    <div className="space-y-4">
      {/* Member overview cards */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {members.map((m) => {
          const clsList = schedules[m.id] || [];
          const credits = computeCredits(clsList);
          const daySet = new Set<number>();
          let earlyCount = 0;
          for (const c of clsList) {
            for (const s of c.sessions) {
              if (s.day >= 2 && s.day <= 6) daySet.add(s.day);
              if (s.startMin < 480) earlyCount++;
            }
          }
          const offDays = [2, 3, 4, 5, 6].filter((d) => !daySet.has(d));

          return (
            <div
              key={m.id}
              className="flex flex-col rounded-2xl border border-slate-800/90 bg-[#10141d] p-4 shadow-md"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: m.color }}
                  />
                  <span className="text-base font-bold text-white">{m.name}</span>
                </div>
                <span className="rounded-full bg-slate-800 px-2 py-0.5 font-mono-code text-[11px] font-semibold text-slate-200">
                  {credits} TC
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-slate-900/70 p-2">
                  <div className="text-[10px] text-slate-400">Số mã lớp</div>
                  <div className="font-mono-code text-sm font-bold text-white">{clsList.length}</div>
                </div>
                <div className="rounded-lg bg-slate-900/70 p-2">
                  <div className="text-[10px] text-slate-400">Ngày nghỉ T2–T6</div>
                  <div className="text-sm font-bold text-emerald-300">
                    {offDays.length > 0 ? offDays.map(formatDayShort).join(', ') : 'Không'}
                  </div>
                </div>
              </div>
              <div className="mt-2 text-[11px] text-slate-400">
                Học {daySet.size} ngày/tuần · {earlyCount} ca 06:45
              </div>

              <div className="mt-3 flex gap-1.5">
                <button
                  onClick={() => onSelectMemberTimetable(m.id)}
                  className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-100 transition hover:bg-slate-700"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Xem TKB
                </button>
                <button
                  onClick={() => onOpenQLDTForMember(m.id)}
                  className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-blue-300 transition hover:bg-slate-800"
                  title="Lấy mã lớp QLĐT"
                >
                  <ClipboardList className="h-3.5 w-3.5" />
                  Mã
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Shared Courses Matrix */}
      <div className="overflow-hidden rounded-2xl border border-slate-800/90 bg-[#10141d]">
        <div className="border-b border-slate-800/80 px-4 py-3">
          <h3 className="text-sm font-bold text-white">
            Ma trận các học phần học chung ({sharedRows.length} môn)
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            Kiểm tra nhanh toàn bộ mã lớp LT/BT (bắt buộc giống nhau) và lớp Thí nghiệm TN của từng anh em.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-[#0d1118] text-[11px] uppercase tracking-wider text-slate-400">
                <th className="px-4 py-2.5">Học phần</th>
                <th className="px-3 py-2.5">Thành viên chung</th>
                <th className="px-3 py-2.5">Lớp LT / BT chung</th>
                <th className="px-3 py-2.5">Lịch học &amp; Phòng</th>
                <th className="px-4 py-2.5">Lớp Thí nghiệm (TN)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {sharedRows.map((row) => (
                <tr key={row.code} className="hover:bg-slate-800/30">
                  <td className="px-4 py-3">
                    <div className="font-mono-code font-bold text-blue-400">{row.code}</div>
                    <div className="text-slate-200">{row.name}</div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1">
                      {row.enrolled.map((m) => (
                        <span
                          key={m.id}
                          className="inline-flex items-center gap-1 rounded-full bg-slate-800/90 px-2 py-0.5 text-[10px] font-semibold text-slate-100"
                        >
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: m.color }}
                          />
                          {m.name}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    {row.mainAllSame ? (
                      <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 font-mono-code font-semibold text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        {row.sampleMain.map((c) => c.id).join(' + ')}
                      </div>
                    ) : (
                      <div className="space-y-1">
                        {row.enrolled.map((m) => (
                          <div key={m.id} className="flex items-center gap-1.5 text-[11px]">
                            <span className="text-slate-400">{m.name}:</span>
                            <span className="font-mono-code font-semibold text-amber-300">
                              {(row.mainByMember[m.id] || []).map((c) => c.id).join('+') || '—'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-3 text-[11px] text-slate-300">
                    {row.sampleMain.length > 0 ? (
                      row.sampleMain.flatMap((c) =>
                        c.sessions.length > 0
                          ? c.sessions.map((s, si) => (
                              <div key={`${c.id}-${si}`}>
                                {formatDayLabel(s.day)} {s.timeText} ·{' '}
                                <span className="text-slate-400">{s.room || 'Chờ phòng'}</span>
                              </div>
                            ))
                          : [<div key={c.id}>Chưa xếp lịch</div>]
                      )
                    ) : (
                      <span className="text-slate-500">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {row.tnEnrolled.length === 0 ? (
                      <span className="text-slate-500">Không có TN</span>
                    ) : (
                      <div className="space-y-1">
                        <div className="flex items-center gap-1 text-[10px] font-bold">
                          {row.tnAllSame ? (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-emerald-300">
                              <CheckCircle2 className="h-3 w-3" />
                              Chung 100% lớp TN
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-300">
                              <SplitSquareVertical className="h-3 w-3" />
                              Tách ca TN để tránh trùng
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px]">
                          {row.tnEnrolled.map((m) => {
                            const tn = row.tnByMember[m.id];
                            return (
                              <span key={m.id} className="whitespace-nowrap">
                                <span className="text-slate-400">{m.name}:</span>{' '}
                                <span className="font-mono-code font-semibold text-slate-100">
                                  {tn ? tn.id : '—'}
                                </span>
                                {tn && tn.sessions.length > 0 && (
                                  <span className="ml-1 text-[10px] text-slate-500">
                                    ({formatDayShort(tn.sessions[0].day)} {tn.sessions[0].timeText},{' '}
                                    {compressWeeks(tn.sessions[0].weeks)})
                                  </span>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
