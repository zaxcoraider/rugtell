#!/usr/bin/env bash
# Testnet rehearsal: staged rug on Base Sepolia (origin + callback) <-> RugtellReactive on Lasna.
# Usage (run from repo root):
#   ./scripts/rehearsal.sh cost           # estimate Lasna deploy cost, show balances (no txs)
#   ./scripts/rehearsal.sh deploy         # factory + executor + rug stage (Base Sepolia), reactive (Lasna), fund both
#   ./scripts/rehearsal.sh run [SYM]      # one staged rug: launch, insiders buy, you watch, 2 dump stages
#   ./scripts/rehearsal.sh prepare|dump1|dump2|sweep   # manual test with your own browser wallet
#   ./scripts/rehearsal.sh loops          # record Exited loops into deployments/loops.csv + median/p90
#   ./scripts/rehearsal.sh fund 0.3       # top up the reactive contract + pay its debt
#   ./scripts/rehearsal.sh status         # balances + reactive debt
# Testnet only. Reads PRIVATE_KEY from .env and never prints it.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
[ -f .env ] || { echo "Missing .env"; exit 1; }
set -a; . ./.env; set +a
[ -n "${PRIVATE_KEY:-}" ] || { echo "PRIVATE_KEY is empty in .env"; exit 1; }

CAST=~/.foundry/bin/cast
FORGE=~/.foundry/bin/forge
BASE_RPC=${BASE_SEPOLIA_RPC:-https://sepolia.base.org}
LOGS_RPC=${BASE_SEPOLIA_LOGS_RPC:-https://base-sepolia-rpc.publicnode.com}
LASNA=${LASNA_RPC:-https://lasna-rpc.rnk.dev/}
BASE_CHAIN=84532
SYSTEM=0x8888888888888888888888888888888888888888
PROXY=0x476F44b11F5C942c58f4c8E3d0300E5710743585      # Base Sepolia callback proxy
NO_V4=0x000000000000000000000000000000000000dEaD      # rehearsal tokens never graduate
PRICE=1000000                                         # wei per 1e18 tokens (whole supply = 0.001 ETH)
ME=$($CAST wallet address --private-key "$PRIVATE_KEY")
OUT=deployments/testnet/rugtell.env
CSV=deployments/loops.csv

create() { # rpc contract args... → prints deployed address
  local rpc=$1; shift
  $FORGE create --root contracts --rpc-url "$rpc" --private-key "$PRIVATE_KEY" --broadcast "$@" 2>&1 | tee /dev/stderr | awk '/Deployed to:/{print $3}'
}
send() { # rpc to sig args... → prints tx hash
  local rpc=$1; shift
  $CAST send --rpc-url "$rpc" --private-key "$PRIVATE_KEY" --json "$@" | jq -r '.transactionHash'
}
base() { send $BASE_RPC "$@"; }

case "${1:-}" in
  cost)
    BC=$(jq -r .bytecode.object contracts/out/RugtellReactive.sol/RugtellReactive.json)
    ARGS=$($CAST abi-encode "f(uint256,address,address,address)" $BASE_CHAIN $NO_V4 $NO_V4 $NO_V4)
    GAS=$($CAST estimate --from $ME --rpc-url $LASNA --create "${BC}${ARGS#0x}")
    GP=$($CAST gas-price --rpc-url $LASNA)
    echo "RugtellReactive deploy: $GAS gas ≈ $($CAST from-wei $((GAS * GP))) lREACT"
    echo "Base Sepolia ETH: $($CAST balance $ME --ether --rpc-url $BASE_RPC)"
    echo "Lasna lREACT:     $($CAST balance $ME --ether --rpc-url $LASNA)"
    ;;
  deploy)
    FACTORY=$(create $BASE_RPC src/rehearsal/RehearsalPons.sol:RehearsalPonsFactory)
    LN=$($CAST nonce $ME --rpc-url $LASNA)
    PREDICTED=$($CAST compute-address $ME --nonce $LN | awk '{print $NF}')
    echo "Predicted RugtellReactive on Lasna: $PREDICTED (nonce $LN)"
    EXECUTOR=$(create $BASE_RPC src/core/RugtellExecutor.sol:RugtellExecutor --constructor-args $PROXY $PREDICTED $FACTORY $NO_V4 $NO_V4)
    REACTIVE=$(create $LASNA src/core/RugtellReactive.sol:RugtellReactive --constructor-args $BASE_CHAIN $EXECUTOR $FACTORY $NO_V4)
    [ "$(echo $REACTIVE | tr A-F a-f)" = "$(echo $PREDICTED | tr A-F a-f)" ] || { echo "ADDRESS MISMATCH: $REACTIVE vs $PREDICTED"; exit 1; }
    STAGE=$(create $BASE_RPC src/rehearsal/RehearsalPons.sol:RugStage --constructor-args $FACTORY)
    printf "FACTORY=%s\nEXECUTOR=%s\nREACTIVE=%s\nSTAGE=%s\n" $FACTORY $EXECUTOR $REACTIVE $STAGE | tee $OUT
    # NOTE: SYSTEM.depositTo(reactive) did NOT credit the contract on Lasna (2026-11-29, 0.3 lREACT lost).
    # Reactive pulls fees from the contract's OWN balance → plain transfer, then coverDebt().
    echo "fund reactive (transfer):         $(send $LASNA $REACTIVE --value ${RC_FUND:-0.3}ether)"
    echo "fund executor (proxy.depositTo):  $(base $PROXY 'depositTo(address)' $EXECUTOR --value ${CB_FUND:-0.0001}ether)"
    ;;
  run)
    . $OUT
    DEBT=$($CAST call $SYSTEM 'debt(address)(uint256)' $REACTIVE --rpc-url $LASNA | awk '{print $1}')
    [ "$DEBT" = "0" ] || { echo "STOP: reactive debt $DEBT > 0 — Reactive ignores the contract. Fund it + coverDebt first."; exit 1; }
    SYM=${2:-RUG$(date +%H%M)}
    echo "== launch $SYM (creator + 4 snipers exempt) =="
    echo "launch tx  $(base $STAGE 'launch(string,uint256)' $SYM $PRICE)"
    TOKEN=$($CAST call $STAGE 'token()(address)' --rpc-url $BASE_RPC)
    CURVE=$($CAST call $STAGE 'curve()(address)' --rpc-url $BASE_RPC)
    echo "token $TOKEN  curve $CURVE"
    echo "buy tx     $(base $STAGE 'insidersBuy()' --value 0.0003ether)   (insiders take 30%)"
    echo "== you buy 2% and watch with a 1% trigger, floor 90% =="
    echo "user buy   $(base $CURVE 'buy(address)' $ME --value 0.00002ether)"
    echo "approve    $(base $TOKEN 'approve(address,uint256)' $EXECUTOR $($CAST max-uint))"
    echo "watch      $(base $EXECUTOR 'createWatch(address,address,uint16,uint256,address[])' $TOKEN $CURVE 100 $((PRICE * 90 / 100)) '[]')"
    BAL=$($CAST call $TOKEN 'balanceOf(address)(uint256)' $ME --rpc-url $BASE_RPC | awk '{print $1}')
    echo "your tokens: $BAL"
    sleep ${WAIT:-15}   # let Reactive pick up the watch + subscribe to the token
    echo "== stage 1: sniper 1 hops 3% to a fresh wallet; snipers 2+3 sell 0.3% each (0.6% < 1%) =="
    echo "hop tx     $(base $STAGE 'hop(uint256,uint256,uint256)' 1 5 300)"
    echo "stage1 tx  $(base $STAGE 'dumpMany(uint256[],uint256[])' '[2,3]' '[30,30]')"
    sleep ${WAIT:-15}
    NOW=$($CAST call $TOKEN 'balanceOf(address)(uint256)' $ME --rpc-url $BASE_RPC | awk '{print $1}')
    [ "$NOW" = "$BAL" ] && echo "OK: below trigger, still holding" || echo "WARN: balance changed in stage 1 ($NOW)"
    echo "== stage 2: the fresh (tainted) wallet sells 0.5% → total 1.1% ≥ 1% → Rugtell should exit =="
    S2=$(base $STAGE 'dump(uint256,uint256)' 5 50); echo "stage2 tx  $S2"
    for i in $(seq 1 30); do
      NOW=$($CAST call $TOKEN 'balanceOf(address)(uint256)' $ME --rpc-url $BASE_RPC | awk '{print $1}')
      [ "$NOW" = "0" ] && { echo "EXITED after ~${i}s of polling"; break; }
      sleep 1
    done
    [ "$NOW" = "0" ] || echo "FAIL: no exit within 30 s — check '$0 status' and Lasna explorer"
    echo "== stage 3: the big dump (5%) — you are already out =="
    echo "stage3 tx  $(base $STAGE 'dump(uint256,uint256)' 4 500)"
    echo "sweep tx   $(base $STAGE 'sweep()')   (testnet ETH back to you)"
    echo "$SYM,$TOKEN,$CURVE,$S2" >> deployments/testnet/rehearsal-runs.csv
    ;;
  # ── Manual test with YOUR browser wallet: prepare → (you protect in the web app) → dump1 → dump2 → sweep ──
  prepare)
    . $OUT
    SYM=${2:-LIVE$(date +%H%M)}
    echo "launch tx  $(base $STAGE 'launch(string,uint256)' $SYM $PRICE)"
    echo "buy tx     $(base $STAGE 'insidersBuy()' --value 0.0003ether)   (insiders take 30%)"
    TOKEN=$($CAST call $STAGE 'token()(address)' --rpc-url $BASE_RPC)
    CURVE=$($CAST call $STAGE 'curve()(address)' --rpc-url $BASE_RPC)
    printf "TOKEN=%s\nCURVE=%s\n" $TOKEN $CURVE | tee .live-test.env
    echo "→ Paste $TOKEN into the web app (Protect), get test tokens, start watching."
    echo "→ Share link: https://rugtell.vercel.app/#/protect?token=$TOKEN&net=testnet"
    ;;
  dump1)
    . $OUT
    echo "hop tx     $(base $STAGE 'hop(uint256,uint256,uint256)' 1 5 300)   (sniper 1 → fresh wallet, 3%)"
    echo "stage1 tx  $(base $STAGE 'dumpMany(uint256[],uint256[])' '[2,3]' '[30,30]')   (0.6% sold — under a 1% line)"
    ;;
  dump2)
    . $OUT
    echo "stage2 tx  $(base $STAGE 'dump(uint256,uint256)' 5 50)   (fresh wallet sells 0.5% → 1.1% total)"
    ;;
  sweep)
    . $OUT
    echo "sweep tx   $(base $STAGE 'sweep()')"
    ;;
  loops)
    . $OUT
    TO=$($CAST block-number --rpc-url $LOGS_RPC); FROM=${2:-$((TO - 40000))}
    EXITED=$($CAST keccak "Exited(address,address,uint256,uint256,uint8,uint256,bool)")
    [ -f $CSV ] || echo "network,origin_tx,callback_tx,origin_ms,callback_ms,delta_ms" > $CSV
    ms() { # block timestamp in ms (Base Sepolia blocks carry timestampMs)
      local bn; bn=$($CAST receipt $1 blockNumber --rpc-url $BASE_RPC </dev/null)
      local v; v=$($CAST rpc eth_getBlockByNumber $(printf '0x%x' $bn) false --rpc-url $BASE_RPC </dev/null | jq -r '.timestampMs // empty')
      [ -n "$v" ] && printf "%d" $v || echo $(( $($CAST block $bn -f timestamp --rpc-url $BASE_RPC </dev/null) * 1000 )); }
    # Base Sepolia public RPC caps getLogs ranges → walk in 9k-block chunks
    for ((f=FROM; f<=TO; f+=9000)); do t=$((f+8999)); [ $t -gt $TO ] && t=$TO
      $CAST logs --rpc-url $LOGS_RPC --from-block $f --to-block $t --address $EXECUTOR $EXITED --json | jq -r '.[] | "\(.transactionHash) \(.data)"'
    done | while read -r cbtx data; do
      otx=0x${data:194:64}   # data = amountIn | ethOut | reason | triggerTx | viaV4
      grep -q "$cbtx" $CSV && continue
      o=$(ms $otx); c=$(ms $cbtx)
      echo "base-sepolia/lasna:rugtell,$otx,$cbtx,$o,$c,$((c - o))" | tee -a $CSV
    done
    grep rugtell $CSV | cut -d, -f6 | sort -n | awk '{a[NR]=$1} END {
      if (NR==0) {print "no rugtell loops yet"; exit}; m=(NR%2)?a[(NR+1)/2]:(a[NR/2]+a[NR/2+1])/2; p=a[int(NR*0.9+0.999)];
      printf "rugtell loops: median %.0f ms | p90 %.0f ms | max %d ms | n=%d\n", m, p, a[NR], NR }'
    ;;
  fund)
    . $OUT
    echo "fund tx      $(send $LASNA $REACTIVE --value ${2:?amount in lREACT}ether)"
    echo "coverDebt tx $(send $LASNA $REACTIVE 'coverDebt()')"
    ;;
  status)
    . $OUT
    echo "Base Sepolia ETH (you):     $($CAST balance $ME --ether --rpc-url $BASE_RPC)"
    echo "Lasna lREACT (you):         $($CAST balance $ME --ether --rpc-url $LASNA)"
    echo "Reactive contract lREACT:   $($CAST balance $REACTIVE --ether --rpc-url $LASNA)"
    echo "Reactive debt:              $($CAST call $SYSTEM 'debt(address)(uint256)' $REACTIVE --rpc-url $LASNA)"
    echo "Executor callback deposit:  $($CAST from-wei $($CAST call $PROXY 'reserves(address)(uint256)' $EXECUTOR --rpc-url $BASE_RPC | awk '{print $1}')) ETH (held by the callback proxy), debt $($CAST call $PROXY 'debt(address)(uint256)' $EXECUTOR --rpc-url $BASE_RPC)"
    ;;
  *) sed -n '2,9p' "$0" ;;
esac
