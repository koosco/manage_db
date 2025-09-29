import winston from "winston";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";

/**
 * Load log configuration from config.json
 */
function loadLogConfig(): { enable: boolean; level: string } {
  const homeDir = os.homedir();
  const mdbConfigPath = path.join(homeDir, ".mdb", "config.json");

  let configPath: string;

  // Priority: ~/.mdb/config.json > ./config.json
  if (fs.existsSync(mdbConfigPath)) {
    configPath = mdbConfigPath;
  } else {
    // Default config if no file exists
    return { enable: true, level: "info" };
  }

  try {
    const configData = fs.readFileSync(configPath, "utf8");
    const config = JSON.parse(configData);

    // Require new nested format with log section
    if (!config.log) {
      throw new Error(
        'Invalid config.json: missing "log" section. Expected nested format.',
      );
    }

    return {
      enable: config.log.enable ?? true,
      level: config.log.level || "info",
    };
  } catch (error) {
    // If config read fails, use default
    console.error(
      `Warning: Failed to load log config: ${error instanceof Error ? error.message : "Unknown error"}`,
    );
    return { enable: true, level: "info" };
  }
}

// Lazy load config to avoid build-time evaluation
let logConfig: { enable: boolean; level: string } | null = null;

function getLogConfig(): { enable: boolean; level: string } {
  if (!logConfig) {
    logConfig = loadLogConfig();
  }
  return logConfig;
}

// Create logger with dynamic config getter
const logger = winston.createLogger({
  format: winston.format.combine(
    winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss" }),
    winston.format.printf(
      ({ timestamp, level, message, ...meta }) =>
        `${timestamp} [${level.toUpperCase()}]: ${message} ${
          Object.keys(meta).length ? JSON.stringify(meta) : ""
        }`,
    ),
  ),
  transports: [new winston.transports.Console()],
});

// Update logger settings on first use
let initialized = false;
function ensureInitialized() {
  if (!initialized) {
    const config = getLogConfig();
    logger.silent = !config.enable;
    logger.level = config.level;
    initialized = true;
  }
}

// Wrap logger methods to ensure initialization
const wrappedLogger = {
  error: (...args: any[]) => {
    ensureInitialized();
    return logger.error(...args);
  },
  warn: (...args: any[]) => {
    ensureInitialized();
    return logger.warn(...args);
  },
  info: (...args: any[]) => {
    ensureInitialized();
    return logger.info(...args);
  },
  debug: (...args: any[]) => {
    ensureInitialized();
    return logger.debug(...args);
  },
};

export default wrappedLogger;
