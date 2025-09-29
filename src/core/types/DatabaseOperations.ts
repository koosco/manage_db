import {
  UserInfo,
  DatabaseList,
  IndexInfo,
  DatabaseInfo,
  TableInfo,
  TableSchemaInfo,
} from "./CliTypes";

/**
 * Extended database operations interface
 * Combines connection management with high-level database operations
 */
export interface DatabaseOperations {
  // ==================== Basic Query Operations ====================

  /**
   * Execute a SQL query
   * @param sql SQL query string
   * @param params Query parameters
   * @returns Query result
   */
  query(sql: string, params?: any[]): Promise<any>;

  /**
   * Release connection back to pool (for pooled connections)
   */
  release?(): Promise<void>;

  /**
   * End/close the connection
   */
  end?(): Promise<void>;

  // ==================== User Management Operations ====================

  /**
   * Get list of database users with their privileges
   * @returns Array of user information
   */
  getUsers(): Promise<UserInfo[]>;

  // ==================== Database Management Operations ====================

  /**
   * Get list of databases
   * @returns Array of database information
   */
  getDatabases(): Promise<DatabaseList[]>;

  /**
   * Get database server information
   * @returns Database server information
   */
  getDatabaseInfo(): Promise<DatabaseInfo>;

  // ==================== Table Operations ====================

  /**
   * Get list of tables in a database
   * @param databaseName Name of the database
   * @returns Array of table names
   */
  getTables(databaseName: string): Promise<string[]>;

  /**
   * Get list of tables with detailed information (rows, size, primary key)
   * @param databaseName Name of the database
   * @returns Array of table information with details
   */
  getTablesWithDetails(databaseName: string): Promise<TableInfo[]>;

  /**
   * Get detailed schema information for a table including columns, constraints, and keys
   * @param tableName Name of the table
   * @returns Complete table schema information
   */
  getTableInfo(tableName: string): Promise<TableSchemaInfo>;

  /**
   * Get table metadata (engine, rows, size, etc.)
   * @param tableName Name of the table
   * @returns Table metadata
   */
  getTableMetadata(tableName: string): Promise<TableInfo>;

  // ==================== Index Operations ====================

  /**
   * Get index information for a table or all tables
   * @param tableName Optional table name (if not provided, returns indexes for all tables)
   * @param includeAll If true, include PRIMARY key indexes; if false (default), only secondary indexes
   * @returns Array of index information
   */
  getIndexes(tableName?: string, includeAll?: boolean): Promise<IndexInfo[]>;
}
