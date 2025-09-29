import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { DatabaseConfig, DatabaseType } from "../../core/types/DatabaseTypes";
import {
  PORT_CONSTRAINTS,
  CONFIG_FILES,
  SUPPORTED_DATABASE_TYPES,
} from "../constants/DatabaseConstants";
import logger from "./LogConfig";
import {
  DatabaseConfigValidator,
  MariaDBConfigValidator,
  MySQLConfigValidator,
  PostgreSQLValidator,
} from "./DatabaseConfigValidator";
import { DatabaseConfigMapper } from "./DatabaseConfigMapper";
import { ApplicationConfig } from "../types/ConfigTypes";

export class ConfigManager {
  private defaultConfigPath: string;
  private supportedTypes: DatabaseType[] = SUPPORTED_DATABASE_TYPES;

  private validators: DatabaseConfigValidator<DatabaseConfig>[];
  private readonly databaseConfigManager: DatabaseConfigMapper =
    new DatabaseConfigMapper();

  constructor() {
    // Use ~/.mdb/config.json as the primary config location
    const homeDir = os.homedir();
    const mdbConfigPath = path.join(homeDir, ".mdb", CONFIG_FILES.DEFAULT_NAME);

    // Fallback to current working directory for backward compatibility
    const cwd = process.cwd();
    const cwdConfigPath = path.join(cwd, CONFIG_FILES.DEFAULT_NAME);

    // Fallback to package directory for library usage
    const packageConfigPath = path.join(
      __dirname,
      "..",
      "..",
      CONFIG_FILES.DEFAULT_NAME,
    );

    this.validators = [
      new MariaDBConfigValidator(),
      new MySQLConfigValidator(),
      new PostgreSQLValidator(),
    ];

    // Priority: ~/.mdb/config.json > ./config.json > package/config.json
    if (fs.existsSync(mdbConfigPath)) {
      this.defaultConfigPath = mdbConfigPath;
    } else if (fs.existsSync(cwdConfigPath)) {
      this.defaultConfigPath = cwdConfigPath;
    } else {
      this.defaultConfigPath = packageConfigPath;
    }
  }

  /**
   * Get database configuration from provided config or fallback to config.json
   * @param providedConfig - Database configuration object
   * @returns Database configuration
   */
  public getConfig(providedConfig?: DatabaseConfig | null): DatabaseConfig {
    if (providedConfig && this.validateConfig(providedConfig)) {
      logger.info("📋 Using provided database configuration");
      return providedConfig;
    }

    if (!providedConfig) {
      logger.info("📋 No configuration provided, reading from config.json");
    } else {
      logger.info(
        "⚠️  Provided configuration invalid, falling back to config.json",
      );
    }

    return this.loadConfigFromFile();
  }

  /**
   * Load configuration from config.json file
   * @returns Database configuration
   */
  private loadConfigFromFile(): DatabaseConfig {
    try {
      if (!fs.existsSync(this.defaultConfigPath)) {
        throw new Error(
          `Configuration file not found: ${this.defaultConfigPath}`,
        );
      }

      const configData = fs.readFileSync(this.defaultConfigPath, "utf8");
      const fileConfig = JSON.parse(configData);

      // Require new nested structure with database section
      if (!fileConfig.database || typeof fileConfig.database !== "object") {
        throw new Error(
          'Invalid config.json: missing "database" section. Expected nested format with log, ssh, and database sections.',
        );
      }

      const appConfig = fileConfig as ApplicationConfig;
      const databaseConfig = this.databaseConfigManager.transformDatabaseConfig(
        appConfig.database,
      );

      if (!this.validateConfig(databaseConfig)) {
        throw new Error("Invalid configuration in config.json");
      }

      logger.info(`✅ Configuration loaded from ${this.defaultConfigPath}`);

      return databaseConfig;
    } catch (error) {
      logger.error(
        `❌ Failed to load configuration:`,
        (error as Error).message,
      );
      throw error;
    }
  }

  /**
   * Validate database configuration object
   * @param config - Configuration to validate
   * @returns True if valid
   */
  public validateConfig(config: any): config is DatabaseConfig {
    if (!config || typeof config !== "object") {
      logger.error("❌ Configuration must be an object");
      return false;
    }

    const requiredFields: (keyof DatabaseConfig)[] = [
      "type",
      "host",
      "user",
      "database",
    ];

    for (const field of requiredFields) {
      if (!config[field]) {
        logger.error(`❌ Missing required field: ${field}`);
        return false;
      }
    }

    if (!this.supportedTypes.includes(config.type)) {
      logger.error(
        `❌ Unsupported database type: ${config.type}. Supported types: ${this.supportedTypes.join(", ")}`,
      );
      return false;
    }

    // Validate port if provided
    if (
      config.port &&
      (isNaN(config.port) ||
        config.port < PORT_CONSTRAINTS.MIN ||
        config.port > PORT_CONSTRAINTS.MAX)
    ) {
      logger.error("❌ Invalid port number");
      return false;
    }

    // Type-specific validation
    if (!this.validateTypeSpecificConfig(config)) {
      return false;
    }

    logger.info(
      `✅ Configuration validation passed for ${config.type} database`,
    );
    return true;
  }

  /**
   * Validate type-specific configuration
   * @param config - Configuration to validate
   * @returns True if valid
   */
  private validateTypeSpecificConfig(config: DatabaseConfig): boolean {
    const validator = this.validators.find((v) => v.supports(config.type));
    if (!validator) {
      logger.error(`❌ No validator found for type ${config.type}`);
      return false;
    }
    return validator.validate(config);
  }
}
