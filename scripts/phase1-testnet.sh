#!/usr/bin/env bash
# Phase 1 — testnet hello loop: Base Sepolia (origin + callback) <-> Reactive Lasna (reactive).
# Usage (run from repo root):
#   ./scripts/phase1-testnet.sh balances       # show balances, no txs
#   ./scripts/phase1-testnet.sh faucet 0.5     # swap 0.5 Base Sepolia ETH -> 50 lREACT (max 5 ETH per tx!)
#   ./scripts/phase1-testnet.sh deploy         # deploy PingOrigin, PingCallback, PingReactive
#   ./scripts/phase1-testnet.sh ping [n]       # send n pings (default 1)
#   ./scripts/phase1-testnet.sh watch <addr>   # ask reactive contract to subscribe to a new origin (dynamic sub test)
# Reads PRIVATE_KEY from .env. Never prints it.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"

[ -f .env ] || { echo "Missing .env (copy .env.example → .env and fill PRIVATE_KEY)"; exit 1; }
set -a; . ./.env; set +a
[ -n "${PRIVATE_KEY:-}" ] || { echo "PRIVATE_KEY is empty in .env"; exit 1; }

CAST=~/.foundry/bin/cast
FORGE=~/.foundry/bin/forge
BASE_RPC=${BASE_SEPOLIA_RPC:-https://sepolia.base.org}
LASNA=${LASNA_RPC:-https://lasna-rpc.rnk.dev/}
BASE_CHAIN=84532
PROXY=0x476F44b11F5C942c58f4c8E3d0300E5710743585          # Base Sepolia callback proxy
FAUCET=0x2afaFD298b23b62760711756088F75B7409f5967         # Base Sepolia -> lREACT faucet (1 ETH = 100 lREACT)
ME=$($CAST wallet address --private-key "$PRIVATE_KEY")
OUT=deployments/testnet/phase1.env
mkdir -p deployments

create() { # rpc contract args... ; prints deployed address
  local rpc=$1; shift
  $FORGE create --root contracts --rpc-url "$rpc" --private-key "$PRIVATE_KEY" --broadcast "$@" 2>&1 | tee /dev/stderr | awk '/Deployed to:/{print $3}'
}

case "${1:-}" in
  balances)
    echo "wallet: $ME"
    echo "Base Sepolia ETH: $($CAST balance $ME --ether --rpc-url $BASE_RPC)"
    echo "Lasna lREACT:     $($CAST balance $ME --ether --rpc-url $LASNA)"
    ;;
  faucet)
    AMT=${2:-0.5}
    awk "BEGIN{exit !($AMT <= 5)}" || { echo "Refusing: max 5 ETH per faucet tx (more is lost)"; exit 1; }
    $CAST send $FAUCET "request(address)" $ME --value ${AMT}ether --rpc-url $BASE_RPC --private-key "$PRIVATE_KEY"
    ;;
  deploy)
    ORIGIN=$(create $BASE_RPC src/ping/PingOrigin.sol:PingOrigin)
    LN=$($CAST nonce $ME --rpc-url $LASNA)
    PREDICTED=$($CAST compute-address $ME --nonce $LN | awk '{print $NF}')
    echo "Predicted PingReactive on Lasna: $PREDICTED (nonce $LN)"
    CALLBACK=$(create $BASE_RPC src/ping/PingCallback.sol:PingCallback --value ${CB_FUND:-0.001}ether --constructor-args $PROXY $PREDICTED)
    REACTIVE=$(create $LASNA src/ping/PingReactive.sol:PingReactive --value ${RC_FUND:-0.5}ether --constructor-args $BASE_CHAIN $ORIGIN $BASE_CHAIN $CALLBACK)
    [ "$(echo $REACTIVE | tr A-F a-f)" = "$(echo $PREDICTED | tr A-F a-f)" ] || { echo "ADDRESS MISMATCH: $REACTIVE vs $PREDICTED"; exit 1; }
    printf "ORIGIN=%s\nCALLBACK=%s\nREACTIVE=%s\n" $ORIGIN $CALLBACK $REACTIVE | tee $OUT
    ;;
  ping)
    . $OUT
    for i in $(seq 1 ${2:-1}); do
      $CAST send $ORIGIN "ping()" --rpc-url $BASE_RPC --private-key "$PRIVATE_KEY" --json | jq -r '"ping tx \(.transactionHash) block \(.blockNumber)"'
      sleep 3
    done
    ;;
  watch)
    . $OUT
    $CAST send $ORIGIN "watch(address)" ${2:?target address} --rpc-url $BASE_RPC --private-key "$PRIVATE_KEY"
    ;;
  *) sed -n '2,9p' "$0" ;;
esac
