#!/usr/bin/env bash
# Measures full-loop latency for the hello-loop pings: origin tx (Base Sepolia) -> Pong callback (Base Sepolia).
# Usage: ./scripts/hello-loop-latency.sh [from_block]
# Appends rows to deployments/loops.csv and prints median / p90 / max (milliseconds).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
. deployments/testnet/hello-loop.env
CAST=~/.foundry/bin/cast
RPC=${BASE_SEPOLIA_RPC:-https://sepolia.base.org}            # receipts (has blockTimestampMs)
LOGS_RPC=${BASE_SEPOLIA_LOGS_RPC:-https://base-sepolia-rpc.publicnode.com}  # getLogs (wider range)
TO=$($CAST block-number --rpc-url $LOGS_RPC)
FROM=${1:-$((TO - 9000))}
POND_TOPIC=$($CAST keccak "Pong(address,uint256,uint256,uint256,uint256)")
CSV=deployments/loops.csv
[ -f $CSV ] || echo "network,origin_tx,callback_tx,origin_ms,callback_ms,delta_ms" > $CSV

$CAST logs --rpc-url $LOGS_RPC --from-block $FROM --to-block $TO --address $CALLBACK $POND_TOPIC --json |
  jq -r '.[] | "\(.transactionHash) \(.data)"' |
  while read -r cbtx data; do
    # data = originBlock(32) | originTx(32) | landedAt(32)
    otx=0x${data:66:64}
    grep -q "$otx" $CSV && continue
    o=$($CAST receipt $otx --rpc-url $RPC --json)
    oms=$(echo "$o" | jq -r '.logs[0].blockTimestampMs // empty')
    [ -z "$oms" ] && oms=$(( $(echo "$o" | jq -r '.logs[0].blockTimestamp' | xargs printf "%d") * 1000 ))
    c=$($CAST receipt $cbtx --rpc-url $RPC --json)
    cbms=$(echo "$c" | jq -r '.logs[-1].blockTimestampMs // empty')
    [ -z "$cbms" ] && cbms=$(( $(echo "$c" | jq -r '.logs[-1].blockTimestamp' | xargs printf "%d") * 1000 ))
    oms=$(printf "%d" $oms); cbms=$(printf "%d" $cbms)
    echo "base-sepolia/lasna,$otx,$cbtx,$oms,$cbms,$((cbms - oms))" >> $CSV
  done

echo "loops recorded: $(($(wc -l < $CSV) - 1))"
tail -n +2 $CSV | cut -d, -f6 | sort -n | awk '{a[NR]=$1} END {
  if (NR==0) exit; m=(NR%2)?a[(NR+1)/2]:(a[NR/2]+a[NR/2+1])/2; p=a[int(NR*0.9+0.999)];
  printf "median %.0f ms | p90 %.0f ms | min %d ms | max %d ms | n=%d\n", m, p, a[1], a[NR], NR }'
