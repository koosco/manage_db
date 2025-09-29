import { BaseCommand } from "../BaseCommand";
import { CliConfig, CommandResult } from "../types/CliTypes";
import { DatabaseType } from "../types/DatabaseTypes";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { read } from "read";

/**
 * Init command - Initialize MDB configuration
 * Creates ~/.mdb/config.json with user-provided database credentials
 */
export class InitCommand extends BaseCommand {
  public readonly name = "init";
  public readonly description = "Initialize MDB configuration";

  /**
   * Prompt user for input using read package
   */
  private async question(prompt: string): Promise<string> {
    const answer = await read({
      prompt: prompt,
      silent: false,
    });
    return (answer || "").trim();
  }

  /**
   * Prompt user for password with masking using read package
   */
  private async questionPassword(prompt: string): Promise<string> {
    const password = await read({
      prompt: prompt,
      silent: true,
      replace: "*",
    });
    return password || "";
  }

  /**
   * Execute the init command
   */
  protected async executeCommand(
    _config: CliConfig,
    _args: string[],
  ): Promise<any> {
      console.log("\n🚀 MDB Configuration Initialization\n");
      console.log(
        "This will create a configuration file at ~/.mdb/config.json\n",
      );

      // Get home directory and config path
      const homeDir = os.homedir();
      const mdbDir = path.join(homeDir, ".mdb");
      const configPath = path.join(mdbDir, "config.json");

      // Check if config already exists
      if (fs.existsSync(configPath)) {
        const overwrite = await this.question(
          "⚠️  Configuration file already exists. Overwrite? (y/N): ",
        );
        if (
          overwrite.toLowerCase() !== "y" &&
          overwrite.toLowerCase() !== "yes"
        ) {
          console.log("❌ Initialization cancelled.");
          return { message: "Initialization cancelled" };
        }
      }

      // Prompt for database configuration
      console.log("\nPlease provide your database connection details:\n");

      const dbType = await this.question(
        "Database type (mariadb/mysql/postgresql) [mariadb]: ",
      );
      const type = dbType || "mariadb";

      if (!["mariadb", "mysql", "postgresql"].includes(type)) {
        throw new Error(
          `Invalid database type: ${type}. Must be mariadb, mysql, or postgresql`,
        );
      }

      const host = (await this.question("Host [localhost]: ")) || "localhost";

      const portStr = await this.question(
        `Port [${type === "postgresql" ? "5432" : "3306"}]: `,
      );
      const port = portStr
        ? parseInt(portStr)
        : type === "postgresql"
          ? 5432
          : 3306;

      if (isNaN(port) || port < 1 || port > 65535) {
        throw new Error("Invalid port number");
      }

      const user = (await this.question("Username [root]: ")) || "root";
      const password = await this.questionPassword("Password: ");
      const database = await this.question("Database name: ");

      if (!database) {
        throw new Error("Database name is required");
      }

      // Create configuration object with enhanced structure
      const configuration: CliConfig = {
        log: {
          enable: true,
          level: "info" as "info",
        },
        ssh: {
          enable: false,
          host: "",
          port: 22,
          username: "",
          password: "",
          privateKeyPath: "",
        },
        database: {
          type: type as DatabaseType,
          host,
          port,
          user,
          password,
          name: database,
          acquireTimeout: 60000,
          timeout: 60000,
          reconnect: true,
        },
      };

      // Create .mdb directory if it doesn't exist
      if (!fs.existsSync(mdbDir)) {
        fs.mkdirSync(mdbDir, { recursive: true });
        console.log(`\n✅ Created directory: ${mdbDir}`);
      }

      // Write configuration file
      fs.writeFileSync(
        configPath,
        JSON.stringify(configuration, null, 2),
        "utf8",
      );
      console.log(`✅ Configuration saved to: ${configPath}\n`);

      // Test connection
      console.log("🔍 Testing database connection...\n");

      try {
        const { DatabaseConnectionHandler } = await import(
          "../../infra/DatabaseConnectionHandler"
        );
        const handler = new DatabaseConnectionHandler();

        await handler.connect(configuration);
        console.log("✅ Database connection successful!\n");
        await handler.disconnect();

        console.log(
          "🎉 Initialization complete! You can now use MDB commands without specifying connection details.\n",
        );
        console.log("Example commands:");
        console.log("  mdb info");
        console.log("  mdb tables");
        console.log("  mdb users");
        console.log();
      } catch (error) {
        console.log("⚠️  Configuration saved, but connection test failed:");
        console.log(
          `   ${error instanceof Error ? error.message : "Unknown error"}\n`,
        );
        console.log(
          "Please verify your database credentials and try connecting again.\n",
        );
      }

      return {
        config_path: configPath,
        configuration: {
          ...configuration,
          password: "***hidden***", // Don't show password in output
        },
      };
  }

  /**
   * Execute command (override to handle special formatting)
   */
  public async execute(
    config: CliConfig,
    _args: string[],
  ): Promise<CommandResult> {
    const timestamp = new Date().toISOString();

    try {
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
   * Validate command arguments (init takes no arguments)
   */
  public validateArgs(_args: string[]): boolean {
    return true; // Init command accepts no arguments
  }

  /**
   * Get usage string
   */
  public getUsage(): string {
    return "mdb init";
  }
}
