import { NET } from '../config'
import { Addr, Card } from '../ui'
import { reactiveAddrUrl } from '../lib/chain'

export default function Limits() {
  return (
    <div className="narrow">
      <h2>What Rugtell can’t do</h2>
      <Card>
        <ol className="limits">
          <li>
            <b>It sells after the first insider sale, not before.</b> The insider’s first sale always lands first. Rugtell gets you out in the seconds
            after, before the later, bigger stages.
          </li>
          <li>
            <b>It only knows the insiders it can see on-chain:</b> the creator, the wallets the creator let skip the snipe tax at launch, and wallets
            those insiders send tokens to. A dev who buys from clean, unconnected wallets can slip past it.
          </li>
          <li>
            <b>It can sell you out when insiders are only taking some profit.</b> That is the trade: out early, sometimes too early.
          </li>
          <li>
            <b>Your floor can block a sale.</b> If the price is already under your floor when the sale runs, Rugtell doesn’t sell and you keep the
            tokens.
          </li>
          <li>
            <b>It sells what you approved, and only what is still in your wallet.</b> Moved your tokens? Then there’s nothing for it to sell.
          </li>
          <li>
            <b>{NET.launchpad} tokens quoted in ETH only.</b> Other launchpads and pools aren’t supported yet.
          </li>
          <li>
            <b>One-shot.</b> After one sale the watch is over. Bought back in? Set a new watch.
          </li>
          <li>
            <b>It depends on Reactive Network.</b> If Reactive stalls, the sale is late or doesn’t happen.
          </li>
          <li>
            <b>Not audited.</b> Hackathon code. Only use what you can afford to lose.
          </li>
        </ol>
      </Card>
      <Card title="Contracts">
        <p className="small">
          Seller on {NET.origin.name}: <Addr a={NET.executor} />
          <br />
          Watcher on {NET.reactive.name}: <Addr a={NET.reactiveContract} href={reactiveAddrUrl(NET.reactiveContract)} />
        </p>
      </Card>
    </div>
  )
}
