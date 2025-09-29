import { ConfigManager } from "../common/config/ConfigManager";
import { MariaDBAdapter } from "./MariaDBAdapter";
import { MySQLAdapter } from "./MySQLAdapter";
import { PostgreSQLAdapter } from "./PostgreSQLAdapter";
import {
  DatabaseConfig,
  DatabaseAdapter,
  DatabaseConnection,
  DatabasePool,
  DatabaseType,
} from "../core/types/DatabaseTypes";
import { DEFAULT_PORTS } from "../common/constants/DatabaseConstants";
import logger from "../common/config/LogConfig";

/**
 * Purpose: Centralized database object creation using Factory pattern
 * - Manages ConfigManager for configuration loading
 * - Maintains adapter registry for different database types
 * - Creates connections and pools via type-specific adapters
 *
 * Responsibilities:
 * - Adapter lifecycle management (MariaDB, MySQL, PostgreSQL)
 * - Configuration resolution (explicit config or config.json)
 * - Connection/pool creation delegation to adapters
 * - Default port resolution
 *
 * Does NOT handle:
 * - Connection lifecycle (connect/disconnect/release)
 * - CLI-specific config conversion
 * - Query execution or transactions
 */
export class DatabaseFactory {
  private configManager: ConfigManager;
  private adapters: Map<DatabaseType, DatabaseAdapter>;

  constructor(configManager?: ConfigManager) {
    this.configManager = configManager || new ConfigManager();
    this.adapters = new Map();
    this.adapters.set(DatabaseType.MARIADB, new MariaDBAdapter());
    this.adapters.set(DatabaseType.MYSQL, new MySQLAdapter());
    this.adapters.set(DatabaseType.POSTGRESQL, new PostgreSQLAdapter());
  }

  /**
   * Create a single database connection
   * @param config - Optional database configuration (uses config.json if not provided)
   * @returns Database connection
   */
  async createConnection(
    config?: DatabaseConfig | null,
  ): Promise<DatabaseConnection> {
    try {
      const dbConfig = this.configManager.getConfig(config);
      const adapter = this.getAdapter(dbConfig.type);

      logger.info(
        `🔗 Creating ${dbConfig.type} connection to ${dbConfig.host}:${dbConfig.port || this.getDefaultPort(dbConfig.type)}`,
      );

      const connection = await adapter.connect(dbConfig);

      logger.info(
        `✅ Successfully connected to ${dbConfig.type} database: ${dbConfig.database}`,
      );

      return connection;
    } catch (error) {
      logger.error(
        "❌ Failed to create database connection:",
        (error as Error).message,
      );
      throw error;
    }
  }

  /**
   * Create a database connection pool
   * @param config - Optional database configuration (uses config.json if not provided)
   * @returns Database connection pool
   */
  createPool(config?: DatabaseConfig | null): DatabasePool {
    try {
      const dbConfig = this.configManager.getConfig(config);
      const adapter = this.getAdapter(dbConfig.type);

      console.log(
        `🏊 Creating ${dbConfig.type} connection pool to ${dbConfig.host}:${dbConfig.port || this.getDefaultPort(dbConfig.type)}`,
      );

      const pool = adapter.createPool(dbConfig);

      console.log(
        `✅ Successfully created ${dbConfig.type} connection pool for database: ${dbConfig.database}`,
      );

      return pool;
    } catch (error) {
      console.error(
        "❌ Failed to create database pool:",
        (error as Error).message,
      );
      throw error;
    }
  }

  /**
   * Get database adapter for specific type
   * @param type - Database type
   * @returns Database adapter
   */
  private getAdapter(type: DatabaseType): DatabaseAdapter {
    const adapter = this.adapters.get(type);

    if (!adapter) {
      throw new Error(
        `Unsupported database type: ${type}. Supported types: ${Array.from(this.adapters.keys()).join(", ")}`,
      );
    }

    return adapter;
  }

  /**
   * Get default port for database type
   * @param type - Database type
   * @returns Default port number
   */
  private getDefaultPort(type: DatabaseType): number {
    return DEFAULT_PORTS[type] || DEFAULT_PORTS[DatabaseType.MYSQL];
  }

  /**
   * Get configuration manager instance
   * @returns Configuration manager
   */
  getConfigManager(): ConfigManager {
    return this.configManager;
  }
}
