import * as XLSX from 'xlsx';
import type { ClassSection, ClassSession, CourseInfo, Dataset } from '../types/tkb';

export function parseWeeks(raw: unknown): number[] {
  if (raw === null || raw === undefined) return [];
  const s = String(raw).trim();
  if (!s || s.toUpperCase() === 'NULL' || s === '-') return [];
  const weeks = new Set<number>();
  for (const partRaw of s.split(',')) {
    const part = partRaw.trim();
    if (!part) continue;
    if (part.includes('-')) {
      const [aStr, bStr] = part.split('-', 2).map((x) => x.trim());
      if (/^\d+$/.test(aStr) && /^\d+$/.test(bStr)) {
        const a = Number(aStr);
        const b = Number(bStr);
        if (a <= b && b - a <= 60) {
          for (let w = a; w <= b; w++) weeks.add(w);
        }
      }
    } else if (/^\d+$/.test(part)) {
      weeks.add(Number(part));
    }
  }
  return Array.from(weeks).sort((a, b) => a - b);
}

export function parseTimeRange(raw: unknown): [number, number] | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s.includes('-')) return null;
  const [a, b] = s.split('-', 2).map((x) => x.trim());
  if (/^\d{4}$/.test(a) && /^\d{4}$/.test(b)) {
    const startMin = Number(a.slice(0, 2)) * 60 + Number(a.slice(2));
    const endMin = Number(b.slice(0, 2)) * 60 + Number(b.slice(2));
    if (startMin < endMin) return [startMin, endMin];
  }
  return null;
}

export function formatMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function parseCredits(mass: unknown): number {
  if (mass === null || mass === undefined) return 0;
  const s = String(mass).trim();
  const m = s.match(/^(\d+(?:\.\d+)?)/);
  if (m) return Number(m[1]);
  return 0;
}

function cleanStr(val: unknown): string {
  if (val === null || val === undefined) return '';
  const s = String(val).trim();
  return s.toUpperCase() === 'NULL' ? '' : s;
}

function parseIntOrNull(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  if (!s || s.toUpperCase() === 'NULL') return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

export function compressWeeks(weeks: number[]): string {
  if (!weeks || weeks.length === 0) return '—';
  const sorted = Array.from(new Set(weeks)).sort((a, b) => a - b);
  const parts: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === prev + 1) {
      prev = sorted[i];
    } else {
      parts.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = sorted[i];
      prev = sorted[i];
    }
  }
  parts.push(start === prev ? `${start}` : `${start}-${prev}`);
  return parts.join(', ');
}

export function parseExcelWorkbook(buffer: ArrayBuffer): Dataset {
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: null });

  let headerIdx = -1;
  for (let i = 0; i < Math.min(10, rows.length); i++) {
    const r = rows[i] || [];
    if (
      r.some((c) => {
        const s = cleanStr(c);
        return s.includes('Mã_HP') || s.includes('Mã HP') || s.includes('Mã_lớp') || s.includes('Mã lớp');
      })
    ) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) {
    throw new Error('Không tìm thấy dòng tiêu đề (Mã_lớp, Mã_HP) trong file Excel.');
  }

  const title = headerIdx > 0 ? cleanStr(rows[0]?.[0]) || 'THỜI KHÓA BIỂU HUST' : 'THỜI KHÓA BIỂU HUST';
  const mSem = title.toUpperCase().match(/KỲ\s+(\d+)/);
  const semester = mSem ? mSem[1] : '20262';
  const mDate = title.match(/(\d{2}\.\d{2}\.\d{4})/);
  const updatedAt = mDate ? mDate[1] : '';

  const headers = (rows[headerIdx] || []).map((h) => cleanStr(h));
  const colIndex = (candidates: string[]): number => {
    for (const c of candidates) {
      const i = headers.indexOf(c);
      if (i !== -1) return i;
    }
    return -1;
  };

  const iMaLop = colIndex(['Mã_lớp', 'Mã lớp']);
  const iMaLopKem = colIndex(['Mã_lớp_kèm', 'Mã lớp kèm']);
  const iMaHP = colIndex(['Mã_HP', 'Mã HP']);
  const iTenHP = colIndex(['Tên_HP', 'Tên HP']);
  const iTenHPEn = colIndex(['Tên_HP_Tiếng_Anh', 'Tên HP Tiếng Anh']);
  const iKhoiLuong = colIndex(['Khối_lượng', 'Khối lượng']);
  const iGhiChu = colIndex(['Ghi_chú', 'Ghi chú']);
  const iThu = colIndex(['Thứ']);
  const iThoiGian = colIndex(['Thời_gian', 'Thời gian']);
  const iBD = colIndex(['BĐ']);
  const iKT = colIndex(['KT']);
  const iKip = colIndex(['Kíp']);
  const iTuan = colIndex(['Tuần']);
  const iPhong = colIndex(['Phòng']);
  const iCanTN = colIndex(['Cần_TN', 'Cần TN']);
  const iSLDK = colIndex(['SLĐK']);
  const iSLMax = colIndex(['SL_Max', 'SL Max']);
  const iTrangThai = colIndex(['Trạng_thái', 'Trạng thái']);
  const iLoai = colIndex(['Loại_lớp', 'Loại lớp']);
  const iDotMo = colIndex(['Đợt_mở', 'Đợt mở']);
  const iMaQL = colIndex(['Mã_QL', 'Mã QL']);
  const iSchool = colIndex(['Trường_Viện_Khoa', 'Viện/Trường']);

  const classesMap = new Map<string, ClassSection>();
  const coursesMap = new Map<string, CourseInfo & { programSet: Set<string> }>();
  const sessionSigs = new Map<string, Set<string>>();

  for (let ri = headerIdx + 1; ri < rows.length; ri++) {
    const r = rows[ri];
    if (!r) continue;
    const maLop = cleanStr(r[iMaLop]);
    const maHP = cleanStr(r[iMaHP]);
    if (!maLop || !maHP) continue;

    const tenHP = iTenHP >= 0 ? cleanStr(r[iTenHP]) : '';
    const tenHPEn = iTenHPEn >= 0 ? cleanStr(r[iTenHPEn]) : '';
    const mass = iKhoiLuong >= 0 ? cleanStr(r[iKhoiLuong]) : '';
    const credits = parseCredits(mass);
    const school = iSchool >= 0 ? cleanStr(r[iSchool]) : '';
    const program = iMaQL >= 0 ? cleanStr(r[iMaQL]) : '';
    const type = iLoai >= 0 ? cleanStr(r[iLoai]) : '';
    const needTN = (iCanTN >= 0 ? cleanStr(r[iCanTN]).toUpperCase() : '') === 'TN';

    let course = coursesMap.get(maHP);
    if (!course) {
      course = {
        code: maHP,
        name: tenHP,
        nameEn: tenHPEn,
        credits,
        mass,
        school,
        hasTN: false,
        programs: [],
        programSet: new Set<string>(),
      };
      coursesMap.set(maHP, course);
    } else {
      if (!course.name && tenHP) course.name = tenHP;
      if (course.credits === 0 && credits > 0) course.credits = credits;
    }
    if (needTN || type === 'TN') course.hasTN = true;
    if (program) course.programSet.add(program);

    let cls = classesMap.get(maLop);
    if (!cls) {
      cls = {
        id: maLop,
        parentId: (iMaLopKem >= 0 ? cleanStr(r[iMaLopKem]) : '') || maLop,
        courseCode: maHP,
        courseName: tenHP,
        credits,
        school,
        program,
        type,
        note: iGhiChu >= 0 ? cleanStr(r[iGhiChu]) : '',
        status: iTrangThai >= 0 ? cleanStr(r[iTrangThai]) : '',
        term: iDotMo >= 0 ? cleanStr(r[iDotMo]) : '',
        needTN,
        enrolled: iSLDK >= 0 ? parseIntOrNull(r[iSLDK]) : null,
        max: iSLMax >= 0 ? parseIntOrNull(r[iSLMax]) : null,
        sessions: [],
      };
      classesMap.set(maLop, cls);
      sessionSigs.set(maLop, new Set<string>());
    }

    const thuRaw = iThu >= 0 ? cleanStr(r[iThu]) : '';
    const tgRaw = iThoiGian >= 0 ? cleanStr(r[iThoiGian]) : '';
    const tuanRaw = iTuan >= 0 ? cleanStr(r[iTuan]) : '';
    const phong = iPhong >= 0 ? cleanStr(r[iPhong]) : '';
    const tr = parseTimeRange(tgRaw);
    if (/^\d+$/.test(thuRaw) && tr) {
      const sess: ClassSession = {
        day: Number(thuRaw),
        startMin: tr[0],
        endMin: tr[1],
        timeText: `${formatMinutes(tr[0])}-${formatMinutes(tr[1])}`,
        periodStart: iBD >= 0 ? parseIntOrNull(r[iBD]) : null,
        periodEnd: iKT >= 0 ? parseIntOrNull(r[iKT]) : null,
        shift: iKip >= 0 ? cleanStr(r[iKip]) : '',
        weeks: parseWeeks(tuanRaw),
        weeksText: tuanRaw,
        room: phong,
      };
      const sig = `${sess.day}|${sess.startMin}|${sess.endMin}|${sess.room}|${sess.weeksText}`;
      const set = sessionSigs.get(maLop)!;
      if (!set.has(sig)) {
        set.add(sig);
        cls.sessions.push(sess);
      }
    }
  }

  const courses: CourseInfo[] = Array.from(coursesMap.values())
    .sort((a, b) => a.code.localeCompare(b.code))
    .map(({ programSet, ...rest }) => ({
      ...rest,
      programs: Array.from(programSet).sort(),
    }));

  const classes = Array.from(classesMap.values());
  const weeks = Array.from(new Set(classes.flatMap((c) => c.sessions.flatMap((s) => s.weeks)))).sort(
    (a, b) => a - b
  );
  const programs = Array.from(new Set(classes.map((c) => c.program).filter(Boolean))).sort();
  const schools = Array.from(new Set(classes.map((c) => c.school).filter(Boolean))).sort();
  const types = Array.from(new Set(classes.map((c) => c.type).filter(Boolean))).sort();

  return {
    meta: {
      semester,
      updatedAt,
      title,
      totalClasses: classes.length,
      totalCourses: courses.length,
      weeks,
      programs,
      schools,
      types,
    },
    courses,
    classes,
  };
}
