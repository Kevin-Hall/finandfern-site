# Weekly Show on the website

Three parts, all static:

- `shows.html`: the public page. This week's theme and countdown, last week's winners, and earlier weeks.
- `studio.html`: Show Studio, a private tool (not linked, not indexed) that turns a week into pictures and a caption for social posts.
- `tools/snapshot.mjs`: reads a finished week from the game's public leaderboard and writes it into `shows/data` and `shows/img`.

The pages never talk to a server. They only read the snapshots in this folder, so nothing a player made reaches the site
without passing through the snapshot.

## One time setup

1. **CloudKit API token.** CloudKit Console, container `iCloud.com.kevzh.finandfern`, Production, Tokens and Keys, API Tokens,
   add one (name it "Website shows", no sign-in callback). It can only do what the public database lets anyone do, which is read.
2. **Repository secret.** GitHub, this repository, Settings, Secrets and variables, Actions, New repository secret:
   `CK_API_TOKEN` with the token.
3. **Let the action open pull requests.** Settings, Actions, General, Workflow permissions: tick
   "Allow GitHub Actions to create and approve pull requests".

After that the action in `.github/workflows/shows.yml` runs every Monday at 00:20 UTC and opens a pull request with the new
week. Merge it to publish.

## Choices (repository variables, both optional)

- `SHOW_NAMES`: `keeper` (default) writes "Keeper 1234", the stand-in the game already uses. `display` writes the name the
  keeper shows in the game. Players agreed to be seen by other players, so update the in-game wording and the privacy page
  before switching this on.
- `SHOW_PUBLISH`: `review` (default) opens a pull request. `auto` commits straight to `main`.

## By hand

    CK_API_TOKEN=... node tools/snapshot.mjs              # last week
    CK_API_TOKEN=... node tools/snapshot.mjs --week 2970  # a given week
    CK_API_TOKEN=... node tools/snapshot.mjs --dry        # print the winners, write nothing

Node 18 or newer, no packages. To take a tank off the site, delete its row from `shows/data/w<week>.json` (and its picture).
Setting `hidden` to 1 on a ContestEntry in the CloudKit Console keeps it out of every later snapshot.

## Previews

`shows.html?sample` and `studio.html?sample` show three made-up weeks from `shows/sample` (real game renders, invented
keepers). Without `?sample` the pages only ever show real snapshots.

## Not yet tested

The snapshot script has only been run against saved answers in CloudKit's format, never against CloudKit itself. Run it once
with `--dry` after adding the token and check the names it prints.
