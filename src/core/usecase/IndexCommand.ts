import { BaseCommand } from "../BaseCommand";
import { CliConfig, IndexInfo } from "../types/CliTypes";
import { DatabaseOperations } from "../types/DatabaseOperations";

/**
 * Index command - Display index information for a table
 * Usage:
 *   URL mode: mdb {connection_url} {table_name} index [--all]
 *   Config mode: mdb {database_name} {table_name} index [--all]
 *
 * By default, only secondary indexes are shown (PRIMARY key excluded).
 * Use --all flag to include all indexes including PRIMARY key.
 */
export class IndexCommand extends BaseCommand {
  public readonly name = "index";
  public readonly description =
    "Display index information for a table (secondary indexes by default)";

  /**
   * Execute the index command
   * @param config Database configuration
   * @param _args Command arguments [table_name] or [database_name, table_name] with optional --all flag
   * @returns Array of index information
   */
  protected async executeCommand(
    config: CliConfig,
    _args: string[],
  ): Promise<IndexInfo[]> {
    return this.executeWithConnection(
      config,
      _args,
      async (connection, actualConfig) => {
        this.validateOperation(connection, "getIndexes");

        // Check for --all flag
        const includeAll = _args.includes("--all");
        const filteredArgs = _args.filter((arg) => arg !== "--all");

        // Determine table name based on filtered _args length:
        // 1 arg (URL mode): [table_name] - database from URL/config
        // 2 _args (Config mode): [database_name, table_name]
        let tableName: string;

        if (filteredArgs.length === 1) {
          // URL mode or config mode with default database
          tableName = filteredArgs[0];
          if (!actualConfig.database) {
            throw new Error(
              "Database name not specified. Provide in URL, config.json, or as argument.",
            );
          }
        } else {
          // Config mode with explicit database - use second arg as table name
          tableName = filteredArgs[1];
        }

        return await (connection as DatabaseOperations).getIndexes(
          tableName,
          includeAll,
        );
      },
    );
  }

  /**
   * Validate command arguments
   * @param _args Command arguments
   * @returns true if valid
   */
  public validateArgs(_args: string[]): boolean {
    const filteredArgs = _args.filter((arg) => arg !== "--all");

    // Index command can have:
    // 1 arg (URL mode): [table_name]
    // 2 _args (Config mode): [database_name, table_name]
    if (filteredArgs.length === 1) {
      return filteredArgs[0].trim().length > 0;
    }
    if (filteredArgs.length === 2) {
      return (
        filteredArgs[0].trim().length > 0 && filteredArgs[1].trim().length > 0
      );
    }
    return false;
  }

  /**
   * Get usage string
   * @returns Usage information
   */
  public getUsage(): string {
    return "mdb {connection_url} {table_name} index [--all] | mdb {database_name} {table_name} index [--all]";
  }
}
