import * as mysql from "mysql2/promise";
import {
  DatabaseAdapter,
  DatabaseConnection,
  DatabasePool,
  MySQLConfig,
} from "../core/types/DatabaseTypes";
import { DatabaseOperations } from "../core/types/DatabaseOperations";
import {
  UserInfo,
  DatabaseList,
  IndexInfo,
  DatabaseInfo,
  TableInfo,
  TableSchemaInfo,
  ColumnInfo,
  ForeignKeyInfo,
  UniqueConstraintInfo,
  PrimaryKeyInfo,
} from "../core/types/CliTypes";
import logger from "../common/config/LogConfig";

/**
 * Base class with shared operation logic for MySQL connections
 */
abstract class MySQLConnectionBase
  implements DatabaseConnection, DatabaseOperations
{
  protected abstract executeQuery(sql: string, params?: any[]): Promise<any>;

  async query(sql: string, params?: any[]): Promise<any> {
    return this.executeQuery(sql, params);
  }

  // ==================== User Management Operations ====================

  async getUsers(): Promise<UserInfo[]> {
    const availableColumns = await this.getAvailableUserColumns();
    const columns = ["User as user", "Host as host"];

    if (availableColumns.includes("password_expired"))
      columns.push("password_expired");
    if (availableColumns.includes("account_locked"))
      columns.push("account_locked");

    const usersQuery = `SELECT ${columns.join(", ")} FROM mysql.user ORDER BY User, Host`;
    const users = await this.query(usersQuery);
    const userInfos: UserInfo[] = [];

    for (const user of users) {
      const privilegesQuery = `SHOW GRANTS FOR '${user.user}'@'${user.host}'`;
      try {
        const grants = await this.query(privilegesQuery);
        const privileges = grants
          .map((grant: any) => {
            const grantValue = Object.values(grant)[0] as string;
            return this.parseGrantStatement(grantValue);
          })
          .flat();

        userInfos.push({
          user: user.user,
          host: user.host,
          privileges: Array.from(new Set(privileges)),
          password_expired:
            user.password_expired !== undefined
              ? user.password_expired === "Y"
              : false,
          account_locked:
            user.account_locked !== undefined
              ? user.account_locked === "Y"
              : false,
        });
      } catch (_error) {
        userInfos.push({
          user: user.user,
          host: user.host,
          privileges: ["USAGE"],
          password_expired:
            user.password_expired !== undefined
              ? user.password_expired === "Y"
              : false,
          account_locked:
            user.account_locked !== undefined
              ? user.account_locked === "Y"
              : false,
        });
      }
    }
    return userInfos;
  }

  private async getAvailableUserColumns(): Promise<string[]> {
    try {
      const columnsQuery = `
        SELECT COLUMN_NAME
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = 'mysql' AND TABLE_NAME = 'user'
      `;
      const result = await this.query(columnsQuery);
      return result.map((row: any) => row.COLUMN_NAME);
    } catch (_error) {
      logger.warn("⚠️  Could not detect available columns, using basic set");
      return ["User", "Host"];
    }
  }

  private parseGrantStatement(grantStatement: string): string[] {
    const privileges: string[] = [];
    const match = grantStatement.match(/GRANT\s+(.+?)\s+ON/i);

    if (match) {
      const privPart = match[1];
      if (privPart.toUpperCase().includes("ALL PRIVILEGES")) {
        return ["ALL PRIVILEGES"];
      }
      const privs = privPart.split(",").map((p) => p.trim().toUpperCase());
      privileges.push(...privs);
    }
    return privileges;
  }

  // ==================== Database Management Operations ====================

  async getDatabases(): Promise<DatabaseList[]> {
    const query = `
      SELECT
        SCHEMA_NAME as database_name,
        DEFAULT_CHARACTER_SET_NAME as default_character_set,
        DEFAULT_COLLATION_NAME as default_collation
      FROM information_schema.SCHEMATA
      WHERE SCHEMA_NAME NOT IN ('information_schema', 'performance_schema', 'mysql', 'sys')
      ORDER BY SCHEMA_NAME
    `;
    const result = await this.query(query);
    return result.map((row: any) => ({
      database_name: row.database_name,
      default_character_set: row.default_character_set,
      default_collation: row.default_collation,
    }));
  }

  async getDatabaseInfo(): Promise<DatabaseInfo> {
    const queries = {
      version: "SELECT VERSION() as version",
      serverName: "SELECT @@hostname as server_name",
      charset: "SELECT @@character_set_server as character_set",
      collation: "SELECT @@collation_server as collation",
      timezone: "SELECT @@time_zone as timezone",
      maxConnections: "SELECT @@max_connections as max_connections",
      uptime: "SHOW GLOBAL STATUS LIKE 'Uptime'",
      threads: "SHOW GLOBAL STATUS LIKE 'Threads_connected'",
      defaultEngine: "SELECT @@default_storage_engine as default_engine",
      totalSize: `
        SELECT ROUND(SUM(data_length + index_length) / 1024 / 1024, 2) as total_size_mb
        FROM information_schema.TABLES
      `,
    };

    const [
      version,
      serverName,
      charset,
      collation,
      timezone,
      maxConnections,
      uptime,
      threads,
      defaultEngine,
      totalSize,
    ] = await Promise.all([
      this.query(queries.version),
      this.query(queries.serverName),
      this.query(queries.charset),
      this.query(queries.collation),
      this.query(queries.timezone),
      this.query(queries.maxConnections),
      this.query(queries.uptime),
      this.query(queries.threads),
      this.query(queries.defaultEngine),
      this.query(queries.totalSize),
    ]);

    return {
      version: version[0]?.version || "Unknown",
      server_name: serverName[0]?.server_name || "Unknown",
      character_set: charset[0]?.character_set || "Unknown",
      collation: collation[0]?.collation || "Unknown",
      timezone: timezone[0]?.timezone || "Unknown",
      max_connections: parseInt(maxConnections[0]?.max_connections) || 0,
      uptime_sec: parseInt(uptime[0]?.Value) || 0,
      threads_connected: parseInt(threads[0]?.Value) || 0,
      default_engine: defaultEngine[0]?.default_engine || "Unknown",
      total_db_size_mb: parseFloat(totalSize[0]?.total_size_mb) || 0,
    };
  }

  // ==================== Table Operations ====================

  async getTables(databaseName: string): Promise<string[]> {
    const query = `
      SELECT TABLE_NAME as table_name
      FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = ?
        AND TABLE_TYPE = 'BASE TABLE'
      ORDER BY TABLE_NAME
    `;
    const result = await this.query(query, [databaseName]);
    return result.map((row: any) => row.table_name);
  }

  async getTablesWithDetails(databaseName: string): Promise<TableInfo[]> {
    const query = `
      SELECT
        t.TABLE_NAME as table_name,
        t.TABLE_TYPE as table_type,
        t.ENGINE as engine,
        COALESCE(t.TABLE_ROWS, 0) as \`rows\`,
        COALESCE(t.DATA_LENGTH, 0) as data_length,
        COALESCE(t.INDEX_LENGTH, 0) as index_length,
        t.AUTO_INCREMENT as auto_increment,
        t.CREATE_TIME as create_time,
        t.UPDATE_TIME as update_time,
        t.TABLE_COMMENT as table_comment,
        (
          SELECT GROUP_CONCAT(k.COLUMN_NAME ORDER BY k.ORDINAL_POSITION SEPARATOR ', ')
          FROM information_schema.KEY_COLUMN_USAGE k
          WHERE k.TABLE_SCHEMA = t.TABLE_SCHEMA
            AND k.TABLE_NAME = t.TABLE_NAME
            AND k.CONSTRAINT_NAME = 'PRIMARY'
        ) as primary_keys
      FROM information_schema.TABLES t
      WHERE t.TABLE_SCHEMA = ?
        AND t.TABLE_TYPE = 'BASE TABLE'
      ORDER BY t.TABLE_NAME
    `;

    const result = await this.query(query, [databaseName]);

    return result.map((row: any) => ({
      table_name: row.table_name,
      table_type: row.table_type,
      engine: row.engine || "Unknown",
      rows: parseInt(row.rows) || 0,
      data_length: parseInt(row.data_length) || 0,
      index_length: parseInt(row.index_length) || 0,
      auto_increment: row.auto_increment
        ? parseInt(row.auto_increment)
        : undefined,
      create_time: row.create_time
        ? new Date(row.create_time).toISOString()
        : "",
      update_time: row.update_time
        ? new Date(row.update_time).toISOString()
        : undefined,
      table_comment: row.table_comment || "",
      primary_keys: row.primary_keys || null,
    }));
  }

  async getTableInfo(tableName: string): Promise<TableSchemaInfo> {
    // Get column information
    const columnsQuery = `
      SELECT
        COLUMN_NAME as column_name,
        DATA_TYPE as data_type,
        IS_NULLABLE as is_nullable,
        COLUMN_DEFAULT as column_default,
        COLUMN_KEY as column_key,
        EXTRA as extra,
        COLUMN_COMMENT as column_comment,
        CHARACTER_MAXIMUM_LENGTH as character_maximum_length,
        NUMERIC_PRECISION as numeric_precision,
        NUMERIC_SCALE as numeric_scale
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?
      ORDER BY ORDINAL_POSITION
    `;

    // Get foreign key constraints
    const fkQuery = `
      SELECT
        kcu.CONSTRAINT_NAME as constraint_name,
        kcu.COLUMN_NAME as column_name,
        kcu.REFERENCED_TABLE_NAME as referenced_table_name,
        kcu.REFERENCED_COLUMN_NAME as referenced_column_name,
        rc.UPDATE_RULE as update_rule,
        rc.DELETE_RULE as delete_rule
      FROM information_schema.KEY_COLUMN_USAGE kcu
      INNER JOIN information_schema.REFERENTIAL_CONSTRAINTS rc
        ON kcu.CONSTRAINT_NAME = rc.CONSTRAINT_NAME
        AND kcu.CONSTRAINT_SCHEMA = rc.CONSTRAINT_SCHEMA
      WHERE kcu.TABLE_SCHEMA = DATABASE()
        AND kcu.TABLE_NAME = ?
        AND kcu.REFERENCED_TABLE_NAME IS NOT NULL
      ORDER BY kcu.ORDINAL_POSITION
    `;

    // Get unique constraints (excluding primary key)
    const uniqueQuery = `
      SELECT
        tc.CONSTRAINT_NAME as constraint_name,
        GROUP_CONCAT(kcu.COLUMN_NAME ORDER BY kcu.ORDINAL_POSITION) as column_names
      FROM information_schema.TABLE_CONSTRAINTS tc
      INNER JOIN information_schema.KEY_COLUMN_USAGE kcu
        ON tc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
        AND tc.TABLE_SCHEMA = kcu.TABLE_SCHEMA
        AND tc.TABLE_NAME = kcu.TABLE_NAME
      WHERE tc.TABLE_SCHEMA = DATABASE()
        AND tc.TABLE_NAME = ?
        AND tc.CONSTRAINT_TYPE = 'UNIQUE'
      GROUP BY tc.CONSTRAINT_NAME
    `;

    // Get primary key information with auto_increment value
    const pkQuery = `
      SELECT
        tc.CONSTRAINT_NAME as constraint_name,
        GROUP_CONCAT(kcu.COLUMN_NAME ORDER BY kcu.ORDINAL_POSITION) as column_names,
        t.AUTO_INCREMENT as auto_increment_value
      FROM information_schema.TABLE_CONSTRAINTS tc
      INNER JOIN information_schema.KEY_COLUMN_USAGE kcu
        ON tc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
        AND tc.TABLE_SCHEMA = kcu.TABLE_SCHEMA
        AND tc.TABLE_NAME = kcu.TABLE_NAME
      INNER JOIN information_schema.TABLES t
        ON t.TABLE_SCHEMA = tc.TABLE_SCHEMA
        AND t.TABLE_NAME = tc.TABLE_NAME
      WHERE tc.TABLE_SCHEMA = DATABASE()
        AND tc.TABLE_NAME = ?
        AND tc.CONSTRAINT_TYPE = 'PRIMARY KEY'
      GROUP BY tc.CONSTRAINT_NAME, t.AUTO_INCREMENT
    `;

    // Get all indexes (including PRIMARY)
    const [columnsResult, fkResult, uniqueResult, pkResult, indexesResult] =
      await Promise.all([
        this.query(columnsQuery, [tableName]),
        this.query(fkQuery, [tableName]),
        this.query(uniqueQuery, [tableName]),
        this.query(pkQuery, [tableName]),
        this.getIndexes(tableName, true), // includeAll = true to get all indexes
      ]);

    const columns: ColumnInfo[] = columnsResult.map((row: any) => ({
      column_name: row.column_name,
      data_type: row.data_type,
      is_nullable: row.is_nullable,
      column_default: row.column_default,
      column_key: row.column_key,
      extra: row.extra,
      column_comment: row.column_comment || undefined,
      character_maximum_length: row.character_maximum_length
        ? Number(row.character_maximum_length)
        : null,
      numeric_precision: row.numeric_precision
        ? Number(row.numeric_precision)
        : null,
      numeric_scale: row.numeric_scale ? Number(row.numeric_scale) : null,
    }));

    const foreign_keys: ForeignKeyInfo[] = fkResult.map((row: any) => ({
      constraint_name: row.constraint_name,
      column_name: row.column_name,
      referenced_table_name: row.referenced_table_name,
      referenced_column_name: row.referenced_column_name,
      update_rule: row.update_rule,
      delete_rule: row.delete_rule,
    }));

    const unique_constraints: UniqueConstraintInfo[] = uniqueResult.map(
      (row: any) => ({
        constraint_name: row.constraint_name,
        column_names: row.column_names.split(","),
      }),
    );

    let primary_key: PrimaryKeyInfo | undefined;
    if (pkResult.length > 0) {
      const pkRow = pkResult[0];
      const pkColumns = pkRow.column_names.split(",");
      const hasAutoIncrement = columns.some(
        (col) =>
          pkColumns.includes(col.column_name) &&
          col.extra.toLowerCase().includes("auto_increment"),
      );

      primary_key = {
        constraint_name: pkRow.constraint_name,
        column_names: pkColumns,
        has_auto_increment: hasAutoIncrement,
        auto_increment_value: pkRow.auto_increment_value
          ? Number(pkRow.auto_increment_value)
          : undefined,
      };
    }

    return {
      table_name: tableName,
      columns,
      primary_key,
      foreign_keys,
      unique_constraints,
      indexes: indexesResult,
    };
  }

  async getTableMetadata(tableName: string): Promise<TableInfo> {
    const query = `
      SELECT
        TABLE_NAME as table_name,
        TABLE_TYPE as table_type,
        ENGINE as engine,
        TABLE_ROWS as \`rows\`,
        DATA_LENGTH as data_length,
        INDEX_LENGTH as index_length,
        AUTO_INCREMENT as auto_increment,
        CREATE_TIME as create_time,
        UPDATE_TIME as update_time,
        TABLE_COMMENT as table_comment
      FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?
    `;
    const result = await this.query(query, [tableName]);

    if (!result || result.length === 0) {
      throw new Error(`Table '${tableName}' not found`);
    }

    const row = result[0];
    return {
      table_name: row.table_name,
      table_type: row.table_type,
      engine: row.engine || "Unknown",
      rows: parseInt(row.rows) || 0,
      data_length: parseInt(row.data_length) || 0,
      index_length: parseInt(row.index_length) || 0,
      auto_increment: row.auto_increment
        ? parseInt(row.auto_increment)
        : undefined,
      create_time: row.create_time
        ? new Date(row.create_time).toISOString()
        : "Unknown",
      update_time: row.update_time
        ? new Date(row.update_time).toISOString()
        : undefined,
      table_comment: row.table_comment || "",
    };
  }

  // ==================== Index Operations ====================

  async getIndexes(
    tableName?: string,
    includeAll: boolean = false,
  ): Promise<IndexInfo[]> {
    let query = `
      SELECT
        TABLE_NAME as table_name,
        INDEX_NAME as index_name,
        COLUMN_NAME as column_name,
        NON_UNIQUE as non_unique,
        SEQ_IN_INDEX as seq_in_index,
        INDEX_TYPE as index_type,
        COMMENT as comment
      FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE()
    `;

    const params: any[] = [];
    if (tableName) {
      query += " AND TABLE_NAME = ?";
      params.push(tableName);
    }

    // Exclude PRIMARY key index by default
    if (!includeAll) {
      query += " AND INDEX_NAME != 'PRIMARY'";
    }

    query += " ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX";
    const result = await this.query(query, params);

    return result.map((row: any) => ({
      table_name: row.table_name,
      index_name: row.index_name,
      column_name: row.column_name,
      index_type: row.index_type,
      unique: row.non_unique !== 1,
      nullable: false,
      cardinality: 0,
      sequence_in_index: row.seq_in_index,
    }));
  }
}

export class MySQLConnection extends MySQLConnectionBase {
  constructor(private connection: mysql.Connection) {
    super();
  }

  protected async executeQuery(sql: string, params?: any[]): Promise<any> {
    try {
      const [rows] = await this.connection.execute(sql, params);
      return rows;
    } catch (error) {
      logger.error("❌ MySQL query failed:", (error as Error).message);
      throw error;
    }
  }

  async end(): Promise<void> {
    try {
      await this.connection.end();
    } catch (error) {
      logger.error(
        "❌ Failed to end MySQL connection:",
        (error as Error).message,
      );
      throw error;
    }
  }
}

export class MySQLPoolConnection extends MySQLConnectionBase {
  constructor(private connection: mysql.PoolConnection) {
    super();
  }

  protected async executeQuery(sql: string, params?: any[]): Promise<any> {
    try {
      const [rows] = await this.connection.execute(sql, params);
      return rows;
    } catch (error) {
      logger.error("❌ MySQL query failed:", (error as Error).message);
      throw error;
    }
  }

  async release(): Promise<void> {
    try {
      this.connection.release();
    } catch (error) {
      logger.error(
        "❌ Failed to release MySQL connection:",
        (error as Error).message,
      );
      throw error;
    }
  }
}

export class MySQLPool implements DatabasePool {
  constructor(private pool: mysql.Pool) {}

  async getConnection(): Promise<DatabaseConnection> {
    try {
      const connection = await this.pool.getConnection();
      return new MySQLPoolConnection(connection);
    } catch (error) {
      logger.error(
        "❌ Failed to get MySQL connection from pool:",
        (error as Error).message,
      );
      throw error;
    }
  }

  async end(): Promise<void> {
    try {
      await this.pool.end();
    } catch (error) {
      logger.error("❌ Failed to end MySQL pool:", (error as Error).message);
      throw error;
    }
  }
}

export class MySQLAdapter implements DatabaseAdapter<MySQLConfig> {
  async connect(config: MySQLConfig): Promise<DatabaseConnection> {
    logger.info("🚀 Connecting to MySQL...");

    try {
      const connectionConfig = this.buildConnectionConfig(config);
      const connection = await mysql.createConnection(connectionConfig);

      // Test connection
      await connection.execute("SELECT 1 as test");
      logger.info("✅ MySQL connection successful!");

      return new MySQLConnection(connection);
    } catch (error) {
      logger.error("❌ MySQL connection failed:", (error as Error).message);
      throw error;
    }
  }

  createPool(config: MySQLConfig): DatabasePool {
    logger.info("🚀 Creating MySQL connection pool...");

    try {
      const poolConfig = this.buildConnectionConfig(config);
      const pool = mysql.createPool(poolConfig);

      logger.info("✅ MySQL pool created successfully!");
      return new MySQLPool(pool);
    } catch (error) {
      logger.error("❌ MySQL pool creation failed:", (error as Error).message);
      throw error;
    }
  }

  private buildConnectionConfig(config: MySQLConfig): mysql.PoolOptions {
    return {
      host: config.host,
      port: config.port || 3306,
      user: config.user,
      password: config.password,
      database: config.database,
      connectionLimit: config.connectionLimit || 10,
    };
  }
}
