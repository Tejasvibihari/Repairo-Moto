#!/usr/bin/env bash
# Runs ON THE SERVER, started by .github/workflows/deploy.yml:
#   deploy.sh <release.tar.gz> <commit>        (the archive holds server/ and client/)
#
# Order: API first, website second, because new pages can need new API addresses.
# If the new API or website does not answer, the previous version is put back.
# Never touched: the API's .env, uploads/ and private_uploads/, and every other site or pm2 process.

# Non-interactive SSH does not load the shell profile, so find node and pm2 first.
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
export PATH="$PATH:/usr/local/bin"

set -Eeuo pipefail
umask 022

ARCHIVE=$1
COMMIT=$2
PM2_NAME=${PM2_NAME:-repairo-moto}
SITE_DIR=${SITE_DIR:-/var/www/repairomoto.in}
SITE_URL=${SITE_URL:-https://repairomoto.in/}
SITE_IP=${SITE_IP:-127.0.0.1}
HEALTH_TRIES=${HEALTH_TRIES:-30}

say() { echo "==> $*"; }
die() { echo "ERROR: $*" >&2; exit 1; }

# --- checks: nothing is changed until all of these pass
exec 9>"/tmp/$PM2_NAME-deploy.lock"
flock -n 9 || die "Another deployment is running."
for tool in node npm pm2 curl tar rsync sha256sum; do command -v "$tool" >/dev/null || die "$tool was not found on the server."; done

pm2_info() {
    pm2 jlist | PM2_NAME="$PM2_NAME" FIELD="$1" node -e '
        let text = "";
        process.stdin.on("data", (d) => (text += d)).on("end", () => {
            const start = text.indexOf("[{");
            const env = (start < 0 ? [] : JSON.parse(text.slice(start))).find((p) => p.name === process.env.PM2_NAME)?.pm2_env;
            console.log((process.env.FIELD === "port" ? env?.env?.PORT ?? env?.PORT : env?.pm_cwd) ?? "");
        });'
}
API_DIR=${API_DIR:-$(pm2_info cwd)}
[ -n "$API_DIR" ] || die "pm2 has no process called $PM2_NAME for this user ($(whoami)). DEPLOY_USER must be the user that runs pm2."
[ -f "$API_DIR/index.js" ] && [ -d "$API_DIR/Controllers" ] || die "pm2 runs $PM2_NAME from '$API_DIR', which is not the Repairo Moto server folder."
[ -f "$API_DIR/.env" ] || die "There is no .env in $API_DIR."
[ -f "$SITE_DIR/index.html" ] || die "$SITE_DIR has no index.html."
PORT=$(pm2_info port)
[ -n "$PORT" ] || PORT=$(sed -nE 's/^[[:space:]]*PORT[[:space:]]*=[[:space:]]*["'\'']?([0-9]+).*/\1/p' "$API_DIR/.env" | tail -1)
API="http://127.0.0.1:${PORT:-5000}"

KEEP="$API_DIR/.deploy"   # the previous version, for going back
WORK=$(mktemp -d /tmp/repairo-release.XXXXXX)
trap 'rm -rf "$WORK" "$KEEP/new"' EXIT
tar --no-same-owner -xzf "$ARCHIVE" -C "$WORK"
[ -f "$WORK/server/index.js" ] && [ -f "$WORK/server/package-lock.json" ] || die "The release has no server."
[ -f "$WORK/client/index.html" ] || die "The release has no website."
rm -rf "$KEEP/new"
mkdir -p "$KEEP/new"
chmod 700 "$KEEP"

# Packages are installed in a separate folder while the live API keeps running.
LOCK=$(cat "$WORK/server/package.json" "$WORK/server/package-lock.json" | sha256sum | cut -d' ' -f1)
NEW_MODULES=
if [ "$(cat "$API_DIR/node_modules/.deployed-lock" 2>/dev/null)" != "$LOCK" ]; then
    say "Installing packages"
    cp "$WORK/server/package.json" "$WORK/server/package-lock.json" "$KEEP/new/"
    (cd "$KEEP/new" && npm ci --omit=dev --no-audit --no-fund)
    echo "$LOCK" > "$KEEP/new/node_modules/.deployed-lock"
    NEW_MODULES=yes
fi

answers() { # url, text the page must contain, extra curl options
    local page
    page=$(curl -fsSL --max-time 10 "${@:3}" "$1" 2>/dev/null) && [[ "$page" == *"$2"* ]]
}
wait_for() {
    for ((i = 1; i <= HEALTH_TRIES; i++)); do
        sleep 2
        if answers "$@"; then return 0; fi
    done
    return 1
}

# --- API
say "Saving the current API"
rm -rf "$KEEP/api.tar.gz" "$KEEP/node_modules"
tar -czf "$KEEP/api.tar.gz" -C "$API_DIR" \
    --exclude=./.deploy --exclude=./node_modules --exclude=./uploads --exclude=./private_uploads --exclude='./.env*' .

switch_api() {
    if [ -n "$NEW_MODULES" ]; then
        if [ -d "$API_DIR/node_modules" ]; then mv "$API_DIR/node_modules" "$KEEP/node_modules" || return 1; fi
        mv "$KEEP/new/node_modules" "$API_DIR/node_modules" || return 1
    fi
    # Files that are only on the server are left alone.
    rsync -a --exclude=/node_modules/ --exclude=/uploads/ --exclude=/private_uploads/ --exclude='/.env*' \
        "$WORK/server/" "$API_DIR/" || return 1
    pm2 restart "$PM2_NAME" >/dev/null || return 1
    wait_for "$API/api/health" '"ok":true' || return 1
    sleep 5   # still up a moment later, not crashing and restarting
    answers "$API/api/health" '"ok":true'
}

restore_api() {
    echo "ERROR: The new API did not start. Putting the previous version back." >&2
    pm2 logs "$PM2_NAME" --lines 40 --nostream || true
    if [ -d "$KEEP/node_modules" ]; then
        rm -rf "$API_DIR/node_modules"
        mv "$KEEP/node_modules" "$API_DIR/node_modules"
    fi
    tar -xzf "$KEEP/api.tar.gz" -C "$API_DIR"
    pm2 restart "$PM2_NAME" >/dev/null || true
    if wait_for "$API/" ''; then die "The previous API is live again. The website was not changed."; fi
    die "The previous API does not answer either. Check: pm2 logs $PM2_NAME"
}

say "Switching the API to $COMMIT"
switch_api || restore_api
say "API is live"

# --- website (.well-known may be used for HTTPS certificate renewal)
say "Updating the website"
# Ask this server's own nginx: Cloudflare, in front of the domain, answers scripts with 403.
# (-k because the certificate here may be one that only Cloudflare trusts.)
SITE_HOST=$(echo "$SITE_URL" | sed -E 's#^https?://([^/:]+).*#\1#')
DIRECT=(-k --resolve "$SITE_HOST:443:$SITE_IP" --resolve "$SITE_HOST:80:$SITE_IP")
mkdir -p "$KEEP/site"
rsync -a --delete "$SITE_DIR/" "$KEEP/site/"
MAIN_FILE=$(grep -oE 'assets/index-[A-Za-z0-9_-]+\.js' "$WORK/client/index.html" | head -1)
if ! rsync -a --delay-updates --delete-after --exclude=/.well-known/ "$WORK/client/" "$SITE_DIR/" || ! wait_for "$SITE_URL" "$MAIN_FILE" "${DIRECT[@]}"; then
    rsync -a --delete "$KEEP/site/" "$SITE_DIR/"
    die "$SITE_URL did not show the new version, so the previous website is back. The new API stays live."
fi

echo "$COMMIT" > "$KEEP/commit"
say "Live: $SITE_URL ($COMMIT)"
