#!/bin/sh
# Puts store/site on the gh-pages branch, which GitHub Pages serves. Your working folder is not touched.
set -eu
cd "$(dirname "$0")/.."
index=$(mktemp -u)
export GIT_INDEX_FILE="$index"
git --work-tree=store/site add -A -f .
git update-index --add --cacheinfo "100644,$(printf '' | git hash-object -w --stdin),.nojekyll"
tree=$(git write-tree)
git fetch -q origin gh-pages
commit=$(git commit-tree "$tree" -p FETCH_HEAD -m "Update the web pages")
rm -f "$index"
git push -q origin "${commit}:refs/heads/gh-pages"
echo "Published ${commit}"
