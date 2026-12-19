import type { ClassSection, GroupPlan, Member, SolverConstraints } from '../types/tkb';
import { compressWeeks } from '../engine/parser';

export function formatDayLabel(day: number): string {
  switch (day) {
    case 2: return 'Thứ 2';
    case 3: return 'Thứ 3';
    case 4: return 'Thứ 4';
    case 5: return 'Thứ 5';
    case 6: return 'Thứ 6';
    case 7: return 'Thứ 7';
    default: return `Thứ ${day}`;
  }
}

export function formatDayShort(day: number): string {
  return day >= 2 && day <= 7 ? `T${day}` : `?`;
}

export function formatQLDTText(classes: ClassSection[], mode: 'lines' | 'comma'): string {
  const ids = Array.from(new Set(classes.map((c) => c.id)));
  return mode === 'lines' ? ids.join('\n') : ids.join(', ');
}

export function computeCredits(classes: ClassSection[]): number {
  const map = new Map<string, number>();
  for (const c of classes) {
    if (!map.has(c.courseCode)) map.set(c.courseCode, c.credits || 0);
  }
  return Array.from(map.values()).reduce((a, b) => a + b, 0);
}

export function formatGroupSummaryText(members: Member[], plan: GroupPlan): string {
  const lines: string[] = [];
  lines.push('=== MÃ LỚP ĐĂNG KÝ QLĐT — HUST GROUP TKB ===');
  lines.push(
    `Chung TN: ${plan.sharedTNStats.matchedCourses}/${plan.sharedTNStats.totalSharedTNCourses} môn · TB ${plan.metrics.avgStudyDays} ngày học/tuần`
  );
  if (plan.metrics.commonOffDays.length > 0) {
    lines.push(`Ngày nghỉ chung cả nhóm: ${plan.metrics.commonOffDays.map(formatDayLabel).join(', ')}`);
  }
  lines.push('');

  for (const m of members) {
    const classes = plan.memberSchedules[m.id] || [];
    const sorted = [...classes].sort((a, b) => a.courseCode.localeCompare(b.courseCode) || a.type.localeCompare(b.type));
    const credits = computeCredits(sorted);
    lines.push(`▸ ${m.name} (${sorted.length} mã lớp · ${credits} TC):`);
    lines.push(`  Mã nhanh: ${sorted.map((c) => c.id).join(', ')}`);
    for (const c of sorted) {
      const sched =
        c.sessions.length > 0
          ? c.sessions.map((s) => `${formatDayLabel(s.day)} ${s.timeText} (${s.room || 'Chờ phòng'}) [${compressWeeks(s.weeks)}]`).join(' + ')
          : 'Chưa xếp lịch';
      lines.push(`  - ${c.id} | ${c.type} | ${c.courseCode} ${c.courseName} | ${sched}`);
    }
    lines.push('');
  }
  return lines.join('\n').trim();
}

export function generateICS(
  memberName: string,
  classes: ClassSection[],
  semesterStartMonday = new Date(2027, 1, 15) // Mon Feb 15, 2027 (approx week 22 HUST 2026.2)
): string {
  const minWeek = Math.min(
    ...classes.flatMap((c) => c.sessions.flatMap((s) => (s.weeks.length > 0 ? s.weeks : [22]))),
    22
  );
  const pad = (n: number) => String(n).padStart(2, '0');
  const fmtDT = (d: Date, minOfDay: number) => {
    const h = Math.floor(minOfDay / 60);
    const m = minOfDay % 60;
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(h)}${pad(m)}00`;
  };

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//HUST Group TKB//VI',
    `X-WR-CALNAME:TKB ${memberName} (HUST 2026.2)`,
    'CALSCALE:GREGORIAN',
  ];

  let uidIdx = 1;
  for (const c of classes) {
    for (const s of c.sessions) {
      const targetWeeks = s.weeks.length > 0 ? s.weeks : [minWeek];
      for (const w of targetWeeks) {
        const eventDate = new Date(semesterStartMonday);
        eventDate.setDate(semesterStartMonday.getDate() + (w - minWeek) * 7 + (s.day - 2));
        lines.push('BEGIN:VEVENT');
        lines.push(`UID:hust-group-${c.id}-${w}-${uidIdx++}@local`);
        lines.push(`DTSTART;TZID=Asia/Ho_Chi_Minh:${fmtDT(eventDate, s.startMin)}`);
        lines.push(`DTEND;TZID=Asia/Ho_Chi_Minh:${fmtDT(eventDate, s.endMin)}`);
        lines.push(`SUMMARY:${c.courseCode} (${c.type}) - ${c.courseName}`);
        lines.push(`LOCATION:${s.room || 'Chờ phòng'}`);
        lines.push(`DESCRIPTION:Mã lớp: ${c.id} | SV: ${memberName} | Tuần: ${w}`);
        lines.push('END:VEVENT');
      }
    }
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface SharePayload {
  v: 1;
  members: Member[];
  constraints: SolverConstraints;
  memberScheduleIds?: Record<string, string[]>;
}

export function encodeShareState(payload: SharePayload): string {
  try {
    const json = JSON.stringify(payload);
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  } catch {
    return '';
  }
}

export function decodeShareState(hashStr: string): SharePayload | null {
  try {
    const raw = hashStr.replace(/^#share=/, '').trim();
    if (!raw) return null;
    const b64 = raw.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as SharePayload;
    if (parsed && parsed.v === 1 && Array.isArray(parsed.members)) return parsed;
    return null;
  } catch {
    return null;
  }
}
