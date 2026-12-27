// היעד המשפחתי: כל 120 נקודות משפחתיות = פרס אחד לכל הבית. העודף נשמר לפרס הבא.
export const FAMILY_GOAL = 120;
export const PRIZE_MAX = 80;

export function familyGoalState(points) {
  const total = Math.max(0, Math.floor(Number(points) || 0));
  const ready = Math.floor(total / FAMILY_GOAL); // כמה פרסים מחכים למימוש
  return {
    total,
    ready,
    percent: ready ? 100 : Math.round(total / FAMILY_GOAL * 100),
    missing: ready ? 0 : FAMILY_GOAL - total,
    extra: ready ? total - FAMILY_GOAL : 0, // כבר נצברו לפרס הבא
  };
}
