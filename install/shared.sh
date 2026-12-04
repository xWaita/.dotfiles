#!/usr/bin/env bash
# Dev setup shared by every machine. Safe to re-run.
set -euo pipefail
DOTFILES="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# Bump a version together with its sha256.
LIQUIDPROMPT_VERSION=v2.3.0
LIQUIDPROMPT_SHA256=ff274d36f47f4fb6a34c6eb1eae2d58e51944a863b74031ff29c6c03ab011ec3
FASTFETCH_VERSION=2.72.0
declare -A FASTFETCH_SHA256=(
  [amd64]=bb18afe171c65e12fed88ee0f5e5b26031412d6b9c21d6d65d6ebee15ef8e083
  [aarch64]=18302635aea6e4cd91a6d82cda4da8f740c54daea37699a275dce5ccff952dd4
)

have() { command -v "$1" >/dev/null; }
warn() { echo "warning: $*" >&2; }

# pkg_install and install_release run in `||` lists, where set -e is off: chain every step.
pkg_install() {
  local sudo=()
  if ((EUID != 0)); then sudo=(sudo); fi
  if have apt-get; then
    if [[ -z ${APT_UPDATED-} ]]; then
      "${sudo[@]}" apt-get update -qq || return
      APT_UPDATED=1
    fi
    "${sudo[@]}" env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "$@"
  elif have dnf; then
    # RHEL-likes carry stow only in EPEL.
    if grep -qsE '^ID_LIKE=.*rhel' /etc/os-release && ! rpm -q epel-release >/dev/null; then
      "${sudo[@]}" dnf install -y -q epel-release || return
    fi
    "${sudo[@]}" dnf install -y -q "$@"
  elif have pacman; then
    "${sudo[@]}" pacman -Syu --needed --noconfirm "$@"
  elif have zypper; then
    "${sudo[@]}" zypper --non-interactive install "$@"
  else
    echo "no supported package manager (apt-get, dnf, pacman, zypper) to install: $*" >&2
    return 1
  fi
}

install_release() {
  local url=$1 sha256=$2 member=$3 dest=$4 tmp rc
  have curl || pkg_install curl || return
  have tar || pkg_install tar || return
  tmp=$(mktemp -d) || return
  curl -fsSL -o "$tmp/release.tar.gz" "$url" \
    && echo "$sha256  $tmp/release.tar.gz" | sha256sum -c --quiet - \
    && tar -xzf "$tmp/release.tar.gz" -C "$tmp" --no-same-owner "$member" \
    && mkdir -p "$(dirname "$dest")" && mv "$tmp/$member" "$dest"
  rc=$?
  rm -rf "$tmp"
  return $rc
}

have stow || pkg_install stow

# Pre-create so stow links inside them instead of folding them into the repo.
mkdir -p ~/.claude ~/.codex ~/.agents ~/.config ~/.local/bin
stow -d "$DOTFILES" -t ~ --restow claude code git kitty nvim tmux yazi zed

# git: .gitconfig-custom is only read via an include in ~/.gitconfig.
git config --global --get-all include.path | grep -qxF ~/.gitconfig-custom \
  || git config --global --add include.path ~/.gitconfig-custom

# Each submodule under external-skills/ is a skill collection: its top-level dirs holding
# a SKILL.md are stowed into the repo's skills dir, everything else is ignored. Target is
# the repo, not ~/.claude/skills, which must stay one folded link so new skills land in the repo.
git -C "$DOTFILES" submodule update --init
for c in "$DOTFILES"/external-skills/*/; do
  skills=$(cd "$c" && ls -d */SKILL.md | cut -d/ -f1 | paste -sd'|')
  stow -d "$DOTFILES/external-skills" -t "$DOTFILES/claude/.claude/skills" --restow \
    --ignore="^(?!($skills)(/|\$)).*" "$(basename "$c")"
done

# bash: .bashrc is only read via a source line in ~/.bashrc, which stays the machine's own file.
hook="[ -r \"$DOTFILES/.bashrc\" ] && . \"$DOTFILES/.bashrc\""
grep -qsxF "$hook" ~/.bashrc || printf '\n%s\n' "$hook" >> ~/.bashrc

# A login shell (ssh, tmux) reads the first of these that exists and never ~/.bashrc itself.
# Append to that one: creating ~/.bash_profile would shadow an existing ~/.profile.
for profile in ~/.bash_profile ~/.bash_login ~/.profile; do [[ -e $profile ]] && break; done
[[ -e $profile ]] || profile=~/.bash_profile
grep -qs bashrc "$profile" || printf '\n[ -r ~/.bashrc ] && . ~/.bashrc\n' >> "$profile"
jjj

# Optional tools: .bashrc skips whatever is missing, so warn instead of failing.
[[ -r /usr/share/bash-completion/bash_completion ]] || pkg_install bash-completion \
  || warn "bash-completion not installed"
[[ -d ~/.local/share/liquidprompt ]] || install_release \
  "https://github.com/liquidprompt/liquidprompt/releases/download/$LIQUIDPROMPT_VERSION/liquidprompt-$LIQUIDPROMPT_VERSION.tar.gz" \
  "$LIQUIDPROMPT_SHA256" liquidprompt ~/.local/share/liquidprompt \
  || warn "liquidprompt not installed"
case "$(uname -m)" in
  x86_64) arch=amd64 ;;
  aarch64 | arm64) arch=aarch64 ;;
  *) arch=unsupported ;;
esac
[[ -x ~/.local/bin/fastfetch ]] || install_release \
  "https://github.com/fastfetch-cli/fastfetch/releases/download/$FASTFETCH_VERSION/fastfetch-linux-$arch.tar.gz" \
  "${FASTFETCH_SHA256[$arch]-}" "fastfetch-linux-$arch/usr/bin/fastfetch" ~/.local/bin/fastfetch \
  || warn "fastfetch not installed"
