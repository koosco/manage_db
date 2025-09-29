/**
 * CLI-specific types and interfaces for the MDB tool
 */
import {
  LogConfig,
  SSHConfig,
  DatabaseConfigFile,
} from "../../common/types/ConfigTypes";

// Re-export for convenience
export type { LogConfig, SSHConfig };

// Database config for CLI (matches DatabaseConfigFile from common)
export type DatabaseConfig = DatabaseConfigFile;

export interface CliConfig {
  log?: LogConfig;
  ssh?: SSHConfig;
  database?: DatabaseConfig;
}

export interface CommandResult {
  success: boolean;
  data?: any;
  error?: string;
  timestamp: string;
}

export interface Command {
  readonly name: string;
  readonly description: string;
  execute(config: CliConfig, args: string[]): Promise<CommandResult>;
  validateArgs(args: string[]): boolean;
  getUsage(): string;
}

export interface DatabaseInfo {
  version: string;
  server_name: string;
  character_set: string;
  collation: string;
  timezone: string;
  max_connections: number;
  uptime_sec: number;
  threads_connected: number;
  default_engine: string;
  total_db_size_mb: number;
}

export interface UserInfo {
  user: string;
  host: string;
  privileges: string[];
  password_expired: boolean;
  account_locked: boolean;
}

export interface TableInfo {
  table_name: string;
  table_type: string;
  engine: string;
  rows: number;
  data_length: number;
  index_length: number;
  auto_increment?: number;
  create_time: string;
  update_time?: string;
  table_comment: string;
  primary_keys?: string | null;
}

export interface IndexInfo {
  table_name: string;
  index_name: string;
  column_name: string;
  index_type: string;
  unique: boolean;
  nullable: boolean;
  cardinality: number;
  sequence_in_index: number;
}

export interface DatabaseList {
  database_name: string;
  default_character_set: string;
  default_collation: string;
}

/**
 * Detailed column information including type and constraints
 */
export interface ColumnInfo {
  column_name: string;
  data_type: string;
  is_nullable: string;
  column_default: string | null;
  column_key: string; // 'PRI', 'UNI', 'MUL', or empty
  extra: string; // 'auto_increment' or empty
  column_comment?: string;
  character_maximum_length?: number | null;
  numeric_precision?: number | null;
  numeric_scale?: number | null;
}

/**
 * Foreign key constraint information
 */
export interface ForeignKeyInfo {
  constraint_name: string;
  column_name: string;
  referenced_table_name: string;
  referenced_column_name: string;
  update_rule: string;
  delete_rule: string;
}

/**
 * Unique constraint information
 */
export interface UniqueConstraintInfo {
  constraint_name: string;
  column_names: string[];
}

/**
 * Primary key information with auto-increment/sequence details
 */
export interface PrimaryKeyInfo {
  constraint_name: string;
  column_names: string[];
  has_auto_increment: boolean;
  auto_increment_value?: number;
  sequence_name?: string; // For PostgreSQL sequences
}

/**
 * Complete table schema information
 */
export interface TableSchemaInfo {
  table_name: string;
  columns: ColumnInfo[];
  primary_key?: PrimaryKeyInfo;
  foreign_keys: ForeignKeyInfo[];
  unique_constraints: UniqueConstraintInfo[];
  indexes: IndexInfo[];
}
