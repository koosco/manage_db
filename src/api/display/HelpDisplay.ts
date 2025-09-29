export class HelpDisplay {
  /**
   * Generate usage help text
   * @returns Help text string
   */
  public static getUsage(): string {
    return `
MDB - Database Management CLI Tool

USAGE:
  URL Mode:    mdb {connection_url} {command} [options]
  Config Mode: mdb {command} [args] [options]

CONNECTION URL:
  {mariadb|mysql|postgresql}://{user}:{pass}@{host}:{port}/{database}

COMMANDS:
  init                              Initialize config.json in ~/.mdb/
  info                              Show database server information
  users                             List users and privileges
  databases                         List all databases
  tables [database] [--detail|-d]   List tables (--detail for full info)
  {table} info                      Show table schema and constraints
  {table} index                     Show table indexes

OPTIONS:
  --detail, -d    Show detailed information (tables command)
  --help, -h      Show this help message

EXAMPLES:
  mdb init
  mdb mariadb://root:pass@localhost:3306/mydb info
  mdb tables --detail
  mdb users_table info

CONFIG (~/.mdb/config.json):
  {
    "log": { "enable": true, "level": "info" },
    "ssh": { "enable": false },
    "database": {
      "type": "mariadb",
      "host": "localhost",
      "port": 3306,
      "user": "root",
      "password": "password",
      "name": "mydb"
    }
  }

OUTPUT:
  All commands return JSON format (except --help)
    `.trim();
  }
}
