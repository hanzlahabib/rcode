'use strict';
/** Default adapter: the host coding agent in this session does the work. Executes nothing itself. */
module.exports = {
  name: 'inline',
  capabilities: () => ({ spawns_processes: false, structured_result: false, cancel: false, notes: 'The current host session performs the task; it reports via `rcode-tools run report`.' }),
  async dispatch() { throw new Error('inline adapter does not dispatch: hand the envelope to the current session'); },
};
