export interface ReviewedDeferral {
  file: string;
  title: string;
  cause: string;
  category: string;
  due: string;
}
export const alpha30Deferrals: {
  version: string;
  restoreIn: string;
  approval: string;
  omittedDuplicateJobs: string[];
  tests: ReviewedDeferral[];
};
export function reviewedTestPatterns(version: string, enabled?: boolean): RegExp[];
export function requiredJobsForVersion(version: string, allRequired: string[]): string[];
