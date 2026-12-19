import { Check, Copy, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ClassSection, GroupPlan, Member } from '../types/tkb';
import { compressWeeks } from '../engine/parser';
import {
  computeCredits,
  formatDayLabel,
  formatGroupSummaryText,
  formatQLDTText,
} from '../utils/export';

interface QLDTModalProps {
  open: boolean;
  onClose: () => void;
  members: Member[];
  initialMemberId: string;
  schedules: Record<string, ClassSection[]>;
  activePlan: GroupPlan | null;
  onToast: (msg: string) => void;
}

export function QLDTModal({
  open,
  onClose,
  members,
  initialMemberId,
  schedules,
  activePlan,
  onToast,
}: QLDTModalProps) {
  const [tab, setTab] = useState<string>(initialMemberId || members[0]?.id || '');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const effectiveTab =
    tab === 'ALL' || members.some((m) => m.id === tab)
      ? tab
      : initialMemberId || members[0]?.id || '';

  const activeMember = members.find((m) => m.id === effectiveTab);
  const currentClasses = useMemo(() => {
    if (!activeMember) return [];
    return [...(schedules[activeMember.id] || [])].sort(
      (a, b) => a.courseCode.localeCompare(b.courseCode) || a.type.localeCompare(b.type)
    );
  }, [activeMember, schedules]);

  const classMatesById = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const m of members) {
      for (const c of schedules[m.id] || []) {
        const list = map.get(c.id) || [];
        if (!list.includes(m.name)) list.push(m.name);
        map.set(c.id, list);
      }
    }
    return map;
  }, [members, schedules]);

  if (!open) return null;

  const copyText = async (text: string, key: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onToast(msg);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onToast('Không thể copy tự động, hãy bôi đen và Ctrl+C.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm md:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#121620] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h2 className="text-lg font-extrabold text-white">Danh sách mã lớp đăng ký QLĐT</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {effectiveTab === 'ALL'
                ? `Tổng hợp mã lớp cả nhóm (${members.length} thành viên)`
                : `${currentClasses.length} mã lớp · ${computeCredits(currentClasses)} tín chỉ (${activeMember?.name})`}
            </p>
          </div>
          <button
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Member tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-800 bg-[#0d1118] px-5 py-2.5">
          {members.map((m) => (
            <button
              key={m.id}
              onClick={() => setTab(m.id)}
              className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                effectiveTab === m.id
                  ? 'border-blue-500/60 bg-blue-600/20 text-white'
                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: m.color }} />
              {m.name}
            </button>
          ))}
          <button
            onClick={() => setTab('ALL')}
            className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              effectiveTab === 'ALL'
                ? 'border-emerald-500/60 bg-emerald-600/20 text-emerald-200'
                : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
            }`}
          >
            Tất cả nhóm (Zalo)
          </button>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap gap-2 border-b border-slate-800/80 px-5 py-3">
          {effectiveTab !== 'ALL' ? (
            <>
              <button
                onClick={() =>
                  copyText(
                    formatQLDTText(currentClasses, 'lines'),
                    'lines',
                    `Đã copy ${currentClasses.length} mã lớp của ${activeMember?.name} (mỗi mã 1 dòng)!`
                  )
                }
                className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-500"
              >
                {copiedKey === 'lines' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                Copy mỗi mã 1 dòng
              </button>
              <button
                onClick={() =>
                  copyText(
                    formatQLDTText(currentClasses, 'comma'),
                    'comma',
                    `Đã copy ${currentClasses.length} mã lớp của ${activeMember?.name} (cách nhau dấu phẩy)!`
                  )
                }
                className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-100 transition hover:bg-slate-700"
              >
                {copiedKey === 'comma' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                Copy cách nhau dấu phẩy
              </button>
            </>
          ) : (
            <button
              onClick={() => {
                if (!activePlan) return;
                copyText(
                  formatGroupSummaryText(members, activePlan),
                  'group',
                  'Đã copy trọn bộ mã lớp cả nhóm! Dán thẳng vào Zalo/Messenger được luôn.'
                );
              }}
              className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500"
            >
              {copiedKey === 'group' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              Copy trọn bộ gửi Zalo
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto px-5 py-3">
          {effectiveTab === 'ALL' ? (
            <pre className="font-mono-code whitespace-pre-wrap rounded-xl border border-slate-800 bg-[#0d1118] p-4 text-xs leading-relaxed text-slate-200">
              {activePlan ? formatGroupSummaryText(members, activePlan) : 'Chưa có phương án nào.'}
            </pre>
          ) : (
            <table className="w-full min-w-[660px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="py-2 pr-3">Mã lớp</th>
                  <th className="py-2 pr-3">Loại</th>
                  <th className="py-2 pr-3">Học phần</th>
                  <th className="py-2 pr-3">Học cùng</th>
                  <th className="py-2 pr-3">Lịch &amp; Phòng</th>
                  <th className="py-2">Tuần học</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {currentClasses.map((c) => {
                  const mates = (classMatesById.get(c.id) || []).filter(
                    (n) => n !== activeMember?.name
                  );
                  return (
                    <tr key={c.id} className="hover:bg-slate-800/30">
                      <td className="font-mono-code py-2.5 pr-3 font-bold text-blue-400">
                        {c.id}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                          {c.type}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-medium text-slate-100">
                        {c.courseCode} – {c.courseName}
                      </td>
                      <td className="py-2.5 pr-3">
                        {mates.length > 0 ? (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                            {mates.join(', ')}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-500">Riêng</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-300">
                        {c.sessions.length > 0
                          ? c.sessions.map((s, si) => (
                              <div key={si}>
                                {formatDayLabel(s.day)} {s.timeText} · {s.room || 'Chờ phòng'}
                              </div>
                            ))
                          : 'Chưa xếp lịch'}
                      </td>
                      <td className="py-2.5 text-slate-400">
                        {c.sessions.length > 0
                          ? c.sessions.map((s, si) => (
                              <div key={si}>{compressWeeks(s.weeks)}</div>
                            ))
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
