import { DatabaseType } from "../../core/types/DatabaseTypes";

// Configuration file structure types
export interface LogConfig {
  enable: boolean;
  level: "debug" | "info" | "warn" | "error";
}

export interface SSHConfig {
  enable: boolean;
  host: string;
  port: number;
  username: string;
  password?: string;
  privateKeyPath?: string;
}

export interface DatabaseConfigFile {
  type: DatabaseType;
  host: string;
  port?: number;
  user: string;
  password: string;
  name: string; // Maps to 'database' field in DatabaseConfig
  charset?: string;
  timezone?: string;

  // Database-specific fields
  acquireTimeout?: number;
  timeout?: number;
  reconnect?: boolean;
  connectionLimit?: number;
  acquireIncrement?: number;
  idleTimeout?: number;
  minimumIdle?: number;
  queueLimit?: number;
  max?: number;
  idleTimeoutMillis?: number;
  connectionTimeoutMillis?: number;
  ssl?: boolean | object;
  statement_timeout?: number;
  query_timeout?: number;
}

export interface ApplicationConfig {
  log: LogConfig;
  ssh: SSHConfig;
  database: DatabaseConfigFile;
}
