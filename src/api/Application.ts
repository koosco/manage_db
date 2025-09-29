import { ArgumentParser, ParsedArguments } from "./parser/ArgumentParser";
import { CommandResult } from "../core/types/CliTypes";
import logger from "../common/config/LogConfig";
import { ResultDisplay } from "./display/ResultDisplay";
import { FrontController } from "./FrontController";

/**
 * Main CLI application class
 * Handles command execution and output formatting
 */
export class Application {
  private readonly controller = new FrontController();
  private readonly display = new ResultDisplay();

  /**
   * Run the CLI application with provided arguments
   * @param args Command line arguments
   * @returns Promise that resolves when execution is complete
   */
  public async run(args: string[]): Promise<void> {
    try {
      const parsed = ArgumentParser.parse(args);

      if (parsed.helpRequested) {
        this.display.help();
        return;
      }

      const result = await this.executeCommand(parsed);
      this.display.result(result);
    } catch (error) {
      const errorResult: CommandResult = {
        success: false,
        error:
          error instanceof Error ? error.message : "Unknown error occurred",
        timestamp: new Date().toISOString(),
      };

      this.display.result(errorResult);
      process.exit(1);
    }
  }

  /**
   * Execute a command with the parsed arguments
   * @param parsed Parsed command line arguments
   * @returns Command execution result
   */
  private async executeCommand(
    parsed: ParsedArguments,
  ): Promise<CommandResult> {
    try {
      // Parse the command to handle different patterns
      const commandInfo = ArgumentParser.parseCommand(
        [parsed.command, ...parsed.commandArgs],
        parsed.hasUrlDatabase,
      );

      // Use the final command name for registry lookup
      const actualCommand = commandInfo.finalCommand;
      const actualArgs = commandInfo.remainingArgs;

      return this.controller.executeCommand(
        actualCommand,
        parsed.config,
        actualArgs,
      );
    } catch (error) {
      return {
        success: false,
        error:
          error instanceof Error ? error.message : "Command execution failed",
        timestamp: new Date().toISOString(),
      };
    }
  }

  /**
   * Initialize the application
   */
  public initialize(): void {
    process.on("SIGINT", () => {
      logger.info("Received SIGINT. Exiting gracefully...");
      process.exit(0);
    });

    process.on("SIGTERM", () => {
      logger.info("Received SIGTERM. Exiting gracefully...");
      process.exit(0);
    });
  }
}
