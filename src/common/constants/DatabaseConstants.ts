/**
 * Database-related constants and enums for type safety and reusability
 */

import { DatabaseType } from "../../core/types/DatabaseTypes";

/**
 * Default port numbers for each database type
 */
export const DEFAULT_PORTS: Record<DatabaseType, number> = {
  [DatabaseType.MARIADB]: 3306,
  [DatabaseType.MYSQL]: 3306,
  [DatabaseType.POSTGRESQL]: 5432,
};

/**
 * Port number validation constants
 */
export const PORT_CONSTRAINTS = {
  MIN: 1,
  MAX: 65535,
} as const;

/**
 * Default timeout values (in milliseconds)
 */
export const DEFAULT_TIMEOUTS = {
  ACQUIRE: 60000, // 60 seconds
  QUERY: 60000, // 60 seconds
  IDLE: 30000, // 30 seconds
  CONNECTION: 2000, // 2 seconds
} as const;

/**
 * Default connection pool settings
 */
export const DEFAULT_POOL_SETTINGS = {
  CONNECTION_LIMIT: 10,
  MAX_CONNECTIONS: 10,
  MIN_CONNECTIONS: 1,
} as const;

/**
 * Configuration file names and paths
 */
export const CONFIG_FILES = {
  DEFAULT_NAME: "config.json",
} as const;

/**
 * Database type validation array (derived from enum)
 */
export const SUPPORTED_DATABASE_TYPES = Object.values(
  DatabaseType,
) as DatabaseType[];
