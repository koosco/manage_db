/**
 * Supported database types
 */
export enum DatabaseType {
  MYSQL = "mysql",
  MARIADB = "mariadb",
  POSTGRESQL = "postgresql",
}

export interface BaseDatabaseConfig {
  type: DatabaseType;
  host: string;
  port?: number;
  user: string;
  password: string;
  database: string;
  charset?: string;
  timezone?: string;
}

export interface MariaDBConfig extends BaseDatabaseConfig {
  type: DatabaseType.MARIADB;
  acquireTimeout?: number;
  timeout?: number;
  reconnect?: boolean;
  connectionLimit?: number;
  acquireIncrement?: number;
  idleTimeout?: number;
  minimumIdle?: number;
}

export interface MySQLConfig extends BaseDatabaseConfig {
  type: DatabaseType.MYSQL;
  connectionLimit?: number;
  acquireTimeout?: number;
  timeout?: number;
  reconnect?: boolean;
  queueLimit?: number;
}

export interface PostgreSQLConfig extends BaseDatabaseConfig {
  type: DatabaseType.POSTGRESQL;
  max?: number;
  idleTimeoutMillis?: number;
  connectionTimeoutMillis?: number;
  ssl?: boolean | object;
  statement_timeout?: number;
  query_timeout?: number;
}

export interface DatabaseConnection {
  query(sql: string, params?: any[]): Promise<any>;
  release?(): Promise<void>;
  end?(): Promise<void>;
}

export interface DatabasePool {
  getConnection(): Promise<DatabaseConnection>;
  end(): Promise<void>;
}

export type DatabaseConfig = MariaDBConfig | MySQLConfig | PostgreSQLConfig;

export interface DatabaseAdapter<T extends DatabaseConfig = DatabaseConfig> {
  connect(config: T): Promise<DatabaseConnection>;
  createPool(config: T): DatabasePool;
}
