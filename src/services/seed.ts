/** Loads the SYNTHETIC fixture chain into the local index, verifies fixture sources by real recompilation, adds labelled sample intel. */
import type { Ctx } from '../ctx.ts';
import { FakeChain, buildFixture } from '../chain/fakechain.ts';
import { indexRange } from '../chain/indexer.ts';
import { submitSource } from './contract.ts';
import { createIntel } from './intel.ts';

export const SYNTH_SOURCE = 'ChainWatch synthetic sample feed (not a real source)';

export async function seedFixture(c: Ctx): Promise<{ indexed: number; sources: number; intel: number }> {
  const fx = (c.rpc as unknown as { transportData?: () => FakeChain }).transportData?.()?.data ?? buildFixture();
  const head = await c.rpc.blockNumber();
  const done = c.db.get<{ last_block: number }>('SELECT last_block FROM index_state WHERE chain_id=?', c.cfg.chainId);
  let indexed = 0;
  if (!done || done.last_block < head) indexed = (await indexRange(c.db, c.rpc, c.cfg.chainId, done ? done.last_block + 1 : 0, head)).blocks;
  let sources = 0;
  for (const [addr, s] of Object.entries(fx.sources)) {
    if (c.db.get('SELECT 1 FROM sources WHERE address=?', addr)) continue;
    await submitSource(c, addr, s.source, { userId: null, origin: 'fixture-synthetic', fileName: s.file });
    sources++;
  }
  let intel = 0;
  if (!c.db.get('SELECT 1 FROM intel_records LIMIT 1')) {
    const C = fx.contracts;
    const base = { source_name: SYNTH_SOURCE, source_url: '', evidence_url: '', evidence_note: 'Synthetic fixture record created for demonstration. No real-world event or source exists.', data_class: 'sample-synthetic', as_of: '2026-11-01' };
    const sys = { id: null, label: 'system:seed' };
    const mk = (r: Record<string, unknown>, status?: string): void => {
      const { id } = createIntel(c, { ...base, ...r }, sys, 'approved');
      if (status) c.db.run('UPDATE intel_records SET status=? WHERE id=?', status, id);
      intel++;
    };
    mk({ rtype: 'reported-scam-contract', subject: C.open.address, title: 'SYNTHETIC SAMPLE: source reports unrestricted minting', summary: 'SYNTHETIC SAMPLE. A fictional source states that this contract lets any caller mint tokens and that holders reported dilution. Not a real report.', confidence: 'medium', status: 'active' });
    mk({ rtype: 'reported-malicious-address', subject: C.mint.address, title: 'SYNTHETIC SAMPLE: disputed report about owner minting', summary: 'SYNTHETIC SAMPLE. A fictional source states that the owner minted tokens to itself. The project disputes this and says the mint was a scheduled reward. Disputed, shown for transparency.', confidence: 'low', status: 'disputed' });
    mk({ rtype: 'reported-scam-contract', subject: C.proxy.address, title: 'SYNTHETIC SAMPLE: retracted report', summary: 'SYNTHETIC SAMPLE. A fictional source retracted an earlier statement about this proxy after finding a data error.', confidence: 'medium', status: 'retracted' });
    mk({ rtype: 'phishing-domain', subject: 'chainwatch-sample-phish.example', title: 'SYNTHETIC SAMPLE: look-alike domain report', summary: 'SYNTHETIC SAMPLE. A fictional feed lists this reserved example domain as imitating a wallet site. Reserved .example domains cannot be registered.', confidence: 'high', status: 'active' });
    mk({ rtype: 'known-exploit', subject: C.vault.address, title: 'SYNTHETIC SAMPLE: re-entrancy exploit pattern reported', summary: 'SYNTHETIC SAMPLE. A fictional write-up describes a re-entrancy shaped withdraw in a vault contract of this form. Illustrative only.', confidence: 'low', status: 'active' });
    mk({ rtype: 'vulnerability-pattern', subject: 'unchecked-low-level-call', title: 'SYNTHETIC SAMPLE: pattern entry', summary: 'SYNTHETIC SAMPLE. Pattern catalogue entry used to demonstrate pattern-type records.', confidence: 'high', status: 'active' });
    createIntel(c, { ...base, rtype: 'reported-malicious-address', subject: C.hub.address, title: 'SYNTHETIC SAMPLE: pending moderation', summary: 'SYNTHETIC SAMPLE awaiting moderator review; not visible publicly.', confidence: 'low' }, sys, 'pending');
    intel++;
  }
  return { indexed, sources, intel };
}
