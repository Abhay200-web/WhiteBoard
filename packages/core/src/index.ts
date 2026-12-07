// Domain types and Zod schemas (the API contract)
export const APP_NAME = 'Whiteboard';

/** Port the Host server listens on (spec §5). */
export const HOST_PORT = 47800;

/** Port of the Host's encrypted (HTTPS) listener; plain HTTP stays on HOST_PORT for browsers. */
export const HOST_HTTPS_PORT = 47443;

export * from './auth';
export * from './backups';
export * from './boards';
export * from './boardTemplates';
export * from './cards';
export * from './colour';
export * from './documents';
export * from './files';
export * from './host';
export * from './members';
export * from './notifications';
export * from './projects';
export * from './report';
export * from './roles';
export * from './savedFilters';
export * from './search';
export * from './dependencies';
export * from './recurrence';
export * from './ics';
export * from './drive';
export * from './tasks';
export * from './time';
export * from './update';
