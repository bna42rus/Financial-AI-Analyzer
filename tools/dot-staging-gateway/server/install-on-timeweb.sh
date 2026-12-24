#!/usr/bin/env bash
# Run only in the owner's already-authenticated Timeweb administrative terminal.
set +x
set -euo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin LC_ALL=C
USER_NAME=cashneuro-dot-staging
HOME_DIR=/var/lib/cashneuro-dot-staging
SHELL_PATH=/usr/local/sbin/cashneuro-dot-shell
HELPER_PATH=/usr/local/sbin/cashneuro-dot-agent
SUDO_PATH=/etc/sudoers.d/cashneuro-dot-staging
KEY_DIR=/root/cashneuro-dot-gateway-credentials
FORCED=/usr/local/sbin/cashneuro-dot-ssh-gate
REV=98c649c6a1a5b632813b20c0be71535daa66f89b
BASE=https://raw.githubusercontent.com/bna42rus/Financial-AI-Analyzer/$REV/tools/dot-staging-gateway
die(){ printf 'DOT_INSTALL_BLOCKED: %s\n' "$1" >&2; exit 1; }
[[ $EUID -eq 0 ]] || die ROOT_ADMIN_SESSION_REQUIRED
for required in curl sha256sum stat ssh-keygen sshd sudo visudo systemctl useradd userdel groupdel runuser getent; do
  command -v "$required" >/dev/null || die "MISSING_$required"
done
getent passwd codex-staging >/dev/null && getent group codex-staging >/dev/null || die CODEX_ACCOUNT_MISSING
[[ "$(id -u codex-staging)" != 0 ]] || die CODEX_ACCOUNT_INVALID
if getent passwd "$USER_NAME" >/dev/null || getent group "$USER_NAME" >/dev/null; then die DOT_ACCOUNT_ALREADY_EXISTS; fi
for p in "$HOME_DIR" "$SHELL_PATH" "$HELPER_PATH" "$SUDO_PATH" "$KEY_DIR"; do
  [[ ! -e "$p" && ! -L "$p" ]] || die DOT_PATH_ALREADY_EXISTS
done
# Explicitly prove all existing endpoints are staging-only and not replaced.
for unit in cashneuro-ssh-status.socket cashneuro-ssh-preflight.socket cashneuro-staging-operations.socket; do
  systemctl is-active --quiet "$unit" || die STAGING_SOCKET_NOT_ACTIVE
done
for p in /run/cashneuro-ssh-status.sock /run/cashneuro-ssh-preflight.sock /run/cashneuro-staging-operations.sock; do
  [[ -S "$p" && ! -L "$p" && "$(stat -c '%U:%G:%a' "$p")" == root:codex-staging:660 ]] || die STAGING_SOCKET_INVALID
done
for p in /usr/local/sbin /etc/sudoers.d /var/lib /root; do
  [[ -d "$p" && ! -L "$p" && "$(stat -c %u "$p")" == 0 ]] || die UNTRUSTED_PARENT
  (( (8#$(stat -c %a "$p") & 0022) == 0 )) || die UNTRUSTED_PARENT
done
[[ -f /etc/ssh/ssh_host_ed25519_key.pub && ! -L /etc/ssh/ssh_host_ed25519_key.pub ]] || die HOST_PUBLIC_KEY_MISSING
visudo -c >/dev/null || die EXISTING_SUDOERS_INVALID
work=$(mktemp -d)
created=0
created_user=0
created_uid=""
complete=0
cleanup(){
  if [[ $complete == 0 && $created == 1 ]]; then
    # Roll back only this newly-created account and dedicated files.
    rm -f -- "$HOME_DIR/.ssh/authorized_keys" "$SUDO_PATH"
    if [[ $created_user == 1 && "$(id -u "$USER_NAME" 2>/dev/null || true)" == "$created_uid" ]]; then
      userdel "$USER_NAME" >/dev/null 2>&1 || true
      if getent group "$USER_NAME" >/dev/null; then groupdel "$USER_NAME" >/dev/null 2>&1 || true; fi
    fi
    rm -f -- "$SHELL_PATH" "$HELPER_PATH" "$KEY_DIR/id_ed25519" "$KEY_DIR/id_ed25519.pub" "$KEY_DIR/known_hosts"
    rmdir -- "$HOME_DIR/.ssh" "$HOME_DIR" "$KEY_DIR" 2>/dev/null || true
    printf 'DOT_INSTALL_ROLLBACK: dedicated files only; check account absence\n' >&2
  fi
  rm -f -- "$work/gateway.py" "$work/sudoers" "$work/sshd.txt" "$work/authorized_keys" "$work/deny.txt"
  rmdir -- "$work" 2>/dev/null || true
}
trap cleanup EXIT
curl -fsSL --proto '=https' --max-time 40 "$BASE/gateway.py" -o "$work/gateway.py"
curl -fsSL --proto '=https' --max-time 40 "$BASE/server/sudoers.cashneuro-dot-staging" -o "$work/sudoers"
(
 cd "$work"
 printf '%s  %s\n' afc65dc62e3dfb7a8a3d430735806736becbf8127a75848346ad26d03f563d47 gateway.py \
  9a38af1b26fd0c2b5e5bca9904066a78f1618132ac6689768abc5cf1f45fbd72 sudoers | sha256sum -c --status
) || die GATEWAY_DIGEST_MISMATCH
chmod 0440 "$work/sudoers"
visudo -cf "$work/sudoers" >/dev/null || die DOT_SUDOERS_INVALID
# No key exists at this point; login cannot be enabled during creation.
created=1
install -o root -g root -m 0755 "$work/gateway.py" "$SHELL_PATH"
install -o root -g root -m 0755 "$work/gateway.py" "$HELPER_PATH"
useradd --system --user-group --no-create-home --home-dir "$HOME_DIR" --shell "$SHELL_PATH" "$USER_NAME"
created_user=1
created_uid="$(id -u "$USER_NAME")"
passwd -l "$USER_NAME" >/dev/null
[[ "$(id -u "$USER_NAME")" != 0 && "$(id -Gn "$USER_NAME")" == "$USER_NAME" ]] || die DOT_ACCOUNT_GROUPS_INVALID
passwd -S "$USER_NAME" | grep -Eq "^$USER_NAME L " || die DOT_PASSWORD_NOT_LOCKED
install -d -o root -g root -m 0755 "$HOME_DIR" "$HOME_DIR/.ssh"
sshd -T -C "user=$USER_NAME,host=localhost,addr=100.64.0.10" > "$work/sshd.txt" || die SSH_CONFIG_UNVERIFIED
check(){ grep -Fxq "$1" "$work/sshd.txt" || die "SSH_CONFIG_REVIEW_REQUIRED: $1"; }
check 'pubkeyauthentication yes'
check 'authorizedkeyscommand none'
check 'trustedusercakeys none'
check 'permituserenvironment no'
check 'forcecommand none'
check 'strictmodes yes'
# Restrict authorized keys to the new root-owned home, not shared or global paths.
if ! grep -Fxq 'authorizedkeysfile .ssh/authorized_keys' "$work/sshd.txt" && \
   ! grep -Fxq 'authorizedkeysfile .ssh/authorized_keys .ssh/authorized_keys2' "$work/sshd.txt"; then
  die SSH_AUTHORIZED_KEYS_LOCATION_REVIEW_REQUIRED
fi
if ! grep -Fxq 'authenticationmethods publickey' "$work/sshd.txt"; then
  check 'passwordauthentication no'
  check 'kbdinteractiveauthentication no'
  check 'hostbasedauthentication no'
  if grep -q '^gssapiauthentication ' "$work/sshd.txt"; then check 'gssapiauthentication no'; fi
  if grep -q '^kerberosauthentication ' "$work/sshd.txt"; then check 'kerberosauthentication no'; fi
fi
# Conservative: if an explicit user allow list exists, require this exact account.
if grep -q '^allowusers ' "$work/sshd.txt"; then
  awk -v user="$USER_NAME" '$1=="allowusers"{for(i=2;i<=NF;i++) if($i==user) found=1} END{exit !found}' "$work/sshd.txt" || die SSH_ALLOWUSERS_REVIEW_REQUIRED
fi
if grep -q '^allowgroups ' "$work/sshd.txt"; then
  awk -v user="$USER_NAME" '$1=="allowgroups"{for(i=2;i<=NF;i++) if($i==user) found=1} END{exit !found}' "$work/sshd.txt" || die SSH_ALLOWGROUPS_REVIEW_REQUIRED
fi
install -o root -g root -m 0440 "$work/sudoers" "$SUDO_PATH"
visudo -c >/dev/null || die SUDOERS_MERGED_INVALID
sudo -l -U "$USER_NAME" -u codex-staging "$HELPER_PATH" >/dev/null || die DOT_SUDO_HELPER_MISSING
if sudo -l -U "$USER_NAME" -u root /usr/bin/id >/dev/null 2>&1 || sudo -l -U "$USER_NAME" -u codex-staging /usr/bin/id >/dev/null 2>&1; then die DOT_SUDO_TOO_BROAD; fi
if printf 'production\n' | runuser -u "$USER_NAME" -- sudo -n -u codex-staging -- "$HELPER_PATH" > "$work/deny.txt" 2>&1; then die DOT_HELPER_DENIAL_FAILED; fi
grep -Fxq DOT_GATEWAY_NOT_VERIFIED "$work/deny.txt" || die DOT_HELPER_DENIAL_UNVERIFIED
if runuser -u "$USER_NAME" -- env SSH_ORIGINAL_COMMAND='sh' "$SHELL_PATH" -c "$FORCED" > "$work/deny.txt" 2>&1; then die DOT_SHELL_DENIAL_FAILED; fi
grep -Fxq DOT_GATEWAY_NOT_VERIFIED "$work/deny.txt" || die DOT_SHELL_DENIAL_UNVERIFIED
# New, dedicated private key remains in root-only directory. Never print it automatically.
install -d -o root -g root -m 0700 "$KEY_DIR"
ssh-keygen -q -t ed25519 -N '' -C cashneuro-dot-staging -f "$KEY_DIR/id_ed25519"
read -r key_type key_blob _ < "$KEY_DIR/id_ed25519.pub"
[[ "$key_type" == ssh-ed25519 && "$key_blob" =~ ^[A-Za-z0-9+/=]+$ ]] || die DOT_KEY_INVALID
read -r host_type host_blob _ < /etc/ssh/ssh_host_ed25519_key.pub
[[ "$host_type" == ssh-ed25519 && "$host_blob" =~ ^[A-Za-z0-9+/=]+$ ]] || die HOST_KEY_INVALID
printf '100.99.125.41 %s %s\n' "$host_type" "$host_blob" > "$KEY_DIR/known_hosts"
printf 'restrict,from="100.64.0.0/10",command="%s" %s %s cashneuro-dot-staging\n' "$FORCED" "$key_type" "$key_blob" > "$work/authorized_keys"
install -o root -g root -m 0644 "$work/authorized_keys" "$HOME_DIR/.ssh/authorized_keys"
complete=1
printf 'DOT_INSTALL_OK\n'
printf 'Dedicated key: %s/id_ed25519 (copy directly into environment secret DOT_STAGING_SSH_KEY; never chat)\n' "$KEY_DIR"
printf 'Pinned host key: %s/known_hosts (environment secret DOT_STAGING_KNOWN_HOSTS)\n' "$KEY_DIR"
printf 'No deployment, model calls, database changes or existing SSH configuration changes performed.\n'
