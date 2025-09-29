import { Pool, Client, PoolClient } from "pg";
import {
  DatabaseAdapter,
  DatabaseConnection,
  DatabasePool,
  PostgreSQLConfig,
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

/**
 * PostgreSQL connection base class with DatabaseOperations implementation
 */
abstract class PostgreSQLConnectionBase
  implements DatabaseConnection, DatabaseOperations
{
  protected abstract executeQuery(sql: string, params?: any[]): Promise<any>;

  async query(sql: string, params?: any[]): Promise<any> {
    return this.executeQuery(sql, params);
  }

  /**
   * Get all database users with their privileges
   */
  async getUsers(): Promise<UserInfo[]> {
    const usersQuery = `
      SELECT
        rolname as user,
        rolsuper,
        rolcreaterole,
        rolcreatedb,
        rolcanlogin,
        rolreplication,
        rolbypassrls,
        rolconnlimit,
        CASE WHEN rolvaliduntil IS NULL THEN false ELSE rolvaliduntil < NOW() END as password_expired
      FROM pg_roles
      WHERE rolname NOT LIKE 'pg_%'
      ORDER BY rolname
    `;

    const users = await this.executeQuery(usersQuery);
    const userInfos: UserInfo[] = [];

    for (const user of users) {
      const privileges: string[] = [];

      if (user.rolsuper) privileges.push("SUPERUSER");
      if (user.rolcreaterole) privileges.push("CREATEROLE");
      if (user.rolcreatedb) privileges.push("CREATEDB");
      if (user.rolcanlogin) privileges.push("LOGIN");
      if (user.rolreplication) privileges.push("REPLICATION");
      if (user.rolbypassrls) privileges.push("BYPASSRLS");

      // Get database-specific privileges
      const dbPrivilegesQuery = `
        SELECT
          datname,
          array_agg(privilege_type) as privileges
        FROM information_schema.role_table_grants rtg
        JOIN pg_database db ON db.datname = rtg.table_catalog
        WHERE grantee = $1
        GROUP BY datname
      `;

      try {
        const dbPrivileges = await this.executeQuery(dbPrivilegesQuery, [
          user.user,
        ]);
        dbPrivileges.forEach((dbPriv: any) => {
          if (dbPriv.privileges) {
            privileges.push(...dbPriv.privileges);
          }
        });
      } catch {
        // Ignore errors getting database privileges
      }

      userInfos.push({
        user: user.user,
        host: "localhost", // PostgreSQL doesn't have MySQL-style host restrictions
        privileges:
          privileges.length > 0 ? Array.from(new Set(privileges)) : ["USAGE"],
        password_expired: user.password_expired || false,
        account_locked: !user.rolcanlogin,
      });
    }

    return userInfos;
  }

  /**
   * Get list of all databases
   */
  async getDatabases(): Promise<DatabaseList[]> {
    const query = `
      SELECT
        datname as database_name,
        pg_encoding_to_char(encoding) as default_character_set,
        datcollate as default_collation
      FROM pg_database
      WHERE datname NOT IN ('template0', 'template1', 'postgres')
        AND datistemplate = false
      ORDER BY datname
    `;

    const result = await this.executeQuery(query);

    return result.map((row: any) => ({
      database_name: row.database_name,
      default_character_set: row.default_character_set,
      default_collation: row.default_collation,
    }));
  }

  /**
   * Get database server information
   */
  async getDatabaseInfo(): Promise<DatabaseInfo> {
    const queries = {
      version: "SELECT version() as version",
      serverName: "SELECT inet_server_addr() as server_name",
      charset:
        "SELECT pg_encoding_to_char(encoding) as character_set FROM pg_database WHERE datname = current_database()",
      collation:
        "SELECT datcollate as collation FROM pg_database WHERE datname = current_database()",
      timezone: "SELECT current_setting('timezone') as timezone",
      maxConnections:
        "SELECT setting as max_connections FROM pg_settings WHERE name = 'max_connections'",
      uptime: `
        SELECT EXTRACT(EPOCH FROM (NOW() - pg_postmaster_start_time()))::INTEGER as uptime_sec
      `,
      threads: `
        SELECT COUNT(*) as threads_connected
        FROM pg_stat_activity
        WHERE state IS NOT NULL
      `,
      totalSize: `
        SELECT ROUND(SUM(pg_database_size(datname)) / 1024.0 / 1024.0, 2) as total_size_mb
        FROM pg_database
        WHERE datistemplate = false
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
      totalSize,
    ] = await Promise.all([
      this.executeQuery(queries.version),
      this.executeQuery(queries.serverName),
      this.executeQuery(queries.charset),
      this.executeQuery(queries.collation),
      this.executeQuery(queries.timezone),
      this.executeQuery(queries.maxConnections),
      this.executeQuery(queries.uptime),
      this.executeQuery(queries.threads),
      this.executeQuery(queries.totalSize),
    ]);

    return {
      version: version[0]?.version || "Unknown",
      server_name: serverName[0]?.server_name || "localhost",
      character_set: charset[0]?.character_set || "Unknown",
      collation: collation[0]?.collation || "Unknown",
      timezone: timezone[0]?.timezone || "Unknown",
      max_connections: parseInt(maxConnections[0]?.max_connections) || 0,
      uptime_sec: parseInt(uptime[0]?.uptime_sec) || 0,
      threads_connected: parseInt(threads[0]?.threads_connected) || 0,
      default_engine: "PostgreSQL",
      total_db_size_mb: parseFloat(totalSize[0]?.total_size_mb) || 0,
    };
  }

  /**
   * Get list of tables in a database
   */
  async getTables(databaseName: string): Promise<string[]> {
    const query = `
      SELECT table_name
      FROM information_schema.tables
      WHERE table_catalog = $1
        AND table_schema = 'public'
        AND table_type = 'BASE TABLE'
      ORDER BY table_name
    `;

    const result = await this.executeQuery(query, [databaseName]);

    return result.map((row: any) => row.table_name);
  }

  /**
   * Get list of tables with detailed information including rows, size, and primary key
   */
  async getTablesWithDetails(databaseName: string): Promise<TableInfo[]> {
    const query = `
      SELECT
        t.table_name,
        'BASE TABLE' as table_type,
        '' as engine,
        COALESCE(s.n_live_tup, 0) as rows,
        COALESCE(pg_total_relation_size(quote_ident(t.table_schema) || '.' || quote_ident(t.table_name)), 0) as data_length,
        COALESCE(pg_indexes_size(quote_ident(t.table_schema) || '.' || quote_ident(t.table_name)), 0) as index_length,
        NULL as auto_increment,
        obj_description((quote_ident(t.table_schema) || '.' || quote_ident(t.table_name))::regclass, 'pg_class') as table_comment,
        (
          SELECT string_agg(kcu.column_name, ', ' ORDER BY kcu.ordinal_position)
          FROM information_schema.key_column_usage kcu
          JOIN information_schema.table_constraints tc
            ON tc.constraint_name = kcu.constraint_name
            AND tc.table_schema = kcu.table_schema
          WHERE tc.constraint_type = 'PRIMARY KEY'
            AND kcu.table_name = t.table_name
            AND kcu.table_schema = t.table_schema
        ) as primary_keys,
        NULL as create_time,
        NULL as update_time
      FROM information_schema.tables t
      LEFT JOIN pg_stat_user_tables s
        ON s.schemaname = t.table_schema
        AND s.relname = t.table_name
      WHERE t.table_catalog = $1
        AND t.table_schema = 'public'
        AND t.table_type = 'BASE TABLE'
      ORDER BY t.table_name
    `;

    const result = await this.executeQuery(query, [databaseName]);

    return result.map((row: any) => ({
      table_name: row.table_name,
      table_type: row.table_type,
      engine: row.engine || "",
      rows: parseInt(row.rows) || 0,
      data_length: parseInt(row.data_length) || 0,
      index_length: parseInt(row.index_length) || 0,
      auto_increment: row.auto_increment,
      create_time: row.create_time || "",
      update_time: row.update_time,
      table_comment: row.table_comment || "",
      primary_keys: row.primary_keys || null,
    }));
  }

  /**
   * Get detailed schema information for a table including columns, constraints, and keys
   */
  async getTableInfo(tableName: string): Promise<TableSchemaInfo> {
    // Get column information
    const columnsQuery = `
      SELECT
        column_name,
        data_type,
        is_nullable,
        column_default,
        CASE
          WHEN column_name IN (
            SELECT column_name
            FROM information_schema.key_column_usage kcu
            JOIN information_schema.table_constraints tc
              ON tc.constraint_name = kcu.constraint_name
              AND tc.table_schema = kcu.table_schema
            WHERE tc.constraint_type = 'PRIMARY KEY'
              AND kcu.table_name = $1
              AND kcu.table_schema = 'public'
          ) THEN 'PRI'
          WHEN column_name IN (
            SELECT column_name
            FROM information_schema.key_column_usage kcu
            JOIN information_schema.table_constraints tc
              ON tc.constraint_name = kcu.constraint_name
              AND tc.table_schema = kcu.table_schema
            WHERE tc.constraint_type = 'UNIQUE'
              AND kcu.table_name = $1
              AND kcu.table_schema = 'public'
          ) THEN 'UNI'
          ELSE ''
        END as column_key,
        CASE
          WHEN column_default LIKE 'nextval%' THEN 'auto_increment'
          ELSE ''
        END as extra,
        '' as column_comment,
        character_maximum_length,
        numeric_precision,
        numeric_scale
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = $1
      ORDER BY ordinal_position
    `;

    // Get foreign key constraints
    const fkQuery = `
      SELECT
        tc.constraint_name,
        kcu.column_name,
        ccu.table_name AS referenced_table_name,
        ccu.column_name AS referenced_column_name,
        rc.update_rule,
        rc.delete_rule
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name
        AND tc.table_schema = kcu.table_schema
      JOIN information_schema.constraint_column_usage ccu
        ON ccu.constraint_name = tc.constraint_name
        AND ccu.table_schema = tc.table_schema
      JOIN information_schema.referential_constraints rc
        ON rc.constraint_name = tc.constraint_name
        AND rc.constraint_schema = tc.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY'
        AND tc.table_name = $1
        AND tc.table_schema = 'public'
      ORDER BY kcu.ordinal_position
    `;

    // Get unique constraints (excluding primary key)
    const uniqueQuery = `
      SELECT
        tc.constraint_name,
        array_agg(kcu.column_name ORDER BY kcu.ordinal_position) as column_names
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name
        AND tc.table_schema = kcu.table_schema
      WHERE tc.constraint_type = 'UNIQUE'
        AND tc.table_name = $1
        AND tc.table_schema = 'public'
      GROUP BY tc.constraint_name
    `;

    // Get primary key information with sequence details
    const pkQuery = `
      SELECT
        tc.constraint_name,
        array_agg(kcu.column_name ORDER BY kcu.ordinal_position) as column_names,
        pg_get_serial_sequence($1, kcu.column_name) as sequence_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name
        AND tc.table_schema = kcu.table_schema
      WHERE tc.constraint_type = 'PRIMARY KEY'
        AND tc.table_name = $1
        AND tc.table_schema = 'public'
      GROUP BY tc.constraint_name, kcu.column_name
    `;

    // Get all indexes (including PRIMARY)
    const [columnsResult, fkResult, uniqueResult, pkResult, indexesResult] =
      await Promise.all([
        this.executeQuery(columnsQuery, [tableName]),
        this.executeQuery(fkQuery, [tableName]),
        this.executeQuery(uniqueQuery, [tableName]),
        this.executeQuery(pkQuery, [tableName]),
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
        column_names: row.column_names,
      }),
    );

    let primary_key: PrimaryKeyInfo | undefined;
    if (pkResult.length > 0) {
      const pkRow = pkResult[0];
      const hasAutoIncrement = columns.some(
        (col) =>
          pkRow.column_names.includes(col.column_name) &&
          col.extra.toLowerCase().includes("auto_increment"),
      );

      primary_key = {
        constraint_name: pkRow.constraint_name,
        column_names: pkRow.column_names,
        has_auto_increment: hasAutoIncrement,
        sequence_name: pkRow.sequence_name || undefined,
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

  /**
   * Get table metadata (size, row count, etc.)
   */
  async getTableMetadata(tableName: string): Promise<TableInfo> {
    // Get basic table information
    const tableQuery = `
      SELECT
        table_name,
        table_type
      FROM information_schema.tables
      WHERE table_name = $1 AND table_schema = 'public'
    `;

    const tableResult = await this.executeQuery(tableQuery, [tableName]);

    if (!tableResult || tableResult.length === 0) {
      throw new Error(`Table '${tableName}' not found`);
    }

    // Get table size information
    const sizeQuery = `
      SELECT
        pg_total_relation_size($1) as total_size,
        pg_relation_size($1) as data_size,
        pg_total_relation_size($1) - pg_relation_size($1) as index_size
    `;

    // Get row count estimate
    const rowCountQuery = `
      SELECT reltuples::bigint as estimated_rows
      FROM pg_class
      WHERE relname = $1
    `;

    const [sizeResult, rowCountResult] = await Promise.all([
      this.executeQuery(sizeQuery, [tableName]),
      this.executeQuery(rowCountQuery, [tableName]),
    ]);

    return {
      table_name: tableResult[0].table_name,
      table_type: tableResult[0].table_type,
      engine: "PostgreSQL",
      rows: parseInt(rowCountResult[0]?.estimated_rows) || 0,
      data_length: parseInt(sizeResult[0]?.data_size) || 0,
      index_length: parseInt(sizeResult[0]?.index_size) || 0,
      auto_increment: undefined,
      create_time: "Unknown",
      update_time: undefined,
      table_comment: "",
    };
  }

  /**
   * Get index information for a table
   */
  async getIndexes(
    tableName?: string,
    includeAll: boolean = false,
  ): Promise<IndexInfo[]> {
    let query = `
      SELECT
        schemaname || '.' || tablename as table_name,
        indexname as index_name,
        indexdef as index_definition,
        CASE
          WHEN indexdef ILIKE '%UNIQUE%' THEN false
          ELSE true
        END as non_unique,
        1 as seq_in_index,
        'BTREE' as index_type,
        '' as comment
      FROM pg_indexes
      WHERE schemaname = 'public'
    `;

    const params: any[] = [];
    if (tableName) {
      query += " AND tablename = $1";
      params.push(tableName);
    }

    // Exclude PRIMARY key indexes by default
    // PostgreSQL primary key indexes typically end with '_pkey'
    if (!includeAll) {
      query += ` AND indexname NOT LIKE '%_pkey'`;
    }

    query += " ORDER BY tablename, indexname";

    const result = await this.executeQuery(query, params);

    // Parse column names from index definition for PostgreSQL
    return result.map((row: any) => {
      // Extract column name from index definition
      const columnMatch = row.index_definition.match(/\(([^)]+)\)/);
      const columnName = columnMatch
        ? columnMatch[1].split(",")[0].trim()
        : "unknown";

      return {
        table_name: row.table_name.replace("public.", ""),
        index_name: row.index_name,
        column_name: columnName,
        index_type: row.index_type,
        unique: !row.non_unique,
        nullable: false, // Default value for PostgreSQL
        cardinality: 0, // PostgreSQL doesn't provide this easily
        sequence_in_index: row.seq_in_index,
      };
    });
  }
}

/**
 * PostgreSQL single connection implementation
 */
export class PostgreSQLConnection extends PostgreSQLConnectionBase {
  constructor(private client: Client) {
    super();
  }

  protected async executeQuery(sql: string, params?: any[]): Promise<any> {
    try {
      const result = await this.client.query(sql, params);
      return result.rows;
    } catch (error) {
      console.error("❌ PostgreSQL query failed:", (error as Error).message);
      throw error;
    }
  }

  async end(): Promise<void> {
    try {
      await this.client.end();
    } catch (error) {
      console.error(
        "❌ Failed to end PostgreSQL connection:",
        (error as Error).message,
      );
      throw error;
    }
  }
}

/**
 * PostgreSQL pool connection implementation
 */
export class PostgreSQLPoolConnection extends PostgreSQLConnectionBase {
  constructor(private client: PoolClient) {
    super();
  }

  protected async executeQuery(sql: string, params?: any[]): Promise<any> {
    try {
      const result = await this.client.query(sql, params);
      return result.rows;
    } catch (error) {
      console.error("❌ PostgreSQL query failed:", (error as Error).message);
      throw error;
    }
  }

  async release(): Promise<void> {
    try {
      this.client.release();
    } catch (error) {
      console.error(
        "❌ Failed to release PostgreSQL connection:",
        (error as Error).message,
      );
      throw error;
    }
  }
}

/**
 * PostgreSQL connection pool implementation
 */
export class PostgreSQLPool implements DatabasePool {
  constructor(private pool: Pool) {}

  async getConnection(): Promise<DatabaseConnection> {
    try {
      const client = await this.pool.connect();
      return new PostgreSQLPoolConnection(client);
    } catch (error) {
      console.error(
        "❌ Failed to get PostgreSQL connection from pool:",
        (error as Error).message,
      );
      throw error;
    }
  }

  async end(): Promise<void> {
    try {
      await this.pool.end();
    } catch (error) {
      console.error(
        "❌ Failed to end PostgreSQL pool:",
        (error as Error).message,
      );
      throw error;
    }
  }
}

/**
 * PostgreSQL database adapter
 */
export class PostgreSQLAdapter implements DatabaseAdapter<PostgreSQLConfig> {
  async connect(config: PostgreSQLConfig): Promise<DatabaseConnection> {
    console.log("🚀 Connecting to PostgreSQL...");

    try {
      const connectionConfig = this.buildConnectionConfig(config);
      const client = new Client(connectionConfig);

      await client.connect();

      // Test connection
      await client.query("SELECT 1 as test");
      console.log("✅ PostgreSQL connection successful!");

      return new PostgreSQLConnection(client);
    } catch (error) {
      console.error(
        "❌ PostgreSQL connection failed:",
        (error as Error).message,
      );
      throw error;
    }
  }

  createPool(config: PostgreSQLConfig): DatabasePool {
    console.log("🚀 Creating PostgreSQL connection pool...");

    try {
      const poolConfig = this.buildConnectionConfig(config);
      const pool = new Pool(poolConfig);

      console.log("✅ PostgreSQL pool created successfully!");
      return new PostgreSQLPool(pool);
    } catch (error) {
      console.error(
        "❌ PostgreSQL pool creation failed:",
        (error as Error).message,
      );
      throw error;
    }
  }

  private buildConnectionConfig(config: PostgreSQLConfig): any {
    const connectionConfig: any = {
      host: config.host,
      port: config.port || 5432,
      user: config.user,
      password: config.password,
      database: config.database,
      max: config.max || 10,
      idleTimeoutMillis: config.idleTimeoutMillis || 30000,
      connectionTimeoutMillis: config.connectionTimeoutMillis || 2000,
    };

    // Add SSL configuration if provided
    if (config.ssl !== undefined) {
      connectionConfig.ssl = config.ssl;
    }

    // Add statement timeout if provided
    if (config.statement_timeout) {
      connectionConfig.statement_timeout = config.statement_timeout;
    }

    // Add query timeout if provided
    if (config.query_timeout) {
      connectionConfig.query_timeout = config.query_timeout;
    }

    return connectionConfig;
  }
}
