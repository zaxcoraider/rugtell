#!/usr/bin/env bash
# Verify one Rugtell exit loop from public chain data. Read-only: no keys, no txs.
#   scripts/verify-loop.sh <callback tx hash on Base Sepolia>
# Checks: the sale came through Reactive's callback proxy, hit RugtellExecutor, emitted Exited,
# and names the insider sale that triggered it. Prints the gap between the two blocks.
set -euo pipefail

CAST=${CAST:-$HOME/.foundry/bin/cast}
RPC=${BASE_RPC:-https://sepolia.base.org}
PROXY=0x476F44b11F5C942c58f4c8E3d0300E5710743585     # Reactive callback proxy, Base Sepolia
EXECUTOR=0xf4ed35868BDCb976E463ef5E103a13827Cbd1253  # RugtellExecutor
TX=${1:?usage: scripts/verify-loop.sh <callback tx hash>}

lc() { tr '[:upper:]' '[:lower:]'; }
ok() { printf '  \033[32m✔\033[0m %s\n' "$*"; }
bad() { printf '  \033[31m✘\033[0m %s\n' "$*"; exit 1; }

TOPIC=$($CAST keccak 'Exited(address,address,uint256,uint256,uint8,uint256,bool)')
RCPT=$($CAST receipt "$TX" --json --rpc-url "$RPC")
TO=$(jq -r .to <<<"$RCPT" | lc)
STATUS=$(jq -r .status <<<"$RCPT")
BLOCK=$(jq -r .blockNumber <<<"$RCPT")

echo "Callback tx $TX"
[ "$STATUS" = "0x1" ] && ok "succeeded" || bad "tx failed"
[ "$TO" = "$(lc <<<$PROXY)" ] && ok "sent by Reactive Network through the callback proxy $PROXY" || bad "not sent to the callback proxy (to=$TO)"

LOGS=$(jq -c --arg t "$TOPIC" --arg e "$(lc <<<$EXECUTOR)" \
  '[.logs[] | select((.address|ascii_downcase)==$e and .topics[0]==$t)]' <<<"$RCPT")
N=$(jq length <<<"$LOGS")
[ "$N" -gt 0 ] && ok "RugtellExecutor emitted $N Exited event(s)" || bad "no Exited event from RugtellExecutor"

TRIGGER=""
for i in $(seq 0 $((N - 1))); do
  L=$(jq -c ".[$i]" <<<"$LOGS")
  USER=$($CAST parse-bytes32-address "$(jq -r '.topics[1]' <<<"$L")")
  TOKEN=$($CAST parse-bytes32-address "$(jq -r '.topics[2]' <<<"$L")")
  read -r IN OUT REASON TRIG V4 < <($CAST decode-abi --input 'f(uint256,uint256,uint8,uint256,bool)' "$(jq -r .data <<<"$L")" | sed 's/ \[.*\]//' | tr '\n' ' '; echo)
  TRIGGER=$($CAST to-hex "$TRIG" | sed 's/^0x//' | awk '{printf "0x%064s\n", $0}' | tr ' ' 0)
  echo "    holder $USER sold $($CAST from-wei "$IN") of token $TOKEN for $($CAST from-wei "$OUT") ETH (reason $REASON, V4: $V4)"
done

T2=$($CAST block "$BLOCK" -f timestamp --rpc-url "$RPC")
if [ -n "$TRIGGER" ] && T=$($CAST receipt "$TRIGGER" --json --rpc-url "$RPC" 2>/dev/null); then
  B1=$(jq -r .blockNumber <<<"$T")
  T1=$($CAST block "$B1" -f timestamp --rpc-url "$RPC")
  ok "triggered by insider sale $TRIGGER"
  echo "    insider sale block $(($B1)) → holder sale block $(($BLOCK)): $(( $(($BLOCK)) - $(($B1)) )) blocks, $(( $(($T2)) - $(($T1)) )) s by second timestamps"
  echo "    (millisecond gaps for every run are in deployments/loops.csv)"
else
  echo "    trigger tx: $TRIGGER (not found on this RPC)"
fi
