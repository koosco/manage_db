import { DatabaseConfig } from "../../core/types/DatabaseTypes";
import { DatabaseConfigFile } from "../types/ConfigTypes";

export class DatabaseConfigMapper {
  /**
   * Transform DatabaseConfigFile to DatabaseConfig
   * Maps 'name' field to 'database' field and preserves all other properties
   * @param fileConfig - Configuration from file
   * @returns DatabaseConfig object
   */
  public transformDatabaseConfig(
    fileConfig: DatabaseConfigFile,
  ): DatabaseConfig {
    const databaseConfig: any = {
      type: fileConfig.type,
      host: fileConfig.host,
      user: fileConfig.user,
      password: fileConfig.password,
      database: fileConfig.name, // Map 'name' to 'database'
    };

    // Add optional base fields
    if (fileConfig.port !== undefined) databaseConfig.port = fileConfig.port;
    if (fileConfig.charset) databaseConfig.charset = fileConfig.charset;
    if (fileConfig.timezone) databaseConfig.timezone = fileConfig.timezone;

    // Add database-specific optional fields
    if (fileConfig.acquireTimeout !== undefined)
      databaseConfig.acquireTimeout = fileConfig.acquireTimeout;
    if (fileConfig.timeout !== undefined)
      databaseConfig.timeout = fileConfig.timeout;
    if (fileConfig.reconnect !== undefined)
      databaseConfig.reconnect = fileConfig.reconnect;
    if (fileConfig.connectionLimit !== undefined)
      databaseConfig.connectionLimit = fileConfig.connectionLimit;
    if (fileConfig.acquireIncrement !== undefined)
      databaseConfig.acquireIncrement = fileConfig.acquireIncrement;
    if (fileConfig.idleTimeout !== undefined)
      databaseConfig.idleTimeout = fileConfig.idleTimeout;
    if (fileConfig.minimumIdle !== undefined)
      databaseConfig.minimumIdle = fileConfig.minimumIdle;
    if (fileConfig.queueLimit !== undefined)
      databaseConfig.queueLimit = fileConfig.queueLimit;
    if (fileConfig.max !== undefined) databaseConfig.max = fileConfig.max;
    if (fileConfig.idleTimeoutMillis !== undefined)
      databaseConfig.idleTimeoutMillis = fileConfig.idleTimeoutMillis;
    if (fileConfig.connectionTimeoutMillis !== undefined)
      databaseConfig.connectionTimeoutMillis =
        fileConfig.connectionTimeoutMillis;
    if (fileConfig.ssl !== undefined) databaseConfig.ssl = fileConfig.ssl;
    if (fileConfig.statement_timeout !== undefined)
      databaseConfig.statement_timeout = fileConfig.statement_timeout;
    if (fileConfig.query_timeout !== undefined)
      databaseConfig.query_timeout = fileConfig.query_timeout;

    return databaseConfig as DatabaseConfig;
  }
}
