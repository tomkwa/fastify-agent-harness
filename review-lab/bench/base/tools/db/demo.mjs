import { demo, temporaryDatabase } from './cluster.mjs';

await temporaryDatabase(async ({ urls }) => {
  process.stdout.write(JSON.stringify(await demo(urls)) + '\n');
});
