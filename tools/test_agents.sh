#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p build
swiftc -j 1 -parse-as-library -module-cache-path build/modules \
    -o build/test_agents mac/agents.swift mac/scope.swift mac/hooks.swift tools/test_agents.swift
python3 -B tools/test_hooks.py swift build/test_agents
