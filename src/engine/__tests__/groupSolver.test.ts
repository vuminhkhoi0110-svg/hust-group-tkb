import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Dataset } from '../../types/tkb';
import { parseTimeRange, parseWeeks } from '../parser';
import { findConflictingClassIds, sessionsConflict } from '../conflict';
import { buildCourseMembershipMap, solveGroupSchedules } from '../groupSolver';
import { DEFAULT_CONSTRAINTS, DEFAULT_FOUR_FRIENDS_PRESET } from '../../data/presets';

const datasetPath = path.resolve(process.cwd(), 'public/data/tkb-20262.json');
const dataset: Dataset = JSON.parse(fs.readFileSync(datasetPath, 'utf-8'));

describe('Parser & conflict engine', () => {
  it('parses HUST week ranges and time ranges accurately', () => {
    expect(parseWeeks('22,25-27,33')).toEqual([22, 25, 26, 27, 33]);
    expect(parseWeeks('')).toEqual([]);
    expect(parseTimeRange('0825-1145')).toEqual([505, 705]);
    expect(parseTimeRange('invalid')).toBeNull();
  });

  it('allows overlapping times on disjoint weeks and treats unscheduled TN as non-conflicting', () => {
    const s1 = [{ day: 5, startMin: 480, endMin: 570, timeText: '08:00-09:30', periodStart: 2, periodEnd: 3, shift: 'Sáng', weeks: [28, 34, 38], weeksText: '28,34,38', room: 'D8-809' }];
    const s2 = [{ day: 5, startMin: 480, endMin: 570, timeText: '08:00-09:30', periodStart: 2, periodEnd: 3, shift: 'Sáng', weeks: [30, 35, 39], weeksText: '30,35,39', room: 'D8-803' }];
    expect(sessionsConflict(s1, s2, true)).toBe(false);
    expect(sessionsConflict(s1, s2, false)).toBe(true);
    expect(sessionsConflict(s1, [], true)).toBe(false);
  });
});

describe('Multi-student group solver on real TKB 20262', () => {
  it('solves 4 friends (Khôi, Lợi, Hiển, Sáng) with 100% identical shared LT/BT and 0 conflicts', () => {
    const res = solveGroupSchedules(dataset, DEFAULT_FOUR_FRIENDS_PRESET, DEFAULT_CONSTRAINTS);
    expect(res.diagnostics).toEqual([]);
    expect(res.plans.length).toBeGreaterThanOrEqual(5);
    expect(res.elapsedMs).toBeLessThan(2000);

    const membership = buildCourseMembershipMap(DEFAULT_FOUR_FRIENDS_PRESET);

    for (const plan of res.plans) {
      // Zero conflicts for every member
      for (const m of DEFAULT_FOUR_FRIENDS_PRESET) {
        const list = plan.memberSchedules[m.id] || [];
        const conflicts = findConflictingClassIds(list, true);
        expect(conflicts.size, `Plan ${plan.id} member ${m.name} conflicts: ${Array.from(conflicts)}`).toBe(0);

        // Every enrolled course is present
        for (const sel of m.courses) {
          const hasMain = list.some((c) => c.courseCode === sel.courseCode && c.type !== 'TN');
          expect(hasMain, `Plan ${plan.id} ${m.name} missing LT/BT for ${sel.courseCode}`).toBe(true);
          if (sel.needTN) {
            const hasTN = list.some((c) => c.courseCode === sel.courseCode && c.type === 'TN');
            expect(hasTN, `Plan ${plan.id} ${m.name} missing TN for ${sel.courseCode}`).toBe(true);
          }
        }
      }

      // Every shared course has 100% IDENTICAL LT/BT class IDs across enrolled members
      for (const [code, enrolled] of membership.entries()) {
        if (enrolled.length < 2) continue;
        const sigs = enrolled.map((m) =>
          (plan.memberSchedules[m.id] || [])
            .filter((c) => c.courseCode === code && c.type !== 'TN')
            .map((c) => c.id)
            .sort()
            .join('+')
        );
        expect(new Set(sigs).size, `Plan ${plan.id} course ${code} mismatched LT/BT: ${sigs}`).toBe(1);
      }
    }

    const best = res.plans[0];
    console.log(
      `Best plan: score=${best.score}, elapsed=${res.elapsedMs}ms, plans=${res.plans.length}, TN_shared=${best.sharedTNStats.matchedCourses}/${best.sharedTNStats.totalSharedTNCourses}, commonOff=${best.metrics.commonOffDays.join(',')}, avgDays=${best.metrics.avgStudyDays}`
    );
  });

  it('supports swapping Sáng from SSH1141 to SSH1121 cleanly', () => {
    const altMembers = DEFAULT_FOUR_FRIENDS_PRESET.map((m) =>
      m.id === 'sang'
        ? {
            ...m,
            courses: m.courses.map((c) =>
              c.courseCode === 'SSH1141' ? { ...c, courseCode: 'SSH1121' } : c
            ),
          }
        : m
    );
    const res = solveGroupSchedules(dataset, altMembers, DEFAULT_CONSTRAINTS);
    expect(res.plans.length).toBeGreaterThanOrEqual(5);
  });

  it('respects avoidBeforeMin: 480 (no class before 08:00)', () => {
    const res = solveGroupSchedules(dataset, DEFAULT_FOUR_FRIENDS_PRESET, {
      ...DEFAULT_CONSTRAINTS,
      avoidBeforeMin: 480,
    });
    if (res.plans.length > 0) {
      for (const list of Object.values(res.plans[0].memberSchedules)) {
        for (const c of list) {
          for (const s of c.sessions) {
            expect(s.startMin).toBeGreaterThanOrEqual(480);
          }
        }
      }
    }
  });
});
