#!/usr/bin/env bash
# Explicitly update staging only, from the approved currently active release;
# then verify/queue its exact free gate. Never invoke a paid command.
set -Eeuo pipefail
repo=${1:?existing git checkout}; tool=${2:?exact tool commit}; test "$#" -eq 2
candidate=133137790e020f55e5df289a790c4b489870e416
tree=4e693f310262788e7ff30ce406e3c686db5fbd9f
[[ "$tool" =~ ^[0-9a-f]{40}$ ]]
test "$(git -C "$repo" rev-parse "$tool^{commit}")" = "$tool"
test "$(git -C "$repo" rev-parse "$tool^")" = "$candidate"
test "$(git -C "$repo" rev-parse "$candidate^{tree}")" = "$tree"
git -C "$repo" show "$candidate:scripts/update-source-directory-staging.sh" | bash -s -- "$repo" "$candidate"
git -C "$repo" show "$tool:tools/native-dialogue-campaign/staging.sh" | bash -s -- "$repo" "$tool" --prepare-free
