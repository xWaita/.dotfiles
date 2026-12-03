# Sourced from ~/.bashrc by the line install/shared.sh appends. Every tool here is optional:
# guard each one, and end with status 0, which the first prompt shows.
[[ $- != *i* ]] && return

alias ls='ls --color=auto'
alias grep='grep --color=auto'

alias g="git"
alias s="source .venv/bin/activate"

[[ :$PATH: == *":$HOME/.local/bin:"* ]] || export PATH="$HOME/.local/bin:$PATH"
if [[ -r ~/.cargo/env ]]; then . ~/.cargo/env; fi
if [[ -r ~/.env ]]; then . ~/.env; fi

# g completes like git. bash-completion loads git's completion lazily, so force it:
# the loader is _comp_load since bash-completion 2.12, __load_completion before.
if [[ -r /usr/share/bash-completion/bash_completion ]] \
	&& ! declare -F _comp_load >/dev/null && ! declare -F __load_completion >/dev/null; then
	. /usr/share/bash-completion/bash_completion
fi
for loader in _comp_load __load_completion; do
	if declare -F "$loader" >/dev/null; then
		"$loader" git
		break
	fi
done
unset loader
if declare -F __git_complete >/dev/null; then __git_complete g __git_main; fi

if command -v yazi >/dev/null; then
	function y() {
		local tmp="$(mktemp -t "yazi-cwd.XXXXXX")" cwd
		yazi "$@" --cwd-file="$tmp"
		IFS= read -r -d '' cwd < "$tmp"
		[ -n "$cwd" ] && [ "$cwd" != "$PWD" ] && builtin cd -- "$cwd"
		rm -f -- "$tmp"
	}
fi

if command -v fastfetch >/dev/null; then fastfetch; fi

if [[ -r ~/.local/share/liquidprompt/liquidprompt ]]; then
	. ~/.local/share/liquidprompt/liquidprompt
	. ~/.local/share/liquidprompt/themes/powerline/powerline.theme
	lp_theme powerline
fi
