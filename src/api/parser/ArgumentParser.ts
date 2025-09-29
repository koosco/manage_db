import { UrlParser } from "./UrlParser";
import { CliConfig } from "../../core/types/CliTypes";

/**
 * Parsed CLI arguments structure
 */
export interface ParsedArguments {
  config: CliConfig;
  command: string;
  commandArgs: string[];
  helpRequested: boolean;
  hasUrlDatabase: boolean; // Whether database is specified in URL
}

/**
 * Parsed command structure with context information
 */
export interface ParsedCommand {
  primaryCommand: string;
  databaseName?: string;
  tableName?: string;
  finalCommand: string;
  remainingArgs: string[];
}

/**
 * CLI argument parser for the MDB tool
 * Handles command format: mdb {connection_url} {command} [args...]
 */
export class ArgumentParser {
  // Command names
  private static readonly COMMAND_INFO = "info";
  private static readonly COMMAND_INDEX = "index";
  private static readonly COMMAND_TABLES = "tables";
  private static readonly COMMAND_TABLE_INFO = "table-info";

  // Help flags
  private static readonly HELP_FLAGS = ["--help", "-h"];

  // Argument count thresholds
  private static readonly MIN_URL_MODE_ARGS = 2;
  private static readonly TABLE_COMMAND_ARGS = 2;
  private static readonly DATABASE_TABLE_COMMAND_ARGS = 3;
  /**
   * Check if command is a table-related command (info or index)
   */
  private static isTableCommand(command: string): boolean {
    return command === this.COMMAND_INFO || command === this.COMMAND_INDEX;
  }

  /**
   * Convert 'info' command to internal 'table-info' command name
   */
  private static normalizeTableCommand(command: string): string {
    return command === this.COMMAND_INFO ? this.COMMAND_TABLE_INFO : command;
  }

  /**
   * Check if help was requested
   */
  private static isHelpRequested(args: string[]): boolean {
    return (
      args.length === 0 || this.HELP_FLAGS.some((flag) => args.includes(flag))
    );
  }

  /**
   * Parse command line arguments
   * @param args Command line arguments (typically process.argv.slice(2))
   * @returns Parsed arguments object
   * @throws Error if arguments are invalid
   */
  public static parse(args: string[]): ParsedArguments {
    // Check for help request
    if (this.isHelpRequested(args)) {
      return {
        config: {} as CliConfig,
        command: "",
        commandArgs: [],
        helpRequested: true,
        hasUrlDatabase: false,
      };
    }

    // Check if first argument is a connection URL or a command
    if (args.length >= 1) {
      const firstArg = args[0];

      // If first argument looks like a URL, use URL mode
      if (UrlParser.isValidFormat(firstArg)) {
        return this.parseUrlMode(args);
      } else {
        // Otherwise, try config.json mode
        return this.parseConfigMode(args);
      }
    }

    throw new Error(
      "No arguments provided. Usage: mdb {connection_url} {command} [args...] or mdb {command} [args...] (with config.json)",
    );
  }

  /**
   * Parse arguments in URL mode (with connection URL)
   * @param args Command line arguments
   * @returns Parsed arguments object
   */
  private static parseUrlMode(args: string[]): ParsedArguments {
    if (args.length < this.MIN_URL_MODE_ARGS) {
      throw new Error(
        "Insufficient arguments. Usage: mdb {connection_url} {command} [args...]",
      );
    }

    const [connectionUrl, command, ...commandArgs] = args;

    // Parse and validate connection URL
    let config: CliConfig;
    try {
      config = UrlParser.parse(connectionUrl);
    } catch (error) {
      throw new Error(
        `Invalid connection URL: ${error instanceof Error ? error.message : "Unknown error"}`,
      );
    }

    // Validate command
    if (!command || command.trim().length === 0) {
      throw new Error(
        "Command is required. Usage: mdb {connection_url} {command} [args...]",
      );
    }

    return {
      config,
      command: command.trim(),
      commandArgs,
      helpRequested: false,
      hasUrlDatabase: true, // Database is in URL
    };
  }

  /**
   * Parse arguments in config.json mode (without connection URL)
   * @param args Command line arguments
   * @returns Parsed arguments object
   */
  private static parseConfigMode(args: string[]): ParsedArguments {
    const [command, ...commandArgs] = args;

    // Validate command
    if (!command || command.trim().length === 0) {
      throw new Error(
        "Command is required. Usage: mdb {command} [args...] (with config.json)",
      );
    }

    // Load config from config.json - will be handled by DatabaseConnectionHandler
    return {
      config: {} as CliConfig, // Empty config signals to use config.json
      command: command.trim(),
      commandArgs,
      helpRequested: false,
      hasUrlDatabase: false, // Database from config.json or args
    };
  }

  /**
   * Validate if the provided arguments follow the expected format
   * @param args Command line arguments
   * @returns true if format is valid
   */
  public static isValidFormat(args: string[]): boolean {
    try {
      this.parse(args);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Parse simple command (single argument)
   */
  private static parseSimpleCommand(command: string): ParsedCommand {
    return {
      primaryCommand: command,
      finalCommand: command,
      remainingArgs: [],
    };
  }

  /**
   * Parse table command in URL mode: "{table_name} {info|index}"
   */
  private static parseUrlModeTableCommand(
    tableName: string,
    command: string,
  ): ParsedCommand {
    const normalizedCommand = this.normalizeTableCommand(command);
    return {
      primaryCommand: normalizedCommand,
      tableName,
      finalCommand: normalizedCommand,
      remainingArgs: [tableName],
    };
  }

  /**
   * Parse database command in config mode: "{database_name} tables"
   */
  private static parseConfigModeDatabaseCommand(
    databaseName: string,
  ): ParsedCommand {
    return {
      primaryCommand: this.COMMAND_TABLES,
      databaseName,
      finalCommand: this.COMMAND_TABLES,
      remainingArgs: [databaseName],
    };
  }

  /**
   * Parse table command in config mode: "{table_name} {info|index}"
   */
  private static parseConfigModeTableCommand(
    tableName: string,
    command: string,
  ): ParsedCommand {
    const normalizedCommand = this.normalizeTableCommand(command);
    return {
      primaryCommand: normalizedCommand,
      tableName,
      finalCommand: normalizedCommand,
      remainingArgs: [tableName],
    };
  }

  /**
   * Parse full table command in config mode: "{database_name} {table_name} {info|index}"
   */
  private static parseConfigModeFullTableCommand(
    databaseName: string,
    tableName: string,
    command: string,
  ): ParsedCommand {
    const normalizedCommand = this.normalizeTableCommand(command);
    return {
      primaryCommand: normalizedCommand,
      databaseName,
      tableName,
      finalCommand: normalizedCommand,
      remainingArgs: [databaseName, tableName],
    };
  }

  /**
   * Check if argument is a flag (starts with - or --)
   */
  private static isFlag(arg: string): boolean {
    return arg.startsWith("-");
  }

  /**
   * Separate flags from positional arguments
   */
  private static separateFlags(args: string[]): {
    positional: string[];
    flags: string[];
  } {
    const positional: string[] = [];
    const flags: string[] = [];

    for (const arg of args) {
      if (this.isFlag(arg)) {
        flags.push(arg);
      } else {
        positional.push(arg);
      }
    }

    return { positional, flags };
  }

  /**
   * Parse command in URL mode (database already in URL)
   */
  private static parseUrlModeCommand(args: string[]): ParsedCommand {
    const { positional, flags } = this.separateFlags(args);

    if (positional.length === 1) {
      return {
        ...this.parseSimpleCommand(positional[0]),
        remainingArgs: [...positional.slice(1), ...flags],
      };
    }

    if (positional.length === this.TABLE_COMMAND_ARGS) {
      const [tableName, command] = positional;
      if (this.isTableCommand(command)) {
        const parsed = this.parseUrlModeTableCommand(tableName, command);
        return {
          ...parsed,
          remainingArgs: [...parsed.remainingArgs, ...flags],
        };
      }
    }

    throw new Error(
      "Invalid command format for URL mode. Expected: {command} or {table_name} {info|index} [--flags]",
    );
  }

  /**
   * Parse command in config mode (database from config.json or arguments)
   */
  private static parseConfigModeCommand(args: string[]): ParsedCommand {
    const { positional, flags } = this.separateFlags(args);

    if (positional.length === 1) {
      return {
        ...this.parseSimpleCommand(positional[0]),
        remainingArgs: [...positional.slice(1), ...flags],
      };
    }

    if (positional.length === this.TABLE_COMMAND_ARGS) {
      const [firstArg, secondArg] = positional;

      // "{database_name} tables"
      if (secondArg === this.COMMAND_TABLES) {
        const parsed = this.parseConfigModeDatabaseCommand(firstArg);
        return {
          ...parsed,
          remainingArgs: [...parsed.remainingArgs, ...flags],
        };
      }

      // "{table_name} info/index" with config.json database
      if (this.isTableCommand(secondArg)) {
        const parsed = this.parseConfigModeTableCommand(firstArg, secondArg);
        return {
          ...parsed,
          remainingArgs: [...parsed.remainingArgs, ...flags],
        };
      }

      // Generic two-argument pattern
      return {
        primaryCommand: firstArg,
        finalCommand: secondArg,
        remainingArgs: [firstArg, ...flags],
      };
    }

    if (positional.length >= this.DATABASE_TABLE_COMMAND_ARGS) {
      const [databaseName, tableName, command, ...rest] = positional;

      // "{database_name} {table_name} {info|index}"
      if (this.isTableCommand(command)) {
        const parsed = this.parseConfigModeFullTableCommand(
          databaseName,
          tableName,
          command,
        );
        return {
          ...parsed,
          remainingArgs: [...parsed.remainingArgs, ...flags],
        };
      }

      // Generic three+ argument pattern
      return {
        primaryCommand: databaseName,
        databaseName: tableName,
        tableName: command,
        finalCommand: command,
        remainingArgs: [databaseName, tableName, ...rest, ...flags],
      };
    }

    throw new Error("Invalid command format");
  }

  /**
   * Parse command with context-aware argument handling
   * Some commands need database_name and table_name context
   * @param args Raw command arguments
   * @param hasUrlDatabase Whether database is already specified in URL
   * @returns Structured command information
   */
  public static parseCommand(
    args: string[],
    hasUrlDatabase: boolean = false,
  ): ParsedCommand {
    if (args.length === 0) {
      throw new Error("No command specified");
    }

    // URL mode: database in URL -> simpler command patterns
    // Config mode: database from config.json/args -> more complex patterns
    return hasUrlDatabase
      ? this.parseUrlModeCommand(args)
      : this.parseConfigModeCommand(args);
  }
}
