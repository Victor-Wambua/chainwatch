/** Scans blocks through the read-only RPC adapter into the local index (a JSON-RPC node has no per-address history API). */
import type { Db } from '../db/index.ts';
import { RpcClient } from './rpc.ts';
import { TRANSFER_TOPIC } from './fakechain.ts';

export interface IndexResult { from: number; to: number; blocks: number; txs: number; transfers: number }

const hexInt = (h: string): number => Number(BigInt(h));
const topicAddr = (t: string): string => '0x' + t.slice(-40).toLowerCase();

export async function indexRange(db: Db, rpc: RpcClient, chainId: number, from: number, to: number, opts: { maxBlocks?: number } = {}): Promise<IndexResult> {
  const max = opts.maxBlocks ?? 2000;
  if (to - from + 1 > max) throw new Error(`range too large (max ${max} blocks per run)`);
  let txs = 0, transfers = 0, blocks = 0;
  for (let n = from; n <= to; n++) {
    const b = await rpc.getBlock(n, true);
    if (!b) break;
    const ts = hexInt(b.timestamp);
    db.tx(() => {
      db.run('INSERT INTO chain_blocks(number,hash,ts,tx_count) VALUES(?,?,?,?) ON CONFLICT(number) DO UPDATE SET hash=excluded.hash, ts=excluded.ts, tx_count=excluded.tx_count', n, b.hash, ts, b.transactions.length);
      blocks++;
    });
    for (const t of b.transactions) {
      const rc = await rpc.getReceipt(t.hash);
      if (!rc) continue;
      db.tx(() => {
        db.run(
          'INSERT INTO chain_txs(hash,block,idx,from_addr,to_addr,value,selector,status,gas_used,contract_created,ts) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(hash) DO NOTHING',
          t.hash, n, hexInt(t.transactionIndex), t.from.toLowerCase(), t.to ? t.to.toLowerCase() : null, BigInt(t.value).toString(),
          t.input.length >= 10 ? t.input.slice(0, 10) : null, hexInt(rc.status), BigInt(rc.gasUsed).toString(), rc.contractAddress ? rc.contractAddress.toLowerCase() : null, ts,
        );
        txs++;
        for (const l of rc.logs) {
          const li = hexInt(l.logIndex);
          if (l.topics[0] === TRANSFER_TOPIC && l.topics.length === 3) {
            db.run('INSERT INTO chain_transfers(tx_hash,log_index,block,ts,token,from_addr,to_addr,amount,standard) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(tx_hash,log_index) DO NOTHING',
              t.hash, li, n, ts, l.address.toLowerCase(), topicAddr(l.topics[1]), topicAddr(l.topics[2]), BigInt(l.data === '0x' ? '0x0' : l.data).toString(), 'erc20');
            transfers++;
          } else if (l.topics[0] === TRANSFER_TOPIC && l.topics.length === 4) {
            db.run('INSERT INTO chain_transfers(tx_hash,log_index,block,ts,token,from_addr,to_addr,amount,standard) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(tx_hash,log_index) DO NOTHING',
              t.hash, li, n, ts, l.address.toLowerCase(), topicAddr(l.topics[1]), topicAddr(l.topics[2]), BigInt(l.topics[3]).toString(), 'erc721');
            transfers++;
          }
          db.run('INSERT INTO chain_events(tx_hash,log_index,block,ts,address,topic0,topic1) VALUES(?,?,?,?,?,?,?) ON CONFLICT(tx_hash,log_index) DO NOTHING', t.hash, li, n, ts, l.address.toLowerCase(), l.topics[0] ?? '', l.topics[1] ?? null);
        }
      });
    }
  }
  db.run(
    `INSERT INTO index_state(chain_id,first_block,last_block,updated_at) VALUES(?,?,?,?)
     ON CONFLICT(chain_id) DO UPDATE SET first_block=CASE WHEN excluded.first_block < index_state.first_block THEN excluded.first_block ELSE index_state.first_block END, last_block=CASE WHEN excluded.last_block > index_state.last_block THEN excluded.last_block ELSE index_state.last_block END, updated_at=excluded.updated_at`,
    chainId, from, from + blocks - 1, new Date().toISOString(),
  );
  return { from, to: from + blocks - 1, blocks, txs, transfers };
}
