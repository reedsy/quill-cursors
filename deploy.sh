#!/bin/bash

set -eo pipefail

git checkout main
git fetch origin refs/heads/main
git merge --ff-only refs/remotes/origin/main

LOCAL_CHANGES=$(git status --porcelain --untracked-files=normal)

if [ -n "$LOCAL_CHANGES" ] || [ "$(git rev-parse HEAD)" != "$(git rev-parse refs/remotes/origin/main)" ]
then
  echo "Local main doesn't match origin's: deploy from a clean main with nothing unpushed." >&2
  exit 1
fi

PACKAGE=$(node -p "require('./package.json').name")
VERSION=$(node -p "require('./package.json').version")
TAG="v$VERSION"

if [ -n "$(npm view "$PACKAGE@$VERSION" version 2> /dev/null)" ]
then
  PUBLISHED_COMMIT=$(npm view "$PACKAGE@$VERSION" gitHead)

  if [ -z "$PUBLISHED_COMMIT" ]
  then
    echo "Version $VERSION is published without a gitHead: push the $TAG tag by hand." >&2
    exit 1
  fi

  git fetch --quiet origin "$PUBLISHED_COMMIT"

  if ! git push --no-follow-tags origin "$PUBLISHED_COMMIT:refs/tags/$TAG"
  then
    echo "Could not tag $PUBLISHED_COMMIT, which published $VERSION: if origin's $TAG tag points elsewhere, delete it, then run 'git push --no-follow-tags origin $PUBLISHED_COMMIT:refs/tags/$TAG' to retry." >&2
    exit 1
  fi

  echo "Version $VERSION already published."
  exit 0
fi

echo "Publishing version $VERSION"

npm install
npm test
npm run build

npm publish

PUBLISHED_COMMIT=$(git rev-parse HEAD)

if ! git push --no-follow-tags origin "$PUBLISHED_COMMIT:refs/tags/$TAG"
then
  echo "Published $VERSION but could not tag it: run 'git push --no-follow-tags origin $PUBLISHED_COMMIT:refs/tags/$TAG' to retry." >&2
  exit 1
fi
