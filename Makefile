# Rugtell — common tasks. Run from the repo root. `make help` lists everything.
FORGE := $(HOME)/.foundry/bin/forge

.PHONY: help verify web-deploy build test fork-test fmt fmt-check coverage gas clean \
        web-install web-dev web-build \
        rehearsal-cost rehearsal-deploy rehearsal-run rehearsal-loops rehearsal-status rehearsal-fund \
        hello-balances hello-faucet hello-deploy hello-ping hello-latency

help:              ## Show this help
	@grep -E '^[a-zA-Z0-9_-]+:.*##' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-18s %s\n", $$1, $$2}'

# ── Contracts (Foundry) ─────────────────────────────────────────────────────────
build:             ## Compile contracts
	cd contracts && $(FORGE) build
test:              ## Unit + fuzz + end-to-end loop tests (offline)
	cd contracts && $(FORGE) test -vv --no-match-path "test/fork/*"
fork-test:         ## Tests against a live Robinhood Chain mainnet fork (no real funds)
	cd contracts && $(FORGE) test -vv --match-path "test/fork/*"
fmt:               ## Format Solidity
	cd contracts && $(FORGE) fmt
fmt-check:         ## Check formatting (CI)
	cd contracts && $(FORGE) fmt --check
coverage:          ## Test coverage report
	cd contracts && $(FORGE) coverage --report summary
gas:               ## Gas report
	cd contracts && $(FORGE) test --gas-report
clean:             ## Remove build artifacts
	cd contracts && $(FORGE) clean

# ── Web app ─────────────────────────────────────────────────────────────────────
web-install:       ## Install web dependencies
	cd web && npm ci
web-dev:           ## Run the web app locally (http://localhost:5173)
	cd web && npm run dev
web-build:         ## Type-check and build the web app into web/dist
	cd web && npm run build

# ── Testnet rehearsal: staged rug on Base Sepolia ↔ Reactive Lasna ──────────────
rehearsal-cost:    ## Estimate the Lasna deploy cost and show balances (no txs)
	./scripts/rehearsal.sh cost
rehearsal-deploy:  ## Deploy launchpad stand-in + executor + reactive, fund both
	./scripts/rehearsal.sh deploy
rehearsal-run:     ## One staged rug end to end (make rehearsal-run SYM=RUG1)
	./scripts/rehearsal.sh run $(SYM)
rehearsal-loops:   ## Record exit loops into deployments/loops.csv + median/p90
	./scripts/rehearsal.sh loops
web-deploy:        ## Manual Vercel deploy (pushes to main also redeploy rugtell.vercel.app)
	cd web && vercel deploy --prod --yes
verify:            ## Check one exit loop from public chain data (make verify TX=0x…, read-only)
	./scripts/verify-loop.sh $(TX)
rehearsal-status:  ## Balances + reactive debt
	./scripts/rehearsal.sh status
rehearsal-fund:    ## Top up the reactive contract and pay its debt (make rehearsal-fund AMT=0.3)
	./scripts/rehearsal.sh fund $(AMT)

# ── Hello loop: the first event → react → callback proof ────────────────────────
hello-balances:    ## Show deployer balances
	./scripts/hello-loop.sh balances
hello-faucet:      ## Swap AMT Base Sepolia ETH → lREACT (make hello-faucet AMT=0.01)
	./scripts/hello-loop.sh faucet $(AMT)
hello-deploy:      ## Deploy the ping contracts
	./scripts/hello-loop.sh deploy
hello-ping:        ## Send N pings (make hello-ping N=10)
	./scripts/hello-loop.sh ping $(N)
hello-latency:     ## Record ping loops + median/p90
	./scripts/hello-loop-latency.sh
