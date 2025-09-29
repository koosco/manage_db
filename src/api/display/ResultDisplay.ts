import { HelpDisplay } from "./HelpDisplay";
import { CommandFactory } from "../../core/CommandFactory";
import { CommandResult } from "../../core/types/CliTypes";

export class ResultDisplay {
  /**
   * Display command execution result in JSON format
   * @param result Command execution result
   */
  public result(result: CommandResult): void {
    // Always output in JSON format as requested
    console.log(JSON.stringify(result, null, 2));
  }

  /**
   * Display help information
   */
  public help(): void {
    const helpText = HelpDisplay.getUsage();

    // For help, we output plain text instead of JSON
    console.log(helpText);

    // Also show available commands
    console.log("\nAVAILABLE COMMANDS:");
    const commands = CommandFactory.getAvailableCommands();

    commands.forEach((cmd) => {
      console.log(`  ${cmd.name.padEnd(10)} - ${cmd.description}`);
    });
  }
}
