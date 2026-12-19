import type { ClassSection, ClassSession } from '../types/tkb';

export function weeksOverlap(a: number[], b: number[]): boolean {
  if (a.length === 0 || b.length === 0) return true;
  // Both arrays are sorted ascending
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) return true;
    if (a[i] < b[j]) i++;
    else j++;
  }
  return false;
}

export function getOverlappingWeeks(a: number[], b: number[]): number[] {
  if (a.length === 0 || b.length === 0) return [];
  const res: number[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      res.push(a[i]);
      i++;
      j++;
    } else if (a[i] < b[j]) {
      i++;
    } else {
      j++;
    }
  }
  return res;
}

export function sessionsConflict(
  a: ClassSession[],
  b: ClassSession[],
  allowDifferentWeeks = true
): boolean {
  if (a.length === 0 || b.length === 0) return false;
  for (let i = 0; i < a.length; i++) {
    const s1 = a[i];
    for (let j = 0; j < b.length; j++) {
      const s2 = b[j];
      if (s1.day !== s2.day) continue;
      if (s1.startMin < s2.endMin && s2.startMin < s1.endMin) {
        if (!allowDifferentWeeks) return true;
        if (weeksOverlap(s1.weeks, s2.weeks)) return true;
      }
    }
  }
  return false;
}

export function classesConflict(
  a: ClassSection,
  b: ClassSection,
  allowDifferentWeeks = true
): boolean {
  if (a.id === b.id) return false;
  return sessionsConflict(a.sessions, b.sessions, allowDifferentWeeks);
}

export function getConflictWeeksWithList(
  candidate: ClassSection,
  existing: ClassSection[],
  allowDifferentWeeks = true
): number[] {
  const weeks = new Set<number>();
  for (const ex of existing) {
    if (ex.id === candidate.id) continue;
    for (const s1 of candidate.sessions) {
      for (const s2 of ex.sessions) {
        if (s1.day !== s2.day) continue;
        if (s1.startMin < s2.endMin && s2.startMin < s1.endMin) {
          if (!allowDifferentWeeks) {
            for (const w of s1.weeks) weeks.add(w);
            if (s1.weeks.length === 0) weeks.add(-1);
          } else {
            const ov = getOverlappingWeeks(s1.weeks, s2.weeks);
            if (ov.length > 0) {
              for (const w of ov) weeks.add(w);
            } else if (s1.weeks.length === 0 || s2.weeks.length === 0) {
              weeks.add(-1);
            }
          }
        }
      }
    }
  }
  return Array.from(weeks).sort((a, b) => a - b);
}

export function findConflictingClassIds(
  classes: ClassSection[],
  allowDifferentWeeks = true
): Set<string> {
  const bad = new Set<string>();
  for (let i = 0; i < classes.length; i++) {
    for (let j = i + 1; j < classes.length; j++) {
      if (classesConflict(classes[i], classes[j], allowDifferentWeeks)) {
        bad.add(classes[i].id);
        bad.add(classes[j].id);
      }
    }
  }
  return bad;
}
