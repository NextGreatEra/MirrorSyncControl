import { pgTable, text, integer, doublePrecision, boolean, timestamp, jsonb, uuid, primaryKey, foreignKey, index } from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm';

// Core reference tables

export const agencies = pgTable('agencies', {
  id: text('id').primaryKey(),
  name: text('name'),
  abbrev: text('abbrev'),
  type: text('type'),
  countryCode: text('country_code'),
  lastUpdated: timestamp('last_updated', { withTimezone: true }),
  raw: jsonb('raw').notNull(),
}, (table) => ({
  lastUpdatedIdx: index('agencies_last_updated_idx').on(table.lastUpdated),
}));

export const locations = pgTable('locations', {
  id: text('id').primaryKey(),
  name: text('name'),
  countryCode: text('country_code'),
  totalLaunchCount: integer('total_launch_count'),
  lastUpdated: timestamp('last_updated', { withTimezone: true }),
  raw: jsonb('raw').notNull(),
}, (table) => ({
  lastUpdatedIdx: index('locations_last_updated_idx').on(table.lastUpdated),
}));

export const pads = pgTable('pads', {
  id: text('id').primaryKey(),
  name: text('name'),
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
  locationId: text('location_id'),
  mapUrl: text('map_url'),
  lastUpdated: timestamp('last_updated', { withTimezone: true }),
  raw: jsonb('raw').notNull(),
}, (table) => ({
  locationIdIdx: index('pads_location_id_idx').on(table.locationId),
  lastUpdatedIdx: index('pads_last_updated_idx').on(table.lastUpdated),
  locationIdFk: foreignKey({
    columns: [table.locationId],
    foreignColumns: [locations.id],
  }),
}));

export const launcherConfigs = pgTable('launcher_configs', {
  id: text('id').primaryKey(),
  fullName: text('full_name'),
  family: text('family'),
  variant: text('variant'),
  manufacturerId: text('manufacturer_id'),
  reusable: boolean('reusable'),
  lastUpdated: timestamp('last_updated', { withTimezone: true }),
  raw: jsonb('raw').notNull(),
}, (table) => ({
  manufacturerIdIdx: index('launcher_configs_manufacturer_id_idx').on(table.manufacturerId),
  lastUpdatedIdx: index('launcher_configs_last_updated_idx').on(table.lastUpdated),
  manufacturerIdFk: foreignKey({
    columns: [table.manufacturerId],
    foreignColumns: [agencies.id],
  }),
}));

export const spacecraftConfigs = pgTable('spacecraft_configs', {
  id: text('id').primaryKey(),
  name: text('name'),
  type: text('type'),
  agencyId: text('agency_id'),
  lastUpdated: timestamp('last_updated', { withTimezone: true }),
  raw: jsonb('raw').notNull(),
}, (table) => ({
  agencyIdIdx: index('spacecraft_configs_agency_id_idx').on(table.agencyId),
  lastUpdatedIdx: index('spacecraft_configs_last_updated_idx').on(table.lastUpdated),
  agencyIdFk: foreignKey({
    columns: [table.agencyId],
    foreignColumns: [agencies.id],
  }),
}));

// Launch tables

export const launches = pgTable('launches', {
  id: text('id').primaryKey(),
  name: text('name'),
  statusId: integer('status_id'),
  net: timestamp('net', { withTimezone: true }),
  lastUpdated: timestamp('last_updated', { withTimezone: true }),
  lspId: text('lsp_id'),
  rocketConfigId: text('rocket_config_id'),
  padId: text('pad_id'),
  missionType: text('mission_type'),
  orbit: text('orbit'),
  webcastLive: boolean('webcast_live'),
  slug: text('slug'),
  raw: jsonb('raw').notNull(),
}, (table) => ({
  netIdx: index('launches_net_idx').on(table.net),
  lastUpdatedIdx: index('launches_last_updated_idx').on(table.lastUpdated),
  lspIdIdx: index('launches_lsp_id_idx').on(table.lspId),
  orbitIdx: index('launches_orbit_idx').on(table.orbit),
  rawGinIdx: index('launches_raw_gin_idx').using('gin', table.raw),
  lspIdFk: foreignKey({
    columns: [table.lspId],
    foreignColumns: [agencies.id],
  }),
  rocketConfigIdFk: foreignKey({
    columns: [table.rocketConfigId],
    foreignColumns: [launcherConfigs.id],
  }),
  padIdFk: foreignKey({
    columns: [table.padId],
    foreignColumns: [pads.id],
  }),
}));

export const payloadFlights = pgTable('payload_flights', {
  id: text('id').primaryKey(),
  launchId: text('launch_id'),
  payloadId: text('payload_id'),
  massKg: doublePrecision('mass_kg'),
  orbit: text('orbit'),
  operator: text('operator'),
  raw: jsonb('raw').notNull(),
}, (table) => ({
  launchIdIdx: index('payload_flights_launch_id_idx').on(table.launchId),
  launchIdFk: foreignKey({
    columns: [table.launchId],
    foreignColumns: [launches.id],
  }),
}));

// Junction tables

export const launchPrograms = pgTable('launch_programs', {
  launchId: text('launch_id'),
  programId: text('program_id'),
  programName: text('program_name'),
}, (table) => ({
  pk: primaryKey({ columns: [table.launchId, table.programId] }),
  launchIdFk: foreignKey({
    columns: [table.launchId],
    foreignColumns: [launches.id],
  }),
}));

export const launchCrew = pgTable('launch_crew', {
  launchId: text('launch_id'),
  astronautId: text('astronaut_id'),
  role: text('role'),
}, (table) => ({
  pk: primaryKey({ columns: [table.launchId, table.astronautId] }),
  launchIdFk: foreignKey({
    columns: [table.launchId],
    foreignColumns: [launches.id],
  }),
}));

// Sync & Observability tables

export const apiQueue = pgTable('api_queue', {
  id: uuid('id').primaryKey().defaultRandom(),
  endpoint: text('endpoint'),
  requestUrl: text('request_url'),
  priority: integer('priority'),
  notBefore: timestamp('not_before', { withTimezone: true }),
  cursorHint: jsonb('cursor_hint'),
  status: text('status', { enum: ['queued', 'running', 'done', 'failed', 'skipped', 'deferred'] }),
  attempts: integer('attempts').default(0),
  lastError: text('last_error'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  statusIdx: index('api_queue_status_idx').on(table.status),
  priorityIdx: index('api_queue_priority_idx').on(table.priority),
  notBeforeIdx: index('api_queue_not_before_idx').on(table.notBefore),
  uniqueActiveTaskIdx: index('api_queue_unique_active_task_idx').on(table.endpoint, table.requestUrl),
}));

export const apiCallLog = pgTable('api_call_log', {
  id: uuid('id').primaryKey().defaultRandom(),
  queueId: uuid('queue_id'),
  tsStart: timestamp('ts_start', { withTimezone: true }),
  tsEnd: timestamp('ts_end', { withTimezone: true }),
  method: text('method'),
  url: text('url'),
  httpStatus: integer('http_status'),
  bytesRx: integer('bytes_rx'),
  retryInMs: integer('retry_in_ms'),
  rateBucket: text('rate_bucket'),
  resultCounts: jsonb('result_counts'),
  errorBlob: jsonb('error_blob'),
}, (table) => ({
  tsEndIdx: index('api_call_log_ts_end_idx').on(table.tsEnd),
  queueIdFk: foreignKey({
    columns: [table.queueId],
    foreignColumns: [apiQueue.id],
  }),
}));

export const apiRateState = pgTable('api_rate_state', {
  bucket: text('bucket').primaryKey(),
  windowStart: timestamp('window_start', { withTimezone: true }),
  callsInWindow: integer('calls_in_window'),
  windowLimit: integer('window_limit'),
  cooldownUntil: timestamp('cooldown_until', { withTimezone: true }),
});

export const syncCursors = pgTable('sync_cursors', {
  stream: text('stream').primaryKey(),
  cursor: jsonb('cursor'),
  lastScanAt: timestamp('last_scan_at', { withTimezone: true }),
});

export const ingestDiffLog = pgTable('ingest_diff_log', {
  id: uuid('id').primaryKey().defaultRandom(),
  entity: text('entity'),
  entityId: text('entity_id'),
  field: text('field'),
  oldVal: jsonb('old_val'),
  newVal: jsonb('new_val'),
  changedAt: timestamp('changed_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  changedAtIdx: index('ingest_diff_log_changed_at_idx').on(table.changedAt),
  entityIdx: index('ingest_diff_log_entity_idx').on(table.entity),
}));

// Relations

export const agenciesRelations = relations(agencies, ({ many }) => ({
  launcherConfigs: many(launcherConfigs),
  spacecraftConfigs: many(spacecraftConfigs),
  launches: many(launches),
}));

export const locationsRelations = relations(locations, ({ many }) => ({
  pads: many(pads),
}));

export const padsRelations = relations(pads, ({ one, many }) => ({
  location: one(locations, {
    fields: [pads.locationId],
    references: [locations.id],
  }),
  launches: many(launches),
}));

export const launcherConfigsRelations = relations(launcherConfigs, ({ one, many }) => ({
  manufacturer: one(agencies, {
    fields: [launcherConfigs.manufacturerId],
    references: [agencies.id],
  }),
  launches: many(launches),
}));

export const spacecraftConfigsRelations = relations(spacecraftConfigs, ({ one }) => ({
  agency: one(agencies, {
    fields: [spacecraftConfigs.agencyId],
    references: [agencies.id],
  }),
}));

export const launchesRelations = relations(launches, ({ one, many }) => ({
  lsp: one(agencies, {
    fields: [launches.lspId],
    references: [agencies.id],
  }),
  rocketConfig: one(launcherConfigs, {
    fields: [launches.rocketConfigId],
    references: [launcherConfigs.id],
  }),
  pad: one(pads, {
    fields: [launches.padId],
    references: [pads.id],
  }),
  payloadFlights: many(payloadFlights),
  launchPrograms: many(launchPrograms),
  launchCrew: many(launchCrew),
}));

export const payloadFlightsRelations = relations(payloadFlights, ({ one }) => ({
  launch: one(launches, {
    fields: [payloadFlights.launchId],
    references: [launches.id],
  }),
}));

export const launchProgramsRelations = relations(launchPrograms, ({ one }) => ({
  launch: one(launches, {
    fields: [launchPrograms.launchId],
    references: [launches.id],
  }),
}));

export const launchCrewRelations = relations(launchCrew, ({ one }) => ({
  launch: one(launches, {
    fields: [launchCrew.launchId],
    references: [launches.id],
  }),
}));

export const apiCallLogRelations = relations(apiCallLog, ({ one }) => ({
  queue: one(apiQueue, {
    fields: [apiCallLog.queueId],
    references: [apiQueue.id],
  }),
}));

// Type exports
export type Agency = typeof agencies.$inferSelect;
export type Location = typeof locations.$inferSelect;
export type Pad = typeof pads.$inferSelect;
export type LauncherConfig = typeof launcherConfigs.$inferSelect;
export type SpacecraftConfig = typeof spacecraftConfigs.$inferSelect;
export type Launch = typeof launches.$inferSelect;
export type PayloadFlight = typeof payloadFlights.$inferSelect;
export type ApiQueue = typeof apiQueue.$inferSelect;
export type ApiCallLog = typeof apiCallLog.$inferSelect;
export type ApiRateState = typeof apiRateState.$inferSelect;
export type SyncCursor = typeof syncCursors.$inferSelect;
export type IngestDiffLog = typeof ingestDiffLog.$inferSelect;

export type InsertAgency = typeof agencies.$inferInsert;
export type InsertLocation = typeof locations.$inferInsert;
export type InsertPad = typeof pads.$inferInsert;
export type InsertLauncherConfig = typeof launcherConfigs.$inferInsert;
export type InsertSpacecraftConfig = typeof spacecraftConfigs.$inferInsert;
export type InsertLaunch = typeof launches.$inferInsert;
export type InsertPayloadFlight = typeof payloadFlights.$inferInsert;
export type InsertApiQueue = typeof apiQueue.$inferInsert;
export type InsertApiCallLog = typeof apiCallLog.$inferInsert;
export type InsertApiRateState = typeof apiRateState.$inferInsert;
export type InsertSyncCursor = typeof syncCursors.$inferInsert;
export type InsertIngestDiffLog = typeof ingestDiffLog.$inferInsert;