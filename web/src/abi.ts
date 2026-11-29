import { parseAbi, parseAbiItem } from 'viem'

export const executorAbi = parseAbi([
  'function createWatch(address token, address curve, uint16 triggerBps, uint256 minOutPerToken, address[] extraInsiders)',
  'function cancelWatch(address token)',
  'function watches(address user, address token) view returns (bool active, uint16 triggerBps, uint256 minOutPerToken)',
  'function curveOf(address token) view returns (address)',
])

export const reactiveAbi = parseAbi([
  'function tokens(address token) view returns (address curve, address creator, bool subscribed, bool creatorDumped, uint16 insiderCount, uint16 activeWatchers, uint256 insiderSold, uint256 lastTriggerTx)',
  'function insidersOf(address token) view returns (address[])',
])

export const curveAbi = parseAbi([
  'function token() view returns (address)',
  'function factory() view returns (address)',
  'function deployer() view returns (address)',
  'function graduated() view returns (bool)',
  'function isNativeQuote() view returns (bool)',
  'function price() view returns (uint256)', // rehearsal curve only
  'function buy(address recipient) payable returns (uint256)', // rehearsal curve only (testnet "get test tokens")
  'function getReserves() view returns (uint256 quoteReserve, uint256 tokenReserve)', // Pons V2 curve (verified 2026-11-29)
])

export const erc20Abi = parseAbi([
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function balanceOf(address) view returns (uint256)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 amount) returns (bool)',
])

// Events. Pons V2 topic0s are fixed hashes (verified on-chain); the event names are ours.
export const TOKEN_LAUNCHED_TOPIC = '0x8d4aad4953d0ca700d468f3753aa14432d1b35b43ec6409f051fb6aa43a89607'
export const SNIPE_EXEMPT_TOPIC = '0xe4b7e48fbd47c2f602bacadee76ad33b16542ddb4997cfc0de04c311adcfa8c7'

export const ev = {
  watchCreated: parseAbiItem(
    'event WatchCreated(address indexed token, address indexed user, address curve, uint16 triggerBps, uint256 minOutPerToken)',
  ),
  watchCancelled: parseAbiItem('event WatchCancelled(address indexed token, address indexed user)'),
  exited: parseAbiItem(
    'event Exited(address indexed user, address indexed token, uint256 amountIn, uint256 ethOut, uint8 reason, uint256 triggerTx, bool viaV4)',
  ),
  exitFailed: parseAbiItem('event ExitFailed(address indexed user, address indexed token, bytes err)'),
  exitSkipped: parseAbiItem('event ExitSkipped(address indexed user, address indexed token, string why)'),
}
