import { BaseCommand } from "../BaseCommand";
import { CliConfig, DatabaseInfo } from "../types/CliTypes";
import { DatabaseOperations } from "../types/DatabaseOperations";

/**
 * Info command - Display database information
 * Usage: mdb {connection_url} info
 */
export class InfoCommand extends BaseCommand {
  public readonly name = "info";
  public readonly description = "Display database server information";

  /**
   * Execute the info command
   * @param config Database configuration
   * @param _args Command arguments
   * @returns Database information
   */
  protected async executeCommand(
    config: CliConfig,
    _args: string[],
  ): Promise<DatabaseInfo> {
    return this.executeWithConnection(config, _args, async (connection) => {
      this.validateOperation(connection, "getDatabaseInfo");
      return await (connection as DatabaseOperations).getDatabaseInfo();
    });
  }

  /**
   * Validate command arguments
   * @param _args Command arguments
   * @returns true if valid
   */
  public validateArgs(_args: string[]): boolean {
    // Info command takes no additional arguments
    return true;
  }

  /**
   * Get usage string
   * @returns Usage information
   */
  public getUsage(): string {
    return "mdb {connection_url} info";
  }
}
