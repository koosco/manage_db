import { BaseCommand } from "../BaseCommand";
import { CliConfig, DatabaseList } from "../types/CliTypes";
import { DatabaseOperations } from "../types/DatabaseOperations";

/**
 * Database command - Display list of databases
 * Usage: mdb {connection_url} database
 */
export class DatabasesCommand extends BaseCommand {
  public readonly name = "databases";
  public readonly description = "Display list of databases";

  /**
   * Execute the database command
   * @param config Database configuration
   * @param args Command arguments
   * @returns Array of database information
   */
  protected async executeCommand(
    config: CliConfig,
    args: string[],
  ): Promise<DatabaseList[]> {
    return this.executeWithConnection(config, args, async (connection) => {
      this.validateOperation(connection, "getDatabases");
      return await (connection as DatabaseOperations).getDatabases();
    });
  }

  /**
   * Get usage string
   * @returns Usage information
   */
  public getUsage(): string {
    return "mdb {connection_url} database";
  }
}
