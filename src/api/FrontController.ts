import { CommandFactory } from "../core/CommandFactory";
import { CliConfig, CommandResult } from "../core/types/CliTypes";

export class FrontController {
  private registry = CommandFactory.createRegistry();

  /**
   * Execute a command by name
   * @param commandName Name of the command to execute
   * @param config Database configuration
   * @param args Command arguments
   * @returns Command execution result
   */
  public async executeCommand(
    commandName: string,
    config: CliConfig,
    args: string[],
  ): Promise<CommandResult> {
    const command = this.registry.get(commandName);

    if (!command) {
      return {
        success: false,
        error: `Unknown command: ${commandName}. Available commands: ${this.registry.getAvailableCommands().join(", ")}`,
        timestamp: new Date().toISOString(),
      };
    }

    return await command.execute(config, args);
  }
}
