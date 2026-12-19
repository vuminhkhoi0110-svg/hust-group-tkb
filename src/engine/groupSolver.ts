import type {
  ClassSection,
  ClassSession,
  CourseSelection,
  Dataset,
  GroupPlan,
  GroupPlanMetrics,
  Member,
  SharedTNDetail,
  SolveResult,
  SolverConstraints,
} from '../types/tkb';
import { sessionsConflict } from './conflict';

interface OptionBucket {
  sig: string;
  classes: ClassSection[];
  sessions: ClassSession[];
  allVariants: ClassSection[][];
}

function sessionSig(sessions: ClassSession[]): string {
  if (sessions.length === 0) return 'UNSCHEDULED';
  return sessions
    .map((s) => `${s.day}:${s.startMin}-${s.endMin}:${s.weeks.join(',')}`)
    .sort()
    .join('|');
}

function isClassAllowedByConstraints(
  cls: ClassSection,
  program: string,
  noteFilter: string,
  constraints: SolverConstraints
): boolean {
  if (program && cls.program && cls.program !== program) return false;
  if (!constraints.includeEnded && cls.status.toLowerCase().includes('kết thúc')) return false;
  if (
    constraints.hideFull &&
    cls.enrolled !== null &&
    cls.max !== null &&
    cls.max > 0 &&
    cls.enrolled >= cls.max
  ) {
    return false;
  }
  if (noteFilter) {
    const q = noteFilter.toLowerCase().trim();
    const hay = `${cls.note} ${cls.id} ${cls.sessions.map((s) => s.room).join(' ')}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  for (const s of cls.sessions) {
    if (constraints.mandatoryOffDays.includes(s.day)) return false;
    if (constraints.avoidBeforeMin !== null && s.startMin < constraints.avoidBeforeMin) return false;
    if (constraints.avoidAfterMin !== null && s.endMin > constraints.avoidAfterMin) return false;
  }
  return true;
}

function dedupToBuckets(options: ClassSection[][]): OptionBucket[] {
  const map = new Map<string, OptionBucket>();
  for (const opt of options) {
    const sessions = opt.flatMap((c) => c.sessions);
    const sig = sessionSig(sessions);
    const existing = map.get(sig);
    if (existing) {
      existing.allVariants.push(opt);
    } else {
      map.set(sig, {
        sig,
        classes: opt,
        sessions,
        allVariants: [opt],
      });
    }
  }
  return Array.from(map.values());
}

function scoreSessionsForObjective(
  sessions: ClassSession[],
  constraints: SolverConstraints
): number {
  let score = 0;
  for (const s of sessions) {
    if (s.startMin < 480) score -= 18; // avoid 06:45 slightly by default
    if (constraints.objective === 'morning') {
      score += s.endMin <= 710 ? 15 : -10;
    } else if (constraints.objective === 'afternoon') {
      score += s.startMin >= 740 ? 15 : -10;
    }
  }
  return score;
}

function computeMemberMetrics(classes: ClassSection[]): {
  studyDays: number[];
  offDays: number[];
  earlyClasses: number;
  gapMinutes: number;
  credits: number;
} {
  const daySet = new Set<number>();
  const byDay = new Map<number, ClassSession[]>();
  let earlyClasses = 0;
  const seenCourseCredits = new Map<string, number>();

  for (const c of classes) {
    if (!seenCourseCredits.has(c.courseCode)) {
      seenCourseCredits.set(c.courseCode, c.credits || 0);
    }
    for (const s of c.sessions) {
      if (s.day >= 2 && s.day <= 6) daySet.add(s.day);
      else if (s.day === 7) daySet.add(7);
      if (s.startMin < 480) earlyClasses++;
      const list = byDay.get(s.day) || [];
      list.push(s);
      byDay.set(s.day, list);
    }
  }

  let gapMinutes = 0;
  for (const list of byDay.values()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => a.startMin - b.startMin);
    for (let i = 1; i < sorted.length; i++) {
      const gap = sorted[i].startMin - sorted[i - 1].endMin;
      if (gap > 60) {
        // Ignore standard lunch break 11:45-12:30 (45m)
        gapMinutes += gap - 45;
      }
    }
  }

  const studyDays = Array.from(daySet).sort((a, b) => a - b);
  const offDays = [2, 3, 4, 5, 6].filter((d) => !daySet.has(d));
  const credits = Array.from(seenCourseCredits.values()).reduce((acc, v) => acc + v, 0);
  return { studyDays, offDays, earlyClasses, gapMinutes, credits };
}

function getEffectiveCourseSelection(
  members: Member[],
  courseCode: string
): {
  program: string;
  noteFilter: string;
  tnNoteFilter: string;
  pinnedMainId?: string;
  pinnedBTId?: string;
  pinnedTNId?: string;
  defaultProgram: string;
} {
  let program = '';
  let noteFilter = '';
  let tnNoteFilter = '';
  let pinnedMainId: string | undefined;
  let pinnedBTId: string | undefined;
  let pinnedTNId: string | undefined;
  for (const m of members) {
    const sel = m.courses.find((c) => c.courseCode === courseCode);
    if (!sel) continue;
    if (!program && sel.programOverride) program = sel.programOverride;
    if (!noteFilter && sel.noteFilter) noteFilter = sel.noteFilter;
    if (!tnNoteFilter && sel.tnNoteFilter) tnNoteFilter = sel.tnNoteFilter;
    if (!pinnedMainId && sel.pinnedMainId) pinnedMainId = sel.pinnedMainId;
    if (!pinnedBTId && sel.pinnedBTId) pinnedBTId = sel.pinnedBTId;
    if (!pinnedTNId && sel.pinnedTNId) pinnedTNId = sel.pinnedTNId;
  }
  return { program, noteFilter, tnNoteFilter, pinnedMainId, pinnedBTId, pinnedTNId, defaultProgram: '' };
}

function buildMainOptionsForCourse(
  courseClasses: ClassSection[],
  classById: Map<string, ClassSection>,
  program: string,
  noteFilter: string,
  pinnedMainId: string | undefined,
  pinnedBTId: string | undefined,
  constraints: SolverConstraints
): OptionBucket[] {
  // Handle explicit pins first
  if (pinnedMainId || pinnedBTId) {
    const opts: ClassSection[][] = [];
    const main = pinnedMainId ? classById.get(pinnedMainId) : undefined;
    const bt = pinnedBTId ? classById.get(pinnedBTId) : undefined;
    if (main && bt) {
      opts.push([main, bt]);
    } else if (bt) {
      const parent = classById.get(bt.parentId);
      opts.push(parent && parent.id !== bt.id && parent.type === 'LT' ? [parent, bt] : [bt]);
    } else if (main) {
      if (main.type === 'LT') {
        const children = courseClasses.filter((c) => c.type === 'BT' && c.parentId === main.id);
        if (children.length > 0) {
          for (const ch of children) opts.push([main, ch]);
        } else {
          opts.push([main]);
        }
      } else {
        opts.push([main]);
      }
    }
    if (opts.length > 0) return dedupToBuckets(opts);
  }

  const rawOptions: ClassSection[][] = [];
  const hasCombinedOrBT = courseClasses.some(
    (c) => c.type === 'LT+BT' || c.type === 'BT' || c.type === 'TH' || c.type === 'TT'
  );

  for (const c of courseClasses) {
    if (c.type === 'TN') continue;
    if (c.type === 'LT+BT' || c.type === 'TH' || c.type === 'TT' || c.type === 'ĐA' || c.type === 'ĐATN' || c.type === 'KLTN') {
      if (isClassAllowedByConstraints(c, program, noteFilter, constraints)) {
        rawOptions.push([c]);
      }
    } else if (c.type === 'BT') {
      if (!isClassAllowedByConstraints(c, program, noteFilter, constraints)) continue;
      const parent = classById.get(c.parentId);
      if (parent && parent.id !== c.id && parent.type === 'LT') {
        if (isClassAllowedByConstraints(parent, program, '', constraints)) {
          rawOptions.push([parent, c]);
        }
      } else {
        rawOptions.push([c]);
      }
    } else if (c.type === 'LT' && !hasCombinedOrBT) {
      if (isClassAllowedByConstraints(c, program, noteFilter, constraints)) {
        rawOptions.push([c]);
      }
    }
  }

  const buckets = dedupToBuckets(rawOptions);
  buckets.sort((a, b) => scoreSessionsForObjective(b.sessions, constraints) - scoreSessionsForObjective(a.sessions, constraints));
  return buckets;
}

function buildTNOptionsForCourse(
  courseClasses: ClassSection[],
  classById: Map<string, ClassSection>,
  program: string,
  tnNoteFilter: string,
  pinnedTNId: string | undefined,
  constraints: SolverConstraints
): OptionBucket[] {
  if (pinnedTNId) {
    const tn = classById.get(pinnedTNId);
    if (tn) return dedupToBuckets([[tn]]);
  }
  const rawOptions: ClassSection[][] = [];
  for (const c of courseClasses) {
    if (c.type !== 'TN') continue;
    // Note: TN classes might have empty sessions (Chưa xếp lịch) — those pass time filters cleanly
    if (isClassAllowedByConstraints(c, program, tnNoteFilter, constraints)) {
      rawOptions.push([c]);
    }
  }
  const buckets = dedupToBuckets(rawOptions);
  // Prefer scheduled TN with good objective score, then unscheduled TN as fallback
  buckets.sort((a, b) => {
    const sa = a.sessions.length > 0 ? 10 : 0;
    const sb = b.sessions.length > 0 ? 10 : 0;
    if (sb !== sa) return sb - sa;
    return scoreSessionsForObjective(b.sessions, constraints) - scoreSessionsForObjective(a.sessions, constraints);
  });
  return buckets;
}

function conflictsWithList(
  sess: ClassSession[],
  existing: ClassSession[][],
  allowDiffWeeks: boolean
): boolean {
  for (let i = 0; i < existing.length; i++) {
    if (sessionsConflict(sess, existing[i], allowDiffWeeks)) return true;
  }
  return false;
}

function seededShuffle<T>(arr: T[], seed: number): T[] {
  const out = [...arr];
  let s = seed;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function countAddedDays(currentSessions: ClassSession[][], candidate: ClassSession[]): number {
  const existingDays = new Set<number>();
  for (const list of currentSessions) {
    for (const s of list) existingDays.add(s.day);
  }
  let added = 0;
  for (const s of candidate) {
    if (!existingDays.has(s.day)) added++;
  }
  return added;
}

export function solveGroupSchedules(
  dataset: Dataset,
  members: Member[],
  constraints: SolverConstraints,
  options?: { maxPlans?: number; timeBudgetMs?: number }
): SolveResult {
  const t0 = performance.now();
  const maxPlans = options?.maxPlans ?? 40;
  const timeBudgetMs = options?.timeBudgetMs ?? 550;
  const allowDiff = constraints.allowDifferentWeeksOverlap;

  const activeMembers = members.filter((m) => m.courses.length > 0);
  if (activeMembers.length === 0) {
    return {
      plans: [],
      diagnostics: ['Chưa có học phần nào được chọn cho nhóm.'],
      elapsedMs: Math.round(performance.now() - t0),
    };
  }

  const classById = new Map<string, ClassSection>();
  const classesByCourse = new Map<string, ClassSection[]>();
  for (const c of dataset.classes) {
    classById.set(c.id, c);
    let list = classesByCourse.get(c.courseCode);
    if (!list) {
      list = [];
      classesByCourse.set(c.courseCode, list);
    }
    list.push(c);
  }

  // Map courses -> enrolled members
  const courseMembersMap = new Map<string, Member[]>();
  const courseNeedTNMembersMap = new Map<string, Member[]>();

  for (const m of activeMembers) {
    const seen = new Set<string>();
    for (const sel of m.courses) {
      if (seen.has(sel.courseCode)) continue;
      seen.add(sel.courseCode);
      const list = courseMembersMap.get(sel.courseCode) || [];
      list.push(m);
      courseMembersMap.set(sel.courseCode, list);
      if (sel.needTN) {
        const tnList = courseNeedTNMembersMap.get(sel.courseCode) || [];
        tnList.push(m);
        courseNeedTNMembersMap.set(sel.courseCode, tnList);
      }
    }
  }

  const diagnostics: string[] = [];
  const mainBucketsMap = new Map<string, OptionBucket[]>();
  const tnBucketsMap = new Map<string, OptionBucket[]>();

  for (const [courseCode, enrolled] of courseMembersMap.entries()) {
    const courseClasses = classesByCourse.get(courseCode) || [];
    const eff = getEffectiveCourseSelection(enrolled, courseCode);
    const program = eff.program || constraints.defaultProgram;
    let mainBuckets = buildMainOptionsForCourse(
      courseClasses,
      classById,
      program,
      eff.noteFilter,
      eff.pinnedMainId,
      eff.pinnedBTId,
      constraints
    );
    // Smart fallback: some early HUST courses (e.g. MI1121) have 100% of BT rows marked "Kết thúc ĐK"
    // while their paired LT rows are "Đang xếp TKB". Fall back cleanly instead of failing the whole group.
    if (mainBuckets.length === 0 && !constraints.includeEnded) {
      mainBuckets = buildMainOptionsForCourse(
        courseClasses,
        classById,
        program,
        eff.noteFilter,
        eff.pinnedMainId,
        eff.pinnedBTId,
        { ...constraints, includeEnded: true }
      );
    }
    mainBucketsMap.set(courseCode, mainBuckets);
    if (mainBuckets.length === 0) {
      diagnostics.push(
        `Không còn lớp LT/BT phù hợp cho môn ${courseCode} (chương trình: ${program || 'Tất cả'}). Hãy nới lỏng ràng buộc ngày nghỉ/giờ học.`
      );
    }

    const tnEnrolled = courseNeedTNMembersMap.get(courseCode) || [];
    if (tnEnrolled.length > 0) {
      const tnBuckets = buildTNOptionsForCourse(
        courseClasses,
        classById,
        program,
        eff.tnNoteFilter,
        eff.pinnedTNId,
        constraints
      );
      tnBucketsMap.set(courseCode, tnBuckets);
      if (tnBuckets.length === 0) {
        const hasAnyTN = courseClasses.some((c) => c.type === 'TN');
        if (hasAnyTN) {
          diagnostics.push(
            `Không còn lớp TN phù hợp cho môn ${courseCode}. Thử nới lỏng giờ tránh/ngày nghỉ hoặc bỏ chọn TN.`
          );
        }
      }
    }
  }

  if (diagnostics.length > 0) {
    return {
      plans: [],
      diagnostics,
      elapsedMs: Math.round(performance.now() - t0),
    };
  }

  const allCourseCodes = Array.from(courseMembersMap.keys());
  const sharedCourses = allCourseCodes
    .filter((code) => (courseMembersMap.get(code)?.length || 0) >= 2)
    .sort((a, b) => {
      const la = mainBucketsMap.get(a)?.length || 0;
      const lb = mainBucketsMap.get(b)?.length || 0;
      if (la !== lb) return la - lb;
      return (courseMembersMap.get(b)?.length || 0) - (courseMembersMap.get(a)?.length || 0);
    });

  const soloCoursesByMember = new Map<string, string[]>();
  for (const m of activeMembers) {
    const solos = m.courses
      .map((c) => c.courseCode)
      .filter((code) => (courseMembersMap.get(code)?.length || 0) === 1)
      .sort((a, b) => (mainBucketsMap.get(a)?.length || 0) - (mainBucketsMap.get(b)?.length || 0));
    soloCoursesByMember.set(m.id, Array.from(new Set(solos)));
  }

  // Pre-lock single-option solo courses (e.g. EE2000 for Hiển!) to prune dead branches immediately
  const memberBaseSched = new Map<string, ClassSession[][]>();
  const memberFixedSoloClasses = new Map<string, ClassSection[]>();
  const memberRemainingSolos = new Map<string, string[]>();

  for (const m of activeMembers) {
    const baseSched: ClassSession[][] = [];
    const fixedClasses: ClassSection[] = [];
    const rem: string[] = [];
    for (const code of soloCoursesByMember.get(m.id) || []) {
      const buckets = mainBucketsMap.get(code) || [];
      if (buckets.length === 1) {
        if (conflictsWithList(buckets[0].sessions, baseSched, allowDiff)) {
          diagnostics.push(
            `${m.name} bị trùng giờ cố định ở môn ${code} (chỉ có 1 lựa chọn lớp).`
          );
        }
        baseSched.push(buckets[0].sessions);
        fixedClasses.push(...buckets[0].classes);
      } else {
        rem.push(code);
      }
    }
    memberBaseSched.set(m.id, baseSched);
    memberFixedSoloClasses.set(m.id, fixedClasses);
    memberRemainingSolos.set(m.id, rem);
  }

  if (diagnostics.length > 0) {
    return { plans: [], diagnostics, elapsedMs: Math.round(performance.now() - t0) };
  }

  // Helper: solve remaining solo courses for a single member
  function solveSoloForMember(
    member: Member,
    baseSched: ClassSession[][],
    shuffleSeed: number
  ): { classes: ClassSection[]; sched: ClassSession[][] } | null {
    const rem = memberRemainingSolos.get(member.id) || [];
    const curSched = [...baseSched];
    const picked: ClassSection[] = [...(memberFixedSoloClasses.get(member.id) || [])];

    function bt(idx: number): boolean {
      if (idx === rem.length) return true;
      const code = rem[idx];
      let buckets = mainBucketsMap.get(code) || [];
      if (shuffleSeed > 0 && buckets.length > 1) {
        // Light ordering favoring fewer added study days, with small diversity jitter
        buckets = [...buckets].sort((a, b) => {
          const da = countAddedDays(curSched, a.sessions);
          const db = countAddedDays(curSched, b.sessions);
          if (constraints.objective === 'fewest_days' && da !== db) return da - db;
          return scoreSessionsForObjective(b.sessions, constraints) - scoreSessionsForObjective(a.sessions, constraints);
        });
        if (shuffleSeed > 1 && buckets.length > 3) {
          const top = seededShuffle(buckets.slice(0, Math.min(8, buckets.length)), shuffleSeed + idx * 31);
          buckets = [...top, ...buckets.slice(top.length)];
        }
      } else {
        buckets = [...buckets].sort((a, b) => {
          const da = countAddedDays(curSched, a.sessions);
          const db = countAddedDays(curSched, b.sessions);
          if (da !== db) return da - db;
          return scoreSessionsForObjective(b.sessions, constraints) - scoreSessionsForObjective(a.sessions, constraints);
        });
      }
      for (const b of buckets) {
        if (!conflictsWithList(b.sessions, curSched, allowDiff)) {
          curSched.push(b.sessions);
          picked.push(...b.classes);
          if (bt(idx + 1)) return true;
          for (let k = 0; k < b.classes.length; k++) picked.pop();
          curSched.pop();
        }
      }
      return false;
    }

    if (!bt(0)) return null;
    return { classes: picked, sched: curSched };
  }

  // Helper: assign TN classes for all members
  function assignTN(
    memberFullSched: Map<string, ClassSession[][]>,
    memberClasses: Map<string, ClassSection[]>
  ): {
    tnByMember: Map<string, ClassSection[]>;
    perCourse: Record<string, SharedTNDetail>;
    matchedCourses: number;
    totalSharedTNCourses: number;
  } | null {
    const tnByMember = new Map<string, ClassSection[]>();
    const workingSched = new Map<string, ClassSession[][]>();
    for (const m of activeMembers) {
      tnByMember.set(m.id, []);
      workingSched.set(m.id, [...(memberFullSched.get(m.id) || [])]);
    }

    const tnCourses = Array.from(courseNeedTNMembersMap.keys()).filter(
      (code) => (tnBucketsMap.get(code)?.length || 0) > 0
    );

    // Order: shared TN first (most enrolled, fewest buckets)
    const sharedTN = tnCourses
      .filter((code) => (courseNeedTNMembersMap.get(code)?.length || 0) >= 2)
      .sort((a, b) => {
        const na = courseNeedTNMembersMap.get(a)?.length || 0;
        const nb = courseNeedTNMembersMap.get(b)?.length || 0;
        if (nb !== na) return nb - na;
        return (tnBucketsMap.get(a)?.length || 0) - (tnBucketsMap.get(b)?.length || 0);
      });
    const soloTN = tnCourses.filter((code) => (courseNeedTNMembersMap.get(code)?.length || 0) === 1);

    const perCourse: Record<string, SharedTNDetail> = {};
    let matchedCourses = 0;

    // Assign shared TN courses
    for (const code of sharedTN) {
      const enrolled = courseNeedTNMembersMap.get(code) || [];
      const buckets = tnBucketsMap.get(code) || [];
      const byMember: Record<string, string> = {};

      if (constraints.tnMode === 'independent') {
        for (const m of enrolled) {
          const w = workingSched.get(m.id)!;
          const pick = pickBestTN(buckets, w, constraints, allowDiff);
          if (!pick) return null;
          w.push(pick.sessions);
          tnByMember.get(m.id)!.push(...pick.classes);
          byMember[m.id] = pick.classes[0].id;
        }
      } else {
        // prefer_shared or require_shared: find bucket compatible with LARGEST subset of enrolled members
        let bestBucket: OptionBucket | null = null;
        let bestCompatible: Member[] = [];
        let bestBucketScore = -1e9;

        for (const b of buckets) {
          const compat = enrolled.filter((m) => !conflictsWithList(b.sessions, workingSched.get(m.id)!, allowDiff));
          if (constraints.tnMode === 'require_shared' && compat.length < enrolled.length) continue;
          if (compat.length === 0) continue;

          // Score: subset size first, then scheduled over unscheduled, then fewest added days, then objective
          let s = compat.length * 1000;
          if (b.sessions.length > 0) s += 30;
          for (const m of compat) {
            s -= countAddedDays(workingSched.get(m.id)!, b.sessions) * 18;
          }
          s += scoreSessionsForObjective(b.sessions, constraints);
          if (s > bestBucketScore) {
            bestBucketScore = s;
            bestBucket = b;
            bestCompatible = compat;
          }
        }

        if (!bestBucket) return null;

        // Assign bestBucket to compatible members
        for (const m of bestCompatible) {
          const w = workingSched.get(m.id)!;
          w.push(bestBucket.sessions);
          tnByMember.get(m.id)!.push(...bestBucket.classes);
          byMember[m.id] = bestBucket.classes[0].id;
        }

        // Assign remaining members (if prefer_shared couldn't fit all)
        const remaining = enrolled.filter((m) => !byMember[m.id]);
        while (remaining.length > 0) {
          // Try to group remaining members together too!
          let subBestBucket: OptionBucket | null = null;
          let subBestCompat: Member[] = [];
          let subBestScore = -1e9;
          for (const b of buckets) {
            const compat = remaining.filter((m) => !conflictsWithList(b.sessions, workingSched.get(m.id)!, allowDiff));
            if (compat.length === 0) continue;
            let s = compat.length * 1000 + (b.sessions.length > 0 ? 30 : 0);
            for (const m of compat) {
              s -= countAddedDays(workingSched.get(m.id)!, b.sessions) * 18;
            }
            s += scoreSessionsForObjective(b.sessions, constraints);
            if (s > subBestScore) {
              subBestScore = s;
              subBestBucket = b;
              subBestCompat = compat;
            }
          }
          if (!subBestBucket) return null;
          for (const m of subBestCompat) {
            const w = workingSched.get(m.id)!;
            w.push(subBestBucket.sessions);
            tnByMember.get(m.id)!.push(...subBestBucket.classes);
            byMember[m.id] = subBestBucket.classes[0].id;
            const rmIdx = remaining.indexOf(m);
            if (rmIdx >= 0) remaining.splice(rmIdx, 1);
          }
        }
      }

      const idCounts = new Map<string, number>();
      for (const cid of Object.values(byMember)) {
        idCounts.set(cid, (idCounts.get(cid) || 0) + 1);
      }
      const maxGroupSize = Math.max(...Array.from(idCounts.values()));
      const allSame = idCounts.size === 1;
      if (allSame) matchedCourses++;
      perCourse[code] = {
        allSame,
        byMember,
        maxGroupSize,
        totalMembers: enrolled.length,
      };
    }

    // Assign solo TN courses
    for (const code of soloTN) {
      const m = courseNeedTNMembersMap.get(code)![0];
      const buckets = tnBucketsMap.get(code) || [];
      const w = workingSched.get(m.id)!;
      const pick = pickBestTN(buckets, w, constraints, allowDiff);
      if (!pick) return null;
      w.push(pick.sessions);
      tnByMember.get(m.id)!.push(...pick.classes);
    }

    // Ensure memberClasses referenced without lint warning
    void memberClasses;

    return {
      tnByMember,
      perCourse,
      matchedCourses,
      totalSharedTNCourses: sharedTN.length,
    };
  }

  function pickBestTN(
    buckets: OptionBucket[],
    working: ClassSession[][],
    c: SolverConstraints,
    allowD: boolean
  ): OptionBucket | null {
    let best: OptionBucket | null = null;
    let bestScore = -1e9;
    for (const b of buckets) {
      if (conflictsWithList(b.sessions, working, allowD)) continue;
      let s = b.sessions.length > 0 ? 30 : 0;
      s -= countAddedDays(working, b.sessions) * 20;
      s += scoreSessionsForObjective(b.sessions, c);
      if (s > bestScore) {
        bestScore = s;
        best = b;
      }
    }
    return best;
  }

  // Multi-pass search over shared main LT/BT courses for diversity
  const collectedPlans: GroupPlan[] = [];
  const seenSignatures = new Set<string>();
  const targetSkeletons = 120;
  let skeletonCount = 0;

  // Prepare working state
  const chosenShared = new Map<string, OptionBucket>();
  const sharedSched = new Map<string, ClassSession[][]>();
  for (const m of activeMembers) {
    sharedSched.set(m.id, [...(memberBaseSched.get(m.id) || [])]);
  }

  // Pre-verify member selections map for fast lookup
  const enrolledByCourse = new Map<string, Member[]>();
  for (const code of sharedCourses) {
    enrolledByCourse.set(code, courseMembersMap.get(code) || []);
  }

  const deadline = t0 + timeBudgetMs;

  function evaluateSkeleton(passSeed: number) {
    skeletonCount++;
    const memberMainClasses = new Map<string, ClassSection[]>();
    const memberFullSched = new Map<string, ClassSession[][]>();

    // Add shared main classes first
    for (const m of activeMembers) {
      memberMainClasses.set(m.id, []);
    }
    const sharedMainMap: Record<string, string[]> = {};
    for (const [code, bucket] of chosenShared.entries()) {
      sharedMainMap[code] = bucket.classes.map((c) => c.id);
      for (const m of enrolledByCourse.get(code) || []) {
        memberMainClasses.get(m.id)!.push(...bucket.classes);
      }
    }

    // Solve solo main courses for each member
    for (const m of activeMembers) {
      const res = solveSoloForMember(m, sharedSched.get(m.id)!, passSeed);
      if (!res) return;
      memberMainClasses.get(m.id)!.push(...res.classes);
      memberFullSched.set(m.id, res.sched);
    }

    // Solve TN assignment
    const tnRes = assignTN(memberFullSched, memberMainClasses);
    if (!tnRes) return;

    // Signature deduplication based on shared LT/BT + shared TN ids
    const mainSig = sharedCourses
      .map((code) => `${code}:${(sharedMainMap[code] || []).join('+')}`)
      .join(';');
    const tnSig = Object.keys(tnRes.perCourse)
      .sort()
      .map((code) => `${code}:${Object.values(tnRes.perCourse[code].byMember).sort().join(',')}`)
      .join(';');
    const fullSig = `${mainSig}||${tnSig}`;
    if (seenSignatures.has(fullSig)) return;
    seenSignatures.add(fullSig);

    // Build memberSchedules and compute metrics
    const memberSchedules: Record<string, ClassSection[]> = {};
    const memberOffDays: Record<string, number[]> = {};
    const memberStudyDays: Record<string, number[]> = {};
    const memberCredits: Record<string, number> = {};
    let totalStudyDays = 0;
    let totalEarlyClasses = 0;
    let totalGapMinutes = 0;
    let commonOffDays = [2, 3, 4, 5, 6];

    for (const m of activeMembers) {
      const combined = [...(memberMainClasses.get(m.id) || []), ...(tnRes.tnByMember.get(m.id) || [])];
      memberSchedules[m.id] = combined;
      const mm = computeMemberMetrics(combined);
      memberOffDays[m.id] = mm.offDays;
      memberStudyDays[m.id] = mm.studyDays;
      memberCredits[m.id] = mm.credits;
      totalStudyDays += mm.studyDays.length;
      totalEarlyClasses += mm.earlyClasses;
      totalGapMinutes += mm.gapMinutes;
      commonOffDays = commonOffDays.filter((d) => mm.offDays.includes(d));
    }

    const avgStudyDays = Number((totalStudyDays / activeMembers.length).toFixed(1));
    const metrics: GroupPlanMetrics = {
      avgStudyDays,
      commonOffDays,
      totalEarlyClasses,
      memberOffDays,
      memberStudyDays,
      memberCredits,
      totalGapMinutes,
    };

    // Overall group score
    let score = 0;
    score += tnRes.matchedCourses * 160; // strongly reward full shared TN!
    for (const detail of Object.values(tnRes.perCourse)) {
      if (!detail.allSame) {
        score += detail.maxGroupSize * 25; // reward partial shared TN too
      }
    }
    score += commonOffDays.length * 140; // huge win when everyone has the same day off!
    if (constraints.objective === 'fewest_days') {
      score -= avgStudyDays * 130;
    } else {
      score -= avgStudyDays * 55;
    }
    score -= totalEarlyClasses * 12;
    score -= Math.min(totalGapMinutes, 2000) * 0.08;

    if (constraints.objective === 'morning') {
      for (const list of Object.values(memberSchedules)) {
        for (const c of list) {
          for (const s of c.sessions) {
            if (s.endMin <= 710) score += 8;
            else score -= 5;
          }
        }
      }
    } else if (constraints.objective === 'afternoon') {
      for (const list of Object.values(memberSchedules)) {
        for (const c of list) {
          for (const s of c.sessions) {
            if (s.startMin >= 740) score += 8;
            else score -= 5;
          }
        }
      }
    }

    collectedPlans.push({
      id: `plan-${collectedPlans.length + 1}`,
      score: Math.round(score),
      memberSchedules,
      sharedMainMap,
      sharedTNStats: {
        matchedCourses: tnRes.matchedCourses,
        totalSharedTNCourses: tnRes.totalSharedTNCourses,
        perCourse: tnRes.perCourse,
      },
      metrics,
    });
  }

  function runBacktrackPass(passIdx: number, passLimit: number) {
    let foundInPass = 0;
    const perNodeBranchCap = passIdx === 0 ? 12 : 6;

    function bt(i: number) {
      if (
        foundInPass >= passLimit ||
        skeletonCount >= targetSkeletons ||
        performance.now() > deadline
      ) {
        return;
      }
      if (i === sharedCourses.length) {
        const before = collectedPlans.length;
        evaluateSkeleton(passIdx);
        if (collectedPlans.length > before) foundInPass++;
        return;
      }
      const code = sharedCourses[i];
      const enrolled = enrolledByCourse.get(code)!;
      let buckets = mainBucketsMap.get(code) || [];
      if (passIdx > 0 && buckets.length > 1) {
        buckets = seededShuffle(buckets, passIdx * 997 + i * 73);
      }

      let tried = 0;
      for (const b of buckets) {
        if (
          foundInPass >= passLimit ||
          skeletonCount >= targetSkeletons ||
          performance.now() > deadline
        ) {
          break;
        }
        let ok = true;
        for (const m of enrolled) {
          if (conflictsWithList(b.sessions, sharedSched.get(m.id)!, allowDiff)) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        for (const m of enrolled) sharedSched.get(m.id)!.push(b.sessions);
        chosenShared.set(code, b);
        bt(i + 1);
        chosenShared.delete(code);
        for (const m of enrolled) sharedSched.get(m.id)!.pop();
        tried++;
        if (tried >= perNodeBranchCap && sharedCourses.length > 5 && i >= 2) break;
      }
    }

    bt(0);
  }

  // Run 1 ordered pass + 5 diverse shuffled passes
  runBacktrackPass(0, 35);
  for (let p = 1; p <= 6 && performance.now() < deadline && collectedPlans.length < 90; p++) {
    runBacktrackPass(p, 18);
  }

  // Sort by descending score and assign crisp IDs
  collectedPlans.sort((a, b) => b.score - a.score);
  const topPlans = collectedPlans.slice(0, maxPlans).map((p, idx) => ({
    ...p,
    id: `plan-${idx + 1}`,
  }));

  if (topPlans.length === 0) {
    if (constraints.tnMode === 'require_shared') {
      diagnostics.push(
        'Không tìm được phương án ép chung 100% cả lớp TN. Hãy đổi chế độ TN sang "Ưu tiên chung" để mở rộng phương án.'
      );
    } else if (constraints.mandatoryOffDays.length > 0 || constraints.avoidBeforeMin !== null) {
      diagnostics.push(
        'Không tìm được phương án thỏa mãn đồng thời mọi ngày nghỉ / giờ tránh cho cả nhóm. Hãy giảm bớt ngày bắt buộc nghỉ hoặc mở rộng khung giờ.'
      );
    } else {
      diagnostics.push(
        'Không tìm được phương án không trùng giờ với các môn đã chọn. Thử kiểm tra lại lớp ghim hoặc bộ lọc chương trình.'
      );
    }
  }

  return {
    plans: topPlans,
    diagnostics,
    elapsedMs: Math.round(performance.now() - t0),
  };
}

/** Build helper map: courseCode -> list of members taking that course */
export function buildCourseMembershipMap(members: Member[]): Map<string, Member[]> {
  const map = new Map<string, Member[]>();
  for (const m of members) {
    const seen = new Set<string>();
    for (const sel of m.courses) {
      if (seen.has(sel.courseCode)) continue;
      seen.add(sel.courseCode);
      const list = map.get(sel.courseCode) || [];
      list.push(m);
      map.set(sel.courseCode, list);
    }
  }
  return map;
}

export function getMemberCourseSelection(
  member: Member,
  courseCode: string
): CourseSelection | undefined {
  return member.courses.find((c) => c.courseCode === courseCode);
}
