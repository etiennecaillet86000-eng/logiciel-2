export function validateImportPayload(payload: unknown): Record<string, any>;
export function assertExerciseSetUpdate(before: any, after: any, options?: { allowReopen?: boolean }): void;
export function assertNoClosedExerciseMutation(before: any, after: any): void;

export function migrateBackupPayload(payload: any): any;
