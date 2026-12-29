#!/usr/bin/env bash
# Adds the finished layout to a branch called chip-layout, one commit per run, so a link can open any of them.
set -euo pipefail
out="$PWD/build/out"
"$CHIP_HOME/venv/bin/python" "$GITHUB_ACTION_PATH/steps/report.py" readme > "$out/README.md"
work=$(mktemp -d)
cd "$work"
git init -q -b chip-layout
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
url="https://github.com/$GITHUB_REPOSITORY.git"
auth="AUTHORIZATION: basic $(printf 'x-access-token:%s' "$CHIP_TOKEN" | base64 -w0)"
echo "::add-mask::${auth##* }"
if git -c http.extraheader="$auth" fetch -q --depth 1 "$url" chip-layout 2> /dev/null; then
  git reset -q --soft FETCH_HEAD
fi
cp -r "$out"/. .
git add -A
git commit -q --allow-empty -m "Layout of ${GITHUB_SHA:0:7}"
if git -c http.extraheader="$auth" push -q "$url" HEAD:refs/heads/chip-layout; then
  echo "CHIP_LAYOUT_SHA=$(git rev-parse HEAD)" >> "$GITHUB_ENV"
else
  echo "::warning title=The layout was made but not saved on a branch::The workflow needs 'permissions: contents: write'. You can still download it from this run's page and drop chip.json on the viewer."
fi
