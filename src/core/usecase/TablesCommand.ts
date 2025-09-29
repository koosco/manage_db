import { BaseCommand } from "../BaseCommand";
import { CliConfig, TableInfo } from "../types/CliTypes";
import { DatabaseOperations } from "../types/DatabaseOperations";

/**
 * Tables command - Display list of tables in a database
 * Usage:
 *   URL mode: mdb {connection_url} tables [--detail|-d] (database from URL)
 *   Config mode: mdb {database_name} tables [--detail|-d] (database from args)
 */
export class TablesCommand extends BaseCommand {
  public readonly name = "tables";
  public readonly description =
    "Display list of tables in a database (use --detail or -d for detailed info)";

  /**
   * Execute the tables command
   * @param config Database configuration
   * @param _args Command arguments [database_name] [--detail|-d]
   * @returns Array of table names or table details
   */
  protected async executeCommand(
    config: CliConfig,
    _args: string[],
  ): Promise<string[] | TableInfo[]> {
    return this.executeWithConnection(
      config,
      _args,
      async (connection, actualConfig) => {
        this.validateOperation(connection, "getTables");

        // Parse arguments to separate database name and flags
        const { databaseName: argDbName, flags } = this.parseArguments(_args);

        // Determine database name:
        // 1. From _args (config mode with explicit database)
        // 2. From config (URL or config.json)
        let databaseName: string | undefined;
        if (argDbName) {
          databaseName = argDbName;
        } else if (actualConfig.database) {
          databaseName = actualConfig.database.name;
        }

        if (!databaseName) {
          throw new Error(
            "Database name not specified. Provide in URL, config.json, or as argument.",
          );
        }

        // Check if detail flag is present
        const showDetails = flags.includes("--detail") || flags.includes("-d");

        if (showDetails) {
          this.validateOperation(connection, "getTablesWithDetails");
          return await (connection as DatabaseOperations).getTablesWithDetails(
            databaseName,
          );
        } else {
          return await (connection as DatabaseOperations).getTables(
            databaseName,
          );
        }
      },
    );
  }

  /**
   * Parse arguments to separate database name and flags
   * @param _args Command arguments
   * @returns Object with database name and flags
   */
  private parseArguments(_args: string[]): {
    databaseName?: string;
    flags: string[];
  } {
    const flags: string[] = [];
    let databaseName: string | undefined;

    for (const arg of _args) {
      if (arg.startsWith("-")) {
        flags.push(arg);
      } else if (!databaseName) {
        databaseName = arg;
      }
    }

    return { databaseName, flags };
  }

  /**
   * Validate command arguments
   * @param _args Command arguments
   * @returns true if valid
   */
  public validateArgs(_args: string[]): boolean {
    // Tables command can have:
    // - 0 arguments (database from URL/config)
    // - 1 argument (database name or --detail/-d flag)
    // - 2 arguments (database name + --detail/-d flag)
    if (_args.length === 0) return true;

    // Check for valid flags
    const validFlags = ["--detail", "-d"];
    for (const arg of _args) {
      if (arg.startsWith("-") && !validFlags.includes(arg)) {
        return false;
      }
    }

    return _args.length <= 2;
  }

  /**
   * Get usage string
   * @returns Usage information
   */
  public getUsage(): string {
    return "URL mode: mdb {connection_url} tables [--detail|-d] | Config mode: mdb {database_name} tables [--detail|-d]";
  }
}
