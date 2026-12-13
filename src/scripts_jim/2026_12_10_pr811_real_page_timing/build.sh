#!/usr/bin/env bash
# Builds the instrumented extension in three variants and copies each build to
# $OUT/<variant>:
#   main         the extension as it is on main
#   filter       main plus only Greg's filter for page changes (PR 811, change A)
#   greg         main plus all of Greg's extension changes (A, B, C and D)
# Run from the worktree root. The extension sources are restored at the end.
set -euo pipefail
HERE=src/scripts_jim/2026_12_10_pr811_real_page_timing
OUT=${OUT:-/tmp/claude-1000/s/090438279067/scratchpad/builds}
UTILS=src/everything-extension/utils
FILES="$UTILS/anchor.ts $UTILS/anchorGroups.ts $UTILS/claimGroups.ts $UTILS/mountInlineNotes.tsx"

restore() { git checkout -- $FILES; rm -f $UTILS/articleMutations.ts; }
trap restore EXIT

for variant in main filter greg; do
  restore
  case $variant in
    filter) git apply $HERE/greg-filter-only.patch ;;
    greg)
      git apply $HERE/greg-extension.patch
      sed -i 's/^  const index = indexContainer(container);/  let index: ReturnType<typeof indexContainer> | undefined;/' $UTILS/anchorGroups.ts
      sed -i 's/findQuoteRange(index, candidate)/findQuoteRange(index ??= indexContainer(container), candidate)/' $UTILS/anchorGroups.ts
      grep -q "index ??= indexContainer" $UTILS/anchorGroups.ts
      ;;
  esac
  bun run $HERE/instrument.ts
  (cd src/everything-extension && bunx wxt build --mode prod-backend > /dev/null)
  rm -rf "$OUT/$variant" && mkdir -p "$OUT" && cp -r src/everything-extension/.output/chrome-mv3-prod-backend "$OUT/$variant"
  echo "built $variant"
done
