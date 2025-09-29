import { CliConfig } from "../../core/types/CliTypes";
import { DatabaseType } from "../../core/types/DatabaseTypes";

/**
 * Parses database connection URL string into configuration object
 * Format: {db_type}://{username}:{password}@{host_name}:{port}/{db_name}
 * Supported: mariadb, mysql, postgresql
 */
export class UrlParser {
  private static readonly URL_PATTERN =
    /^(mariadb|mysql|postgresql):\/\/([^:]+):([^@]+)@([^:]+):(\d+)\/(.+)$/;

  /**
   * Parse database URL string into CliConfig with database name
   * @param url Database connection URL
   * @returns Parsed configuration object with database in nested format
   * @throws Error if URL format is invalid
   */
  static parse(url: string): CliConfig {
    const match = url.match(this.URL_PATTERN);

    if (!match) {
      throw new Error(
        "Invalid database URL format. Expected: {mariadb|mysql|postgresql}://{username}:{password}@{host_name}:{port}/{db_name}",
      );
    }

    const [, type, user, password, host, portStr, database] = match;
    const port = parseInt(portStr, 10);

    if (isNaN(port) || port < 1 || port > 65535) {
      throw new Error(
        `Invalid port number: ${portStr}. Port must be between 1 and 65535.`,
      );
    }

    // Return new nested format to match config.json structure
    return {
      database: {
        type: type as DatabaseType,
        host: this.decodeUrlComponent(host),
        port,
        user: this.decodeUrlComponent(user),
        password: this.decodeUrlComponent(password),
        name: this.decodeUrlComponent(database),
      },
    };
  }

  /**
   * Validate if the URL format is correct
   * @param url URL string to validate
   * @returns true if URL format is valid
   */
  static isValidFormat(url: string): boolean {
    return this.URL_PATTERN.test(url);
  }

  /**
   * Decode URL component with proper error handling
   * @param component URL component to decode
   * @returns Decoded string
   */
  private static decodeUrlComponent(component: string): string {
    try {
      return decodeURIComponent(component);
    } catch (_error) {
      throw new Error(`Invalid URL encoding in component: ${component}`);
    }
  }
}
