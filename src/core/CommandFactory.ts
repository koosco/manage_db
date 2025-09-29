import { CommandRegistry } from "./CommandRegistry";
import { InfoCommand } from "./usecase/InfoCommand";
import { UsersCommand } from "./usecase/UsersCommand";
import { DatabasesCommand } from "./usecase/DatabasesCommand";
import { TablesCommand } from "./usecase/TablesCommand";
import { TableInfoCommand } from "./usecase/TableInfoCommand";
import { IndexCommand } from "./usecase/IndexCommand";
import { InitCommand } from "./usecase/InitCommand";

/**
 * Factory class for creating and registering CLI commands
 * Follows OCP principle - new commands can be added by extending this factory
 */
export class CommandFactory {
  /**
   * Create and configure a command registry with all available commands
   * @returns Configured CommandRegistry
   */
  public static createRegistry(): CommandRegistry {
    return new CommandRegistry([
      new InfoCommand(),
      new UsersCommand(),
      new DatabasesCommand(),

      new TablesCommand(),
      new TableInfoCommand(),
      new IndexCommand(),
      new InitCommand(),
    ]);
  }

  /**
   * Get list of available command names for help display
   * @returns Array of command names with their descriptions
   */
  public static getAvailableCommands(): {
    name: string;
    description: string;
    usage: string;
  }[] {
    const registry = this.createRegistry();
    const helpInfo = registry.getCommandsInfo();

    return Object.entries(helpInfo).map(([name, info]) => ({
      name,
      description: info.description,
      usage: info.usage,
    }));
  }
}
