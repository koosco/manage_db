import { Client, ClientChannel } from "ssh2";
import { readFileSync } from "fs";
import { SSHConfig } from "../types/ConfigTypes";
import logger from "../config/LogConfig";
import * as net from "net";

/**
 * SSH Tunnel configuration for database connection
 */
export interface TunnelConfig {
  sshConfig: SSHConfig;
  databaseHost: string;
  databasePort: number;
}

/**
 * SSH Tunnel result containing local connection details
 */
export interface TunnelResult {
  localHost: string;
  localPort: number;
  close: () => Promise<void>;
}

/**
 * SSH Tunnel Manager
 * Creates SSH tunnels for secure database connections
 */
export class SSHTunnel {
  private client: Client | null = null;
  private server: net.Server | null = null;
  private connections: Set<ClientChannel> = new Set();

  /**
   * Create SSH tunnel for database connection
   * @param config Tunnel configuration
   * @returns Local connection details and cleanup function
   */
  public async createTunnel(config: TunnelConfig): Promise<TunnelResult> {
    const { sshConfig, databaseHost, databasePort } = config;

    logger.info(
      `Creating SSH tunnel to ${sshConfig.host}:${sshConfig.port} for ${databaseHost}:${databasePort}`,
    );

    return new Promise((resolve, reject) => {
      this.client = new Client();

      // Prepare SSH connection options
      const sshOptions: any = {
        host: sshConfig.host,
        port: sshConfig.port,
        username: sshConfig.username,
      };

      // Add authentication method
      if (sshConfig.privateKeyPath) {
        try {
          const privateKey = readFileSync(sshConfig.privateKeyPath);
          if (!privateKey || privateKey.length === 0) {
            throw new Error("Private key file is empty");
          }
          sshOptions.privateKey = privateKey;
          logger.info(
            `Using SSH private key authentication from ${sshConfig.privateKeyPath}`,
          );
        } catch (error) {
          const errorMsg =
            error instanceof Error ? error.message : "Unknown error";
          logger.error(`Failed to read SSH private key: ${errorMsg}`);
          reject(
            new Error(
              `Failed to read SSH private key from ${sshConfig.privateKeyPath}: ${errorMsg}`,
            ),
          );
          return;
        }
      } else if (sshConfig.password && sshConfig.password.trim().length > 0) {
        sshOptions.password = sshConfig.password;
        logger.info("Using SSH password authentication");
      } else {
        const errorMsg =
          "SSH authentication method not configured. Provide either a valid password or privateKeyPath.";
        logger.error(errorMsg);
        reject(new Error(errorMsg));
        return;
      }

      // Set up SSH connection handlers
      this.client.on("ready", () => {
        logger.info("SSH connection established");

        // Create local server for port forwarding
        this.server = net.createServer((socket) => {
          logger.debug("Local connection accepted, forwarding to database");

          this.client!.forwardOut(
            socket.remoteAddress || "127.0.0.1",
            socket.remotePort || 0,
            databaseHost,
            databasePort,
            (err, stream) => {
              if (err) {
                logger.error(`SSH forward error: ${err.message}`);
                socket.end();
                return;
              }

              this.connections.add(stream);

              // Pipe data between local socket and SSH stream
              socket.pipe(stream);
              stream.pipe(socket);

              // Clean up on close
              const cleanup = () => {
                this.connections.delete(stream);
                socket.unpipe(stream);
                stream.unpipe(socket);
              };

              socket.on("close", cleanup);
              stream.on("close", cleanup);
            },
          );
        });

        // Listen on random available port
        this.server!.listen(0, "127.0.0.1", () => {
          const address = this.server!.address() as net.AddressInfo;
          logger.info(
            `SSH tunnel listening on ${address.address}:${address.port}`,
          );

          resolve({
            localHost: address.address,
            localPort: address.port,
            close: this.close.bind(this),
          });
        });

        this.server!.on("error", (err) => {
          logger.error(`Tunnel server error: ${err.message}`);
          reject(err);
        });
      });

      this.client.on("error", (err: any) => {
        const errorDetails = {
          message: err.message,
          level: err.level,
          code: err.code,
          errno: err.errno,
        };
        logger.error(
          `SSH connection error: ${JSON.stringify(errorDetails, null, 2)}`,
        );

        // Provide helpful error messages
        let userMessage = `SSH connection failed: ${err.message}`;
        if (err.level === "client-authentication") {
          userMessage += "\n  → Check SSH key file permissions (should be 400 or 600)";
          userMessage += "\n  → Verify the key file format (PEM format required)";
          userMessage += "\n  → Ensure the key matches the SSH server's authorized_keys";
        } else if (err.level === "client-timeout") {
          userMessage += "\n  → Check network connectivity to SSH server";
          userMessage += "\n  → Verify SSH host and port are correct";
        } else if (err.code === "ENOTFOUND") {
          userMessage += "\n  → SSH host address could not be resolved";
        } else if (err.code === "ECONNREFUSED") {
          userMessage += "\n  → SSH server refused connection (check if SSH service is running)";
        }

        reject(new Error(userMessage));
      });

      this.client.on("end", () => {
        logger.debug("SSH connection ended");
      });

      this.client.on("close", () => {
        logger.debug("SSH connection closed");
      });

      // Set connection timeout
      sshOptions.readyTimeout = 20000; // 20 seconds timeout
      sshOptions.keepaliveInterval = 10000; // Send keepalive every 10s
      sshOptions.keepaliveCountMax = 3; // Max 3 missed keepalives

      // Connect to SSH server
      logger.info(
        `Connecting to SSH server ${sshConfig.host}:${sshConfig.port} as ${sshConfig.username}`,
      );
      logger.debug(
        `SSH connection options: ${JSON.stringify({ ...sshOptions, privateKey: sshOptions.privateKey ? "[REDACTED]" : undefined, password: sshOptions.password ? "[REDACTED]" : undefined })}`,
      );

      try {
        this.client.connect(sshOptions);
      } catch (error) {
        const errorMsg =
          error instanceof Error ? error.message : "Unknown error";
        logger.error(`Failed to initiate SSH connection: ${errorMsg}`);
        reject(new Error(`SSH connection failed: ${errorMsg}`));
      }
    });
  }

  /**
   * Close SSH tunnel and all active connections
   */
  public async close(): Promise<void> {
    logger.info("Closing SSH tunnel");

    // Close all active forwarded connections
    for (const connection of this.connections) {
      connection.end();
    }
    this.connections.clear();

    // Close local server first (before SSH client)
    if (this.server) {
      await new Promise<void>((resolve) => {
        // Force close after timeout if graceful close hangs
        const timeout = setTimeout(() => {
          logger.warn("Tunnel server close timeout, forcing shutdown");
          this.server = null;
          resolve();
        }, 2000);

        this.server!.close((err) => {
          clearTimeout(timeout);
          if (err) {
            logger.warn(`Tunnel server close error: ${err.message}`);
          } else {
            logger.debug("Tunnel server closed");
          }
          this.server = null;
          resolve();
        });

        // Destroy all sockets to force close
        this.server!.unref();
      });
    }

    // Then close SSH client
    if (this.client) {
      this.client.end();
      this.client = null;
      logger.debug("SSH client closed");
    }

    logger.debug("SSH tunnel cleanup complete");
  }
}
