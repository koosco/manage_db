import { Command } from "./types/CliTypes";

/**
 * Command registry for managing and dispatching CLI commands
 * Follows OCP principle - open for extension, closed for modification
 */
export class CommandRegistry {
  private commands: Map<string, Command> = new Map();

  public constructor(commands: Command[]) {
    commands.forEach((command) => this.commands.set(command.name, command));
  }

  public get(commandName: string): Command | undefined {
    return this.commands.get(commandName);
  }

  /**
   * Get list of available command names
   * @returns Array of command names
   */
  public getAvailableCommands(): string[] {
    return Array.from(this.commands.keys()).sort();
  }

  /**
   * Get help information for all commands
   * @returns Help information object
   */
  public getCommandsInfo(): {
    [commandName: string]: { description: string; usage: string };
  } {
    const help: {
      [commandName: string]: { description: string; usage: string };
    } = {};

    this.commands.forEach((command, name) => {
      help[name] = {
        description: command.description,
        usage: command.getUsage(),
      };
    });

    return help;
  }
}
