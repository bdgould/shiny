.DEFAULT_GOAL := help

NODE_MAJOR := $(shell node -p 'process.versions.node.split(".")[0]' 2>/dev/null)
REQUIRED_NODE := $(shell sed 's/^v//' .nvmrc)

# Packaged app used by `make e2e-packaged`; override for other platforms.
PACKAGED_EXECUTABLE ?= dist/mac-arm64/Shiny.app/Contents/MacOS/Shiny

.PHONY: help check-node install ci-install run dev build package \
	lint lint-fix format format-check type-check check \
	test coverage e2e e2e-packaged ci clean distclean

##@ General

help: ## Show this help
	@awk 'BEGIN {FS = ":.*##"; printf "\nUsage:\n  make \033[36m<target>\033[0m\n"} \
		/^[a-zA-Z0-9_-]+:.*?##/ { printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2 } \
		/^##@/ { printf "\n\033[1m%s\033[0m\n", substr($$0, 5) }' $(MAKEFILE_LIST)

check-node: ## Fail unless the active Node matches .nvmrc
	@if [ "$(NODE_MAJOR)" != "$(REQUIRED_NODE)" ]; then \
		echo "Node $(REQUIRED_NODE) required, found $(or $(NODE_MAJOR),none). Run 'nvm use'."; exit 1; \
	fi

install: check-node ## Install dependencies (npm install)
	npm install

ci-install: check-node ## Clean install from the lockfile (npm ci)
	npm ci

##@ Development

run: ## Start Vite, tsc watch and Electron
	npm run dev

dev: run ## Alias for run

build: lint test ## Lint, test, then build all packages
	npm run build

package: check-node ## Build all packages and an unpacked app in dist/
	npm run build
	npx electron-builder --dir

##@ Quality

lint: ## Run ESLint
	npm run lint

lint-fix: ## Run ESLint with --fix
	npm run lint:fix

format: ## Format with Prettier
	npm run format

format-check: ## Check formatting with Prettier
	npm run format:check

type-check: ## Type-check main, preload, renderer and e2e
	npm run type-check

check: format-check lint type-check ## Format check, lint and type-check (no tests)

##@ Testing

test: ## Run unit tests for all packages
	npm run test

coverage: ## Run unit tests with coverage floors
	npm run test:coverage

e2e: ## Run the Playwright e2e suite against the dev build
	npm run test:e2e

e2e-packaged: package ## Run e2e against the packaged app (PACKAGED_EXECUTABLE=...)
	SHINY_E2E_EXECUTABLE=$(PACKAGED_EXECUTABLE) npm run test:e2e

ci: check coverage e2e ## Run what the pull-request workflow runs

##@ Cleanup

clean: ## Remove build output
	npm run clean

distclean: clean ## Remove build output, node_modules and test results
	rm -rf node_modules packages/*/node_modules test-results
