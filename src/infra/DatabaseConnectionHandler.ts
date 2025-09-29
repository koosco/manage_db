import { DatabaseFactory } from "./DatabaseFactory";
import {
  DatabaseConfig,
  DatabaseConnection,
  DatabaseType,
} from "../core/types/DatabaseTypes";
import { CliConfig } from "../core/types/CliTypes";
import {
  DEFAULT_PORTS,
  DEFAULT_TIMEOUTS,
  DEFAULT_POOL_SETTINGS,
} from "../common/constants/DatabaseConstants";
import { SSHTunnel, TunnelResult } from "../common/ssh/SSHTunnel";
import logger from "../common/config/LogConfig";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";

/**
 * Purpose: Adapter between CLI layer and database layer
 * - Converts CLI config format to internal DatabaseConfig format
 * - Manages connection state for CLI commands
 * - Handles connection lifecycle (connect/disconnect)
 * - Resolves config from URL or config.json
 *
 * Responsibilities:
 * - CLI config → DatabaseConfig conversion
 * - Connection state management
 * - Config source resolution (URL vs config.json)
 * - Connection cleanup
 *
 * Does NOT handle:
 * - Database adapter creation (delegated to DatabaseFactory)
 * - Config file loading (delegated to ConfigManager)
 * - Query execution (handled by commands)
 */
export class DatabaseConnectionHandler {
  private factory: DatabaseFactory;
  private connection: DatabaseConnection | null = null;
  private actualConfig: CliConfig | null = null;
  private sshTunnel: SSHTunnel | null = null;
  private tunnelResult: TunnelResult | null = null;

  constructor(factory?: DatabaseFactory) {
    this.factory = factory || new DatabaseFactory();
  }

  /**
   * Extract database configuration from CliConfig
   * @param cliConfig CLI configuration
   * @returns Extracted database configuration values
   */
  private extractDatabaseConfig(cliConfig: CliConfig): {
    type: DatabaseType;
    host: string;
    port: number;
    user: string;
    password: string;
    database: string;
  } {
    if (!cliConfig.database) {
      throw new Error("Invalid configuration: missing database section");
    }

    return {
      type: cliConfig.database.type,
      host: cliConfig.database.host,
      port: cliConfig.database.port || 3306,
      user: cliConfig.database.user,
      password: cliConfig.database.password,
      database: cliConfig.database.name,
    };
  }

  /**
   * Convert CLI config to internal DatabaseConfig format
   * @param cliConfig CLI configuration
   * @returns DatabaseConfig for internal use
   */
  private convertToInternalConfig(cliConfig: CliConfig): DatabaseConfig {
    const extracted = this.extractDatabaseConfig(cliConfig);
    const baseConfig = {
      type: extracted.type,
      host: extracted.host,
      port: extracted.port,
      user: extracted.user,
      password: extracted.password,
      database: extracted.database,
    };

    // Add type-specific configurations
    switch (extracted.type) {
      case DatabaseType.MARIADB:
        return {
          ...baseConfig,
          type: DatabaseType.MARIADB,
          acquireTimeout:
            cliConfig.database?.acquireTimeout ?? DEFAULT_TIMEOUTS.ACQUIRE,
          timeout: cliConfig.database?.timeout ?? DEFAULT_TIMEOUTS.QUERY,
          reconnect: cliConfig.database?.reconnect ?? true,
        };
      case DatabaseType.MYSQL:
        return {
          ...baseConfig,
          type: DatabaseType.MYSQL,
          connectionLimit: DEFAULT_POOL_SETTINGS.CONNECTION_LIMIT,
          acquireTimeout:
            cliConfig.database?.acquireTimeout ?? DEFAULT_TIMEOUTS.ACQUIRE,
          timeout: cliConfig.database?.timeout ?? DEFAULT_TIMEOUTS.QUERY,
          reconnect: cliConfig.database?.reconnect ?? true,
        };
      case DatabaseType.POSTGRESQL:
        return {
          ...baseConfig,
          type: DatabaseType.POSTGRESQL,
          max: DEFAULT_POOL_SETTINGS.MAX_CONNECTIONS,
          connectionTimeoutMillis:
            cliConfig.database?.acquireTimeout ?? DEFAULT_TIMEOUTS.ACQUIRE,
        };
      default:
        throw new Error(`Unsupported database type: ${extracted.type}`);
    }
  }

  /**
   * Connect to database using CLI configuration or config.json
   * @param cliConfig CLI configuration (can be empty to use config.json)
   * @returns Promise that resolves when connected
   */
  async connect(cliConfig: CliConfig): Promise<void> {
    try {
      let configToUse: CliConfig;
      let internalConfig: DatabaseConfig;

      // If config is empty (no URL provided), use config.json
      if (this.isEmptyConfig(cliConfig)) {
        configToUse = await this.loadConfigFromFile();
        this.actualConfig = configToUse;
      } else {
        configToUse = cliConfig;
        this.actualConfig = cliConfig;
      }

      // Check if SSH tunnel is needed
      if (configToUse.ssh?.enable) {
        logger.info("SSH tunnel enabled, creating tunnel connection");
        internalConfig = await this.connectWithSSHTunnel(configToUse);
      } else {
        internalConfig = this.convertToInternalConfig(configToUse);
      }

      // Create database connection (possibly through SSH tunnel)
      this.connection = await this.factory.createConnection(internalConfig);
    } catch (error) {
      // Clean up SSH tunnel if connection failed
      if (this.tunnelResult) {
        await this.tunnelResult.close();
        this.tunnelResult = null;
        this.sshTunnel = null;
      }
      throw new Error(
        `Failed to connect to database: ${error instanceof Error ? error.message : "Unknown error"}`,
      );
    }
  }

  /**
   * Connect to database through SSH tunnel
   * @param cliConfig CLI configuration with SSH settings
   * @returns Database configuration with tunnel endpoints
   */
  private async connectWithSSHTunnel(
    cliConfig: CliConfig,
  ): Promise<DatabaseConfig> {
    if (!cliConfig.ssh || !cliConfig.database) {
      throw new Error("SSH and database configuration required for tunneling");
    }

    // Create SSH tunnel
    this.sshTunnel = new SSHTunnel();
    this.tunnelResult = await this.sshTunnel.createTunnel({
      sshConfig: cliConfig.ssh,
      databaseHost: cliConfig.database.host,
      databasePort:
        cliConfig.database.port || DEFAULT_PORTS[cliConfig.database.type],
    });

    logger.info(
      `SSH tunnel established: localhost:${this.tunnelResult.localPort} -> ${cliConfig.database.host}:${cliConfig.database.port || DEFAULT_PORTS[cliConfig.database.type]}`,
    );

    // Create modified config pointing to tunnel
    const modifiedCliConfig: CliConfig = {
      ...cliConfig,
      database: {
        ...cliConfig.database,
        host: this.tunnelResult.localHost,
        port: this.tunnelResult.localPort,
      },
    };

    return this.convertToInternalConfig(modifiedCliConfig);
  }

  /**
   * Load configuration from config.json file
   * @returns CLI configuration from config.json
   */
  private async loadConfigFromFile(): Promise<CliConfig> {
    try {
      // Read config.json directly to get all sections (log, ssh, database)
      const homeDir = os.homedir();
      const mdbConfigPath = path.join(homeDir, ".mdb", "config.json");
      const cwdConfigPath = path.join(process.cwd(), "config.json");

      let configPath: string;
      if (fs.existsSync(mdbConfigPath)) {
        configPath = mdbConfigPath;
      } else if (fs.existsSync(cwdConfigPath)) {
        configPath = cwdConfigPath;
      } else {
        throw new Error(
          "config.json not found in ~/.mdb/ or current directory",
        );
      }

      const configData = fs.readFileSync(configPath, "utf8");
      const fullConfig = JSON.parse(configData);

      // Validate that we have the database section
      if (!fullConfig.database || typeof fullConfig.database !== "object") {
        throw new Error(
          'Invalid config.json: missing "database" section. Expected nested format.',
        );
      }

      // Use ConfigManager only for database config validation
      const configManager = this.factory.getConfigManager();
      const dbConfig = configManager.getConfig();

      // Build CliConfig with all sections from file
      const cliConfig: CliConfig = {
        database: {
          type: dbConfig.type,
          host: dbConfig.host,
          port: dbConfig.port || DEFAULT_PORTS[dbConfig.type],
          user: dbConfig.user,
          password: dbConfig.password,
          name: dbConfig.database,
        },
      };

      // Add database-specific optional fields
      if ("acquireTimeout" in dbConfig)
        cliConfig.database!.acquireTimeout = dbConfig.acquireTimeout;
      if ("timeout" in dbConfig)
        cliConfig.database!.timeout = dbConfig.timeout;
      if ("reconnect" in dbConfig)
        cliConfig.database!.reconnect = dbConfig.reconnect;
      if ("connectionLimit" in dbConfig)
        cliConfig.database!.connectionLimit = dbConfig.connectionLimit;
      if ("max" in dbConfig) cliConfig.database!.max = dbConfig.max;

      // Add log config from full config file
      if (fullConfig.log && typeof fullConfig.log === "object") {
        cliConfig.log = fullConfig.log;
        logger.debug("Log configuration loaded from config.json");
      }

      // Add SSH config from full config file
      if (fullConfig.ssh && typeof fullConfig.ssh === "object") {
        cliConfig.ssh = fullConfig.ssh;
        logger.info(
          `SSH configuration loaded: ${fullConfig.ssh.enable ? "enabled" : "disabled"}`,
        );
      }

      return cliConfig;
    } catch (error) {
      throw new Error(
        `Failed to load config.json: ${error instanceof Error ? error.message : "Unknown error"}`,
      );
    }
  }

  /**
   * Get the actual configuration being used (from URL or config.json)
   * @returns Current configuration
   */
  getActualConfig(): CliConfig | null {
    return this.actualConfig;
  }

  /**
   * Check if CLI config is empty (indicates to use config.json)
   * @param cliConfig CLI configuration
   * @returns true if config is empty
   */
  private isEmptyConfig(cliConfig: CliConfig): boolean {
    if (!cliConfig.database) {
      return true;
    }

    return (
      !cliConfig.database.type ||
      !cliConfig.database.host ||
      !cliConfig.database.user
    );
  }

  /**
   * Close the database connection and SSH tunnel
   * @returns Promise that resolves when connection is closed
   */
  async disconnect(): Promise<void> {
    // Close database connection first
    if (this.connection) {
      try {
        if (this.connection.end) {
          await this.connection.end();
        } else if (this.connection.release) {
          await this.connection.release();
        }
      } catch (error) {
        logger.error(
          `Error closing database connection: ${error instanceof Error ? error.message : "Unknown error"}`,
        );
      } finally {
        this.connection = null;
      }
    }

    // Then close SSH tunnel if it exists
    if (this.tunnelResult) {
      try {
        await this.tunnelResult.close();
      } catch (error) {
        logger.error(
          `Error closing SSH tunnel: ${error instanceof Error ? error.message : "Unknown error"}`,
        );
      } finally {
        this.tunnelResult = null;
        this.sshTunnel = null;
      }
    }
  }

  /**
   * Get the current database connection
   * @returns DatabaseConnection instance or null if not connected
   */
  getConnection(): DatabaseConnection | null {
    return this.connection;
  }
}
