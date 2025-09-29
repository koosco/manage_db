import { Command, CommandResult, CliConfig } from "./types/CliTypes";
import { DatabaseConnectionHandler } from "../infra/DatabaseConnectionHandler";
import { DatabaseConnection } from "./types/DatabaseTypes";

/**
 * Abstract base class for all CLI commands
 * Implements common functionality and enforces OCP principle
 */
export abstract class BaseCommand implements Command {
  public abstract readonly name: string;
  public abstract readonly description: string;

  /**
   * Execute the command with the given configuration and arguments
   * @param config Database configuration
   * @param _args Command arguments
   * @returns Command execution result
   */
  public async execute(
    config: CliConfig,
    _args: string[],
  ): Promise<CommandResult> {
    const timestamp = new Date().toISOString();

    try {
      if (!this.validateArgs(_args)) {
        return {
          success: false,
          error: `Invalid arguments. Usage: ${this.getUsage()}`,
          timestamp,
        };
      }

      const result = await this.executeCommand(config, _args);

      return {
        success: true,
        data: result,
        timestamp,
      };
    } catch (error) {
      return {
        success: false,
        error:
          error instanceof Error ? error.message : "Unknown error occurred",
        timestamp,
      };
    }
  }

  /**
   * Execute command with database connection management (Template Method Pattern)
   * Handles connection lifecycle automatically
   * @param config Database configuration
   * @param _args Command arguments
   * @param operation Database operation to execute
   * @returns Operation result
   */
  protected async executeWithConnection<T>(
    config: CliConfig,
    _args: string[],
    operation: (
      connection: DatabaseConnection,
      actualConfig: CliConfig,
    ) => Promise<T>,
  ): Promise<T> {
    const handler = new DatabaseConnectionHandler();

    try {
      await handler.connect(config);

      const actualConfig = handler.getActualConfig();
      if (!actualConfig) {
        throw new Error("Failed to determine database configuration");
      }

      const connection = handler.getConnection();
      if (!connection) {
        throw new Error("Failed to establish database connection");
      }

      return await operation(connection, actualConfig);
    } finally {
      await handler.disconnect();
    }
  }

  /**
   * Validate that connection supports a specific operation
   * @param connection Database connection
   * @param operationName Name of the operation method
   * @throws Error if operation is not supported
   */
  protected validateOperation(
    connection: DatabaseConnection,
    operationName: string,
  ): void {
    if (!(operationName in connection)) {
      throw new Error(
        `Connection does not support ${operationName} operations`,
      );
    }
  }

  /**
   * Abstract method that subclasses must implement
   * Contains the specific command logic
   */
  protected abstract executeCommand(
    config: CliConfig,
    _args: string[],
  ): Promise<any>;

  /**
   * Validate command arguments
   * Subclasses should override this method for specific validation
   * @param _args Command arguments
   * @returns true if arguments are valid
   */
  public validateArgs(_args: string[]): boolean {
    return true; // Default: no validation
  }

  /**
   * Get command usage string
   * Subclasses should override this method
   * @returns Usage string
   */
  public abstract getUsage(): string;
}
