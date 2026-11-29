# Rugtell — common tasks. Run from the repo root.
FORGE := $(HOME)/.foundry/bin/forge

.PHONY: help build test fork-test fmt fmt-check clean coverage gas \
        p1-balances p1-faucet p1-deploy p1-ping p3-cost p3-deploy p3-run p3-loops p3-status

help:            ## Show this help
	@grep -E '^[a-zA-Z0-9_-]+:.*##' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-14s %s\n", $$1, $$2}'

build:           ## Compile contracts
	cd contracts && $(FORGE) build
test:            ## Run unit + fuzz tests (offline)
	cd contracts && $(FORGE) test -vv --no-match-path "test/fork/*"
fork-test:       ## Run fork tests against live Robinhood mainnet (no real funds)
	cd contracts && $(FORGE) test -vv --match-path "test/fork/*"
fmt:             ## Format Solidity
	cd contracts && $(FORGE) fmt
fmt-check:       ## Check formatting (CI)
	cd contracts && $(FORGE) fmt --check
coverage:        ## Test coverage report
	cd contracts && $(FORGE) coverage --report summary
gas:             ## Gas report
	cd contracts && $(FORGE) test --gas-report
clean:           ## Remove build artifacts
	cd contracts && $(FORGE) clean

# ── Phase 1: testnet hello loop (Base Sepolia <-> Lasna) ──
p1-balances:     ## Show deployer balances
	./scripts/phase1-testnet.sh balances
p1-faucet:       ## Swap AMT Base Sepolia ETH -> lREACT (make p1-faucet AMT=0.5)
	./scripts/phase1-testnet.sh faucet $(AMT)
p1-deploy:       ## Deploy ping contracts
	./scripts/phase1-testnet.sh deploy
p1-ping:         ## Send N pings (make p1-ping N=10)
	./scripts/phase1-testnet.sh ping $(N)

# ── Phase 3: testnet rehearsal (staged rug, Base Sepolia <-> Lasna) ──
p3-cost:         ## Estimate Lasna deploy cost + balances
	./scripts/phase3-testnet.sh cost
p3-deploy:       ## Deploy rehearsal kit + executor + reactive, fund both
	./scripts/phase3-testnet.sh deploy
p3-run:          ## One staged rug (make p3-run SYM=RUG1)
	./scripts/phase3-testnet.sh run $(SYM)
p3-loops:        ## Record exit loops + median/p90
	./scripts/phase3-testnet.sh loops
p3-status:       ## Balances + debts
	./scripts/phase3-testnet.sh status

# ── Web app ──
web-dev:         ## Run the web app locally (http://localhost:5173)
	cd web && npm run dev
web-build:       ## Build the web app into web/dist
	cd web && npm run build
