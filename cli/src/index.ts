#!/usr/bin/env node
import { Command } from 'commander';
import { chatCommand, resumeCommand } from './commands/chat.js';
import {
  forkCommand,
  lsCommand,
  renameCommand,
  rmCommand,
  showCommand,
} from './commands/conversations.js';
import {
  configPathCommand,
  configSetCommand,
  configShowCommand,
  modelsCommand,
  statsCommand,
} from './commands/info.js';
import { backupCommand, restoreCommand } from './commands/backup.js';
import { doctorCommand } from './commands/doctor.js';
import { startCommand } from './commands/start.js';
import { packageVersion } from './gateway-files.js';
import { openCommand } from './commands/open.js';
import { devicesCommand, phoneCommand, revokeDeviceCommand } from './commands/phone.js';
import { CliError } from './errors.js';
import { describeErrorFully } from './key-diagnosis.js';
import { errc } from './format.js';
import {
  profileAddCommand,
  profileCurrentCommand,
  profileListCommand,
  profileRemoveCommand,
  profileUseCommand,
  whoAmICommand,
} from './commands/profile.js';

// Wraps an action so any failure prints one friendly line and sets the exit code.
const wrap =
  <A extends unknown[]>(fn: (...args: A) => unknown) =>
  async (...args: A) => {
    try {
      await fn(...args);
    } catch (e) {
      console.error(errc.red(await describeErrorFully(e)));
      process.exitCode = e instanceof CliError ? e.exitCode : 1;
    }
  };

const program = new Command();
program
  .name('llm')
  .description('Chat with your local LLM gateway from the terminal')
  .version(packageVersion())
  .showHelpAfterError();

program
  .command('chat')
  .description('start a conversation (interactive), or ask one question when a message is given')
  .argument('[message...]', 'message to send; use "-" to read it from stdin')
  .option('-m, --model <name>', 'model to use')
  .option('-s, --system <prompt>', 'system prompt for the new conversation')
  .option('-t, --title <title>', 'conversation title')
  .option('-q, --quiet', 'hide token/latency details')
  .action(wrap(chatCommand));

program
  .command('resume')
  .description('continue an existing conversation')
  .argument('<id>', 'conversation id, unique prefix, or "latest"')
  .option('-m, --model <name>', 'model for your next messages')
  .option('--tail <n>', 'earlier messages to show first', '6')
  .option('-q, --quiet', 'hide token/latency details')
  .action(wrap(resumeCommand));

program
  .command('conversations')
  .alias('ls')
  .description('list your conversations')
  .option('-n, --limit <n>', 'how many to list', '20')
  .option('--json', 'machine-readable output')
  .action(wrap(lsCommand));

program
  .command('show')
  .description('print a conversation transcript (messages are numbered for forking)')
  .argument('<id>')
  .option('--last <n>', 'only the last n messages')
  .option('--json', 'machine-readable output')
  .action(wrap(showCommand));

program
  .command('fork')
  .description('branch a conversation from a message')
  .argument('<id>')
  .option('--from <n|messageId>', 'message number from `llm show` (default: last assistant reply)')
  .option('-t, --title <title>', 'title for the branch')
  .option('-m, --model <name>', 'default model for the branch')
  .option('--chat', 'jump straight into the branch')
  .option('-q, --quiet', 'hide token/latency details')
  .action(wrap(forkCommand));

program
  .command('rename')
  .description('rename a conversation')
  .argument('<id>')
  .argument('<title...>')
  .action(wrap(renameCommand));

program
  .command('rm')
  .description('delete a conversation')
  .argument('<id>')
  .option('-y, --yes', 'do not ask for confirmation')
  .action(wrap(rmCommand));

program
  .command('models')
  .description('list the models the gateway allows')
  .option('--json', 'machine-readable output')
  .action(wrap(modelsCommand));

program
  .command('stats')
  .description('latency, throughput and token usage from your generations')
  .option('--hours <n>', 'time window', '24')
  .option('--recent <n>', 'recent generations to list', '5')
  .option('--json', 'machine-readable output')
  .action(wrap(statsCommand));

program
  .command('open')
  .description('open the web chat in your browser, already signed in')
  .option('--print', 'print the sign-in link instead of opening the browser')
  .action(wrap(openCommand));

program
  .command('phone')
  .description('connect a phone: shows a QR code to scan (works once, for 5 minutes)')
  .option('--print', 'print the link instead of a QR code')
  .option(
    '--browser',
    'show the QR code in your browser instead (if the terminal one will not scan)',
  )
  .action(wrap(phoneCommand));

const devices = program
  .command('devices')
  .description('signed-in browsers and phones; remove one with: llm devices revoke <id>')
  .action(wrap(devicesCommand));
devices
  .command('revoke')
  .argument('<id>', 'device id or its first characters')
  .description('sign a device out')
  .action(wrap(revokeDeviceCommand));

program
  .command('start')
  .description('start the assistant in this window (Ctrl+C stops it)')
  .option('--phone', 'also let phones on this Wi-Fi connect (pair them with llm phone)')
  .option(
    '--env-file <path>',
    'read settings from this file (for example server mode: DATABASE_URL, REDIS_URL)',
  )
  .action(wrap(startCommand));

program
  .command('backup')
  .description('save a copy of all your conversations (single-user mode)')
  .option('--json', 'machine-readable output')
  .action(wrap(backupCommand));

program
  .command('restore')
  .description('put a backup back (stop the assistant first; your current chats are kept aside)')
  .argument('<file>', 'a backup made by llm backup')
  .action(wrap(restoreCommand));

program
  .command('doctor')
  .description('check everything the assistant needs, and say how to fix what is wrong')
  .option('--json', 'machine-readable output')
  .action(wrap(doctorCommand));

const profile = program.command('profile').description('manage gateway profiles');

profile
  .command('add')
  .argument('<name>')
  .option(
    '--api-key <key>',
    'API key (visible in shell history; prefer the prompt or --api-key-stdin)',
  )
  .option('--api-key-stdin', 'read the API key from stdin')
  .option('--base-url <url>', 'gateway base URL (default: http://localhost:3000)')
  .option('--model <name>', 'default CLI model')
  .option('--local', "save no key: always use the single-user gateway's own key (llm start)")
  .action(wrap(profileAddCommand));

profile.command('use').argument('<name>').action(wrap(profileUseCommand));

profile.command('list').action(wrap(profileListCommand));

profile.command('current').action(wrap(profileCurrentCommand));

profile
  .command('remove')
  .argument('<name>')
  .option(
    '--force',
    'remove the active profile even if others exist (none will be active afterwards)',
  )
  .action(wrap(profileRemoveCommand));

program
  .command('whoami')
  .description('show the authenticated gateway user')
  .action(wrap(whoAmICommand));

const config = program.command('config').description('manage CLI settings');
config
  .command('set')
  .argument('<key>', 'baseUrl | apiKey | model')
  .argument('[value]', 'new value (for apiKey, leave it off to be prompted)')
  .option('--api-key-stdin', 'read the API key from stdin')
  .action(wrap(configSetCommand));
config.command('show').action(wrap(configShowCommand));
config.command('path').action(wrap(configPathCommand));

await program.parseAsync();
