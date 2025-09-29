#!/usr/bin/env node

import { Application } from "./api/Application";

/**
 * CLI entry point for the MDB tool
 * Handles command line arguments and delegates to Application
 */
async function main(): Promise<void> {
  const app = new Application();
  app.initialize();

  // Get command line arguments (skip 'node' and script name)
  const args = process.argv.slice(2);

  try {
    await app.run(args);
  } catch (error) {
    console.error(
      "Fatal error:",
      error instanceof Error ? error.message : "Unknown error",
    );
    process.exit(1);
  }
}

// Handle uncaught exceptions
process.on("uncaughtException", (error) => {
  console.error("Uncaught Exception:", error.message);
  process.exit(1);
});

// Handle unhandled promise rejections
process.on("unhandledRejection", (reason, promise) => {
  console.error("Unhandled Rejection at:", promise, "reason:", reason);
  process.exit(1);
});

// Run the application
if (require.main === module) {
  main().catch((error) => {
    console.error("Application startup failed:", error.message);
    process.exit(1);
  });
}
