#!/usr/bin/env bash
# Explicitly update staging only, from the approved currently active release;
# then verify/queue its exact free gate. Never invoke a paid command.
set -Eeuo pipefail
repo=${1:?existing git checkout}; tool=${2:?exact tool commit}; test "$#" -eq 2
candidate=76b1295011de6d0201d6d1fd2c45a6a7bb7a5e93
tree=855613744b437a0b9c97a4df0966d2498d5a38f7
[[ "$tool" =~ ^[0-9a-f]{40}$ ]]
test "$(git -C "$repo" rev-parse "$tool^{commit}")" = "$tool"
test "$(git -C "$repo" rev-parse "$tool^")" = "$candidate"
test "$(git -C "$repo" rev-parse "$candidate^{tree}")" = "$tree"
git -C "$repo" show "$candidate:scripts/update-source-directory-staging.sh" | bash -s -- "$repo" "$candidate"
git -C "$repo" show "$tool:tools/native-dialogue-campaign/staging.sh" | bash -s -- "$repo" "$tool" --prepare-free
