import { parentPort, workerData } from 'node:worker_threads';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const solc = require('solc');
const { source, fileName, runs, optimize, evmVersion } = workerData as { source: string; fileName: string; runs: number; optimize: boolean; evmVersion: string | null };
try {
  const input = {
    language: 'Solidity',
    sources: { [fileName]: { content: source } },
    settings: {
      optimizer: { enabled: optimize, runs },
      ...(evmVersion ? { evmVersion } : {}),
      outputSelection: { '*': { '*': ['evm.deployedBytecode.object', 'evm.deployedBytecode.immutableReferences', 'evm.bytecode.object'] } },
    },
  };
  const out = JSON.parse(solc.compile(JSON.stringify(input)));
  parentPort!.postMessage({ version: solc.version(), out });
} catch (e) {
  parentPort!.postMessage({ error: String((e as Error).message ?? e) });
}
