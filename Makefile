# Run PatchAI from the repository root. `make` lists the targets.
# The chat needs two processes: `make agent` and `make web`.
# `make dev` starts both.

.DEFAULT_GOAL := help

ifeq ($(OS),Windows_NT)
  PYTHON := .venv/Scripts/python.exe
else
  PYTHON := .venv/bin/python
endif

EXTRAS := dev,pdf,pptx,md,docx,search

.PHONY: help install agent web dev test typecheck check capture docker

help:
	@echo agent      Start the agent at http://127.0.0.1:8765
	@echo web        Start the chat at http://localhost:3000
	@echo dev        Start the agent and the chat together
	@echo install    Create the virtualenv and install Python and Node packages
	@echo test       Run the Python tests
	@echo typecheck  Typecheck the web app
	@echo check      Run the tests and the typecheck
	@echo capture    Refresh the README pictures while both servers are running
	@echo docker     Build and start the chat in Docker

install:
ifeq ($(OS),Windows_NT)
	if not exist .venv python -m venv .venv
else
	test -d .venv || python -m venv .venv
endif
	$(PYTHON) -m pip install -e ".[$(EXTRAS)]"
	cd web && npm install

agent:
	$(PYTHON) -m patchai

web:
	cd web && npm run dev

dev:
	$(MAKE) -j2 --no-print-directory agent web

test:
	$(PYTHON) -m pytest

typecheck:
	cd web && npm run typecheck

check: test typecheck

capture:
	cd web && npm run capture

docker:
	docker compose up --build
