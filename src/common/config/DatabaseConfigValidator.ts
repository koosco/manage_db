import {
  DatabaseConfig,
  DatabaseType,
  MariaDBConfig,
  MySQLConfig,
  PostgreSQLConfig,
} from "../../core/types/DatabaseTypes";
import logger from "./LogConfig";
import { DEFAULT_POOL_SETTINGS } from "../constants/DatabaseConstants";

export interface DatabaseConfigValidator<T extends DatabaseConfig> {
  supports(type: DatabaseType): boolean;
  validate(config: T): boolean;
}

export class MariaDBConfigValidator
  implements DatabaseConfigValidator<MariaDBConfig>
{
  supports(type: DatabaseType): boolean {
    return type === DatabaseType.MARIADB;
  }

  validate(config: MariaDBConfig): boolean {
    if (config.acquireTimeout && config.acquireTimeout < 0) {
      logger.error("❌ acquireTimeout must be positive");
      return false;
    }
    if (config.timeout && config.timeout < 0) {
      logger.error("❌ timeout must be positive");
      return false;
    }
    return true;
  }
}

export class MySQLConfigValidator
  implements DatabaseConfigValidator<MySQLConfig>
{
  supports(type: DatabaseType): boolean {
    return type === DatabaseType.MYSQL;
  }

  validate(config: MySQLConfig): boolean {
    if (
      config.connectionLimit &&
      config.connectionLimit < DEFAULT_POOL_SETTINGS.MIN_CONNECTIONS
    ) {
      logger.error(`❌ connectionLimit must be at least 1`);
      return false;
    }
    return true;
  }
}

export class PostgreSQLValidator
  implements DatabaseConfigValidator<PostgreSQLConfig>
{
  supports(type: DatabaseType): boolean {
    return type === DatabaseType.POSTGRESQL;
  }

  validate(config: PostgreSQLConfig): boolean {
    // PostgreSQL-specific validation
    if (config.max && config.max < DEFAULT_POOL_SETTINGS.MIN_CONNECTIONS) {
      logger.error(`❌ max pool size must be at least 1`);
      return false;
    }
    return true;
  }
}
