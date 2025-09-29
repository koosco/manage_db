import { BaseCommand } from "../BaseCommand";
import { CliConfig, UserInfo } from "../types/CliTypes";
import { DatabaseOperations } from "../types/DatabaseOperations";

/**
 * Users command - Display user information including privileges
 * Usage: mdb {connection_url} users
 */
export class UsersCommand extends BaseCommand {
  public readonly name = "users";
  public readonly description = "Display database users and their privileges";

  /**
   * Execute the users command
   * @param config Database configuration
   * @param _args Command arguments
   * @returns Array of user information
   */
  protected async executeCommand(
    config: CliConfig,
    _args: string[],
  ): Promise<UserInfo[]> {
    return this.executeWithConnection(config, _args, async (connection) => {
      this.validateOperation(connection, "getUsers");
      return await (connection as DatabaseOperations).getUsers();
    });
  }

  /**
   * Validate command arguments
   * @param _args Command arguments
   * @returns true if valid
   */
  public validateArgs(_args: string[]): boolean {
    // Users command takes no additional arguments
    return true;
  }

  /**
   * Get usage string
   * @returns Usage information
   */
  public getUsage(): string {
    return "mdb {connection_url} users";
  }
}
