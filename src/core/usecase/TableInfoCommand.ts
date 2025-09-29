import { BaseCommand } from "../BaseCommand";
import { CliConfig, TableSchemaInfo } from "../types/CliTypes";
import { DatabaseOperations } from "../types/DatabaseOperations";

/**
 * Table Info command - Display detailed table schema information
 * Usage:
 *   URL mode: mdb {connection_url} {table_name} info (database from URL)
 *   Config mode: mdb {database_name} {table_name} info (database from args)
 */
export class TableInfoCommand extends BaseCommand {
  public readonly name = "table-info";
  public readonly description = "Display detailed table schema information";

  /**
   * Execute the table info command
   * @param config Database configuration
   * @param _args Command arguments [table_name] or [database_name, table_name]
   * @returns Complete table schema information
   */
  protected async executeCommand(
    config: CliConfig,
    _args: string[],
  ): Promise<TableSchemaInfo> {
    return this.executeWithConnection(
      config,
      _args,
      async (connection, actualConfig) => {
        this.validateOperation(connection, "getTableInfo");

        // Determine table name based on _args length:
        // 1 arg (URL mode): [table_name] - database from URL/config
        // 2 _args (Config mode): [database_name, table_name]
        let tableName: string;

        if (_args.length === 1) {
          // URL mode or config mode with default database
          tableName = _args[0];
          if (!actualConfig.database) {
            throw new Error(
              "Database name not specified. Provide in URL, config.json, or as argument.",
            );
          }
        } else {
          // Config mode with explicit database - use second arg as table name
          tableName = _args[1];
        }

        return await (connection as DatabaseOperations).getTableInfo(tableName);
      },
    );
  }

  /**
   * Validate command arguments
   * @param _args Command arguments
   * @returns true if valid
   */
  public validateArgs(_args: string[]): boolean {
    // Table info command can have:
    // 1 arg (URL mode): [table_name]
    // 2 _args (Config mode): [database_name, table_name]
    if (_args.length === 1) {
      return _args[0].trim().length > 0;
    }
    if (_args.length === 2) {
      return _args[0].trim().length > 0 && _args[1].trim().length > 0;
    }
    return false;
  }

  /**
   * Get usage string
   * @returns Usage information
   */
  public getUsage(): string {
    return "URL mode: mdb {connection_url} info | Config mode: mdb {table_name} info";
  }
}
