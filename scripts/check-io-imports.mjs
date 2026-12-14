// Native ESM resolution must match Electron's main process and export worker.
await Promise.all([
  import('../dist-io/exporter.js'),
  import('../dist-io/offlineBundle.js'),
  import('../dist-io/projectIO.js'),
  import('../dist-io/components/packageIO.js'),
  import('../dist-io/components/commands.js'),
]);
console.log('Desktop IO module imports passed.');
