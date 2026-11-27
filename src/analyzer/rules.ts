import type { RuleMeta } from './types.ts';

export const RULESET_VERSION = 'cw-rules/1.0.0';

/**
 * Rule catalogue. Descriptions are original ChainWatch text. Taxonomy tags name public classification
 * schemes (SWC ids, OWASP SC names) for orientation only; their descriptive text is not copied.
 */
export const RULES: Record<string, RuleMeta> = {
  'CW-VUL-REENT': {
    id: 'CW-VUL-REENT',
    title: 'State is updated after an external value transfer (re-entrancy shape)',
    severity: 'high',
    confidence: 'medium',
    category: 'vulnerability',
    explanation:
      'The function sends value to another address and only afterwards changes the contract\'s own records. If the receiver is a contract, it can call back in before the records change and repeat the action, for example withdrawing the same balance twice.',
    falsePositive:
      'Not a proof of exploitability. A safe pattern can still match if a lock is implemented in a way the rule does not recognise, if the later write is unrelated to the amount sent, or if the receiver is a fixed trusted address.',
    taxonomy: ['SWC-107', 'OWASP-SC reentrancy'],
    explainer: 'reentrancy',
  },
  'CW-VUL-UNCHECKED-CALL': {
    id: 'CW-VUL-UNCHECKED-CALL',
    title: 'Result of a low-level call is not checked',
    severity: 'medium',
    confidence: 'high',
    category: 'vulnerability',
    explanation:
      'A low-level call, send or delegatecall can fail without stopping the transaction. When the returned success flag is ignored, the contract carries on as if the payment or action had worked.',
    falsePositive:
      'Some code deliberately ignores failure (best-effort notifications). Check whether later logic depends on the call having worked.',
    taxonomy: ['SWC-104', 'OWASP-SC unchecked external calls'],
    explainer: 'unchecked-calls',
  },
  'CW-VUL-TXORIGIN': {
    id: 'CW-VUL-TXORIGIN',
    title: 'Authorisation uses tx.origin',
    severity: 'high',
    confidence: 'high',
    category: 'vulnerability',
    explanation:
      'tx.origin is the wallet that started the whole transaction, not the contract that is calling. A malicious contract can trick the owner into calling it and then act with the owner\'s identity.',
    falsePositive:
      'tx.origin == msg.sender used only to block contract callers is a different (still debated) pattern; the rule only flags comparisons against stored identities. Review the condition.',
    taxonomy: ['SWC-115'],
    explainer: 'tx-origin',
  },
  'CW-VUL-DELEGATECALL-USER': {
    id: 'CW-VUL-DELEGATECALL-USER',
    title: 'Delegatecall to an address supplied by the caller',
    severity: 'critical',
    confidence: 'high',
    category: 'vulnerability',
    explanation:
      'delegatecall runs another contract\'s code with this contract\'s storage and balance. If the target address comes from the caller of an unrestricted function, anyone can run code of their choosing in this contract, including code that changes the owner or sends funds out.',
    falsePositive:
      'If the parameter is validated against an allow-list inside the function body, the rule may over-report. The rule does not check for allow-lists on the address.',
    taxonomy: ['SWC-112'],
    explainer: 'delegatecall',
  },
  'CW-VUL-SELFDESTRUCT-OPEN': {
    id: 'CW-VUL-SELFDESTRUCT-OPEN',
    title: 'Self-destruct is reachable without an access check',
    severity: 'critical',
    confidence: 'high',
    category: 'vulnerability',
    explanation:
      'selfdestruct ends the contract and sends its balance to a chosen address. When any caller can trigger it, anyone can remove the contract or move its balance.',
    falsePositive:
      'Since protocol changes (EIP-6780) selfdestruct no longer deletes code on mainnet except in the creation transaction, but the balance transfer still happens. Behaviour depends on the network and fork.',
    taxonomy: ['SWC-106'],
    explainer: 'selfdestruct',
  },
  'CW-VUL-INIT-OPEN': {
    id: 'CW-VUL-INIT-OPEN',
    title: 'Initialiser can be called by anyone and is not guarded against re-use',
    severity: 'high',
    confidence: 'medium',
    category: 'vulnerability',
    explanation:
      'Upgradeable contracts use an initialize function instead of a constructor. If it has no guard, anyone can call it, set themselves as owner, and may be able to call it again later.',
    falsePositive:
      'The guard may live in a base contract that is not part of the submitted source, or the function may be unreachable through a proxy by design.',
    taxonomy: ['SWC-118 (related)', 'OWASP-SC access control'],
    explainer: 'initializers',
  },
  'CW-VUL-OVERFLOW-LEGACY': {
    id: 'CW-VUL-OVERFLOW-LEGACY',
    title: 'Arithmetic without overflow checks on a pre-0.8 compiler',
    severity: 'medium',
    confidence: 'low',
    category: 'vulnerability',
    explanation:
      'Before Solidity 0.8, integer arithmetic wrapped around silently. Without a checked-math library, a balance or counter could be pushed past its limit and wrap to a very different number.',
    falsePositive:
      'Reported when the pragma limits the compiler below 0.8 and no checked-math library is used. Manual range checks (require statements) can make individual operations safe; the rule does not evaluate them.',
    taxonomy: ['SWC-101'],
    explainer: 'overflow',
  },
  'CW-ACC-OWNER-OPEN': {
    id: 'CW-ACC-OWNER-OPEN',
    title: 'Ownership can be reassigned by anyone',
    severity: 'critical',
    confidence: 'high',
    category: 'access-control',
    explanation:
      'A function that changes the owner/admin variable has no access check, so any caller can make themselves the owner and then use every owner-only power.',
    falsePositive:
      'Access may be enforced by a mechanism the rule does not recognise (for example an inherited internal check named unusually).',
    taxonomy: ['SWC-105/124 (related)', 'OWASP-SC access control'],
    explainer: 'access-control',
  },
  'CW-ACC-MINT-OPEN': {
    id: 'CW-ACC-MINT-OPEN',
    title: 'New supply can be minted by anyone',
    severity: 'critical',
    confidence: 'high',
    category: 'access-control',
    explanation:
      'A mint function that increases supply or balances has no access check, so any caller can create tokens and dilute or drain value from holders.',
    falsePositive:
      'Test or faucet tokens are meant to be open. Open minting is only a concern when the token is supposed to have a controlled supply.',
    taxonomy: ['OWASP-SC access control'],
    explainer: 'minting',
  },
  'CW-ACC-UPGRADE-OPEN': {
    id: 'CW-ACC-UPGRADE-OPEN',
    title: 'Implementation can be replaced by anyone',
    severity: 'critical',
    confidence: 'high',
    category: 'access-control',
    explanation:
      'The upgrade entry point has no access check. Whoever calls it can point the contract at code they control.',
    falsePositive: 'Access may be enforced inside an internal hook that the rule does not recognise.',
    taxonomy: ['OWASP-SC access control'],
    explainer: 'upgradeability',
  },
  'CW-ACC-ADMIN-OPEN': {
    id: 'CW-ACC-ADMIN-OPEN',
    title: 'An administrative control is callable by anyone',
    severity: 'high',
    confidence: 'medium',
    category: 'access-control',
    explanation:
      'A function that looks administrative (pause, blocklist, fee or trading control) has no access check, so any caller may change how the contract behaves for everyone.',
    falsePositive: 'The function name may merely resemble an admin control; read the body to see what it changes.',
    taxonomy: ['OWASP-SC access control'],
    explainer: 'access-control',
  },
  'CW-PRIV-MINT': {
    id: 'CW-PRIV-MINT',
    title: 'A privileged account can mint new supply',
    severity: 'medium',
    confidence: 'high',
    category: 'privilege',
    explanation:
      'The contract lets a privileged account create new tokens. That is normal for some designs (stablecoins, reward tokens) but means supply is not fixed and holders rely on whoever controls that account.',
    falsePositive:
      'Many legitimate tokens have controlled minting. Whether it is a concern depends on who holds the role and what limits exist (caps, timelocks, multisig).',
    taxonomy: ['OWASP-SC access control (privilege)'],
    explainer: 'minting',
  },
  'CW-PRIV-PAUSE': {
    id: 'CW-PRIV-PAUSE',
    title: 'A privileged account can pause the contract',
    severity: 'low',
    confidence: 'high',
    category: 'privilege',
    explanation:
      'A privileged account can switch transfers or other actions off and on. This is a common safety feature and also a way to freeze holders.',
    falsePositive: 'Pause switches are often a deliberate emergency control. Check who holds the role.',
    taxonomy: ['OWASP-SC access control (privilege)'],
    explainer: 'pause',
  },
  'CW-PRIV-BLACKLIST': {
    id: 'CW-PRIV-BLACKLIST',
    title: 'A privileged account can block addresses from transferring',
    severity: 'medium',
    confidence: 'high',
    category: 'privilege',
    explanation:
      'The contract keeps a block list and a privileged account can add addresses to it. Blocked holders may be unable to move or sell their tokens.',
    falsePositive:
      'Regulated stablecoins and compliance-focused tokens use block lists on purpose. The concern is an unannounced, unchecked block list on an ordinary token.',
    taxonomy: ['OWASP-SC access control (privilege)'],
    explainer: 'blacklist',
  },
  'CW-PRIV-UPGRADE': {
    id: 'CW-PRIV-UPGRADE',
    title: 'Contract logic can be replaced by a privileged account',
    severity: 'medium',
    confidence: 'high',
    category: 'privilege',
    explanation:
      'This contract forwards calls to an implementation that a privileged account can change. The behaviour you see today can be swapped for different behaviour later.',
    falsePositive:
      'Upgradeable design is common and can be well governed (timelock, multisig). The finding states capability, not misuse.',
    taxonomy: ['OWASP-SC proxy/upgrade risk'],
    explainer: 'upgradeability',
  },
  'CW-PRIV-FEE-UNCAPPED': {
    id: 'CW-PRIV-FEE-UNCAPPED',
    title: 'A privileged account can set a fee or tax without an upper limit',
    severity: 'medium',
    confidence: 'medium',
    category: 'privilege',
    explanation:
      'A fee or tax setter stores the new value without checking it against a maximum. A very high value could make selling or transferring cost nearly everything.',
    falsePositive:
      'A cap may be enforced elsewhere (inside the fee calculation, or in a modifier). The rule looks for a comparison on the new value inside the setter only.',
    taxonomy: ['OWASP-SC access control (privilege)'],
    explainer: 'fees',
  },
  'CW-PRIV-LIQUIDITY': {
    id: 'CW-PRIV-LIQUIDITY',
    title: 'A privileged account controls trading or liquidity-related settings',
    severity: 'medium',
    confidence: 'medium',
    category: 'privilege',
    explanation:
      'Functions such as enabling trading, setting transaction limits or touching liquidity pools are restricted to a privileged account. Such controls can change who is able to buy or sell and when.',
    falsePositive:
      'Launch controls are common for new tokens. The names are matched heuristically, so some matches may be unrelated to liquidity.',
    taxonomy: ['OWASP-SC access control (privilege)'],
    explainer: 'liquidity',
  },
  'CW-PRIV-SELFDESTRUCT': {
    id: 'CW-PRIV-SELFDESTRUCT',
    title: 'A privileged account can self-destruct the contract',
    severity: 'medium',
    confidence: 'high',
    category: 'privilege',
    explanation:
      'The contract contains a self-destruct that a privileged account can trigger, which ends the contract and moves its balance.',
    falsePositive:
      'After EIP-6780 selfdestruct only moves the balance (it does not remove code) unless run in the creation transaction.',
    taxonomy: ['SWC-106 (privileged)'],
    explainer: 'selfdestruct',
  },
};

export const ruleIds = (): string[] => Object.keys(RULES);
