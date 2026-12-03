## Installation

### Setup
1. git clone to `~/.dotfiles`
2. run `install/shared.sh`, from any directory
3. on a personal machine, run `install/home.sh`

Both scripts are idempotent and need no manual steps on a fresh Linux machine. Run them again after pulling a change to them.

- `install/shared.sh` — dev setup for every machine:
  - installs GNU stow and bash-completion if missing, through `apt-get`, `dnf`, `pacman` or `zypper`, with `sudo` unless root.
  - stows claude, code, git, kitty, nvim, tmux, yazi, zed and the external skills.
  - appends one line to `~/.bashrc` that sources `.bashrc` from this repo. `~/.bashrc` stays the machine's own untracked file; the repo's `.bashrc` is not stowed.
  - installs what `.bashrc` uses, the same way on every distro, from upstream release tarballs: liquidprompt into `~/.local/share/liquidprompt`, the fastfetch binary into `~/.local/bin`. Versions and checksums are pinned at the top of the script.
- `install/home.sh` — personal machine only, after shared: stows claude-home, hyprland-end-4, and sets the global git `user.name` and `user.email`.

Only a missing stow stops `shared.sh`. Any other tool that cannot be installed is skipped with a warning, and `.bashrc` skips every tool that is missing.

On a work machine, stow `claude-work` by hand instead of running home.sh.

### Stow by hand
run `stow <config>` to symlink dotfiles to the correct location. 
run `stow --no-folding <config>` to link individual files (don't fold folders).

`claude` also sets up Codex: `~/.codex/AGENTS.md` and `~/.agents/skills` link to the same `CLAUDE.md` and skills. Run `mkdir -p ~/.claude ~/.codex ~/.agents` before `stow claude`, otherwise stow folds those dirs into the repo and the agents write their state into it.

Third-party skill repos are git submodules under `external-skills/`; `install/shared.sh` stows each one's top-level `SKILL.md` dirs into `claude/.claude/skills`. Add each stowed skill to `.gitignore`. Update a collection with `git submodule update --remote external-skills/<repo>`, then commit the bump.

## Specs
```
                  -`                     waita@thinkpad495
                 .o+`                    -----------------
                `ooo/                    OS: Arch Linux x86_64
               `+oooo:                   Host: 20NJ000EAU (ThinkPad T495)
              `+oooooo:                  Kernel: Linux 6.14.9-arch1-1
              -+oooooo+:                 Uptime: 2 hours, 7 mins
            `/:-:++oooo+:                Packages: 918 (pacman)
           `/++++/+++++++:               Shell: fish 4.0.2
          `/++++++++++++++:              Display (LG HDR DQHD): 5120x1440 @ 60 Hz in 49" [External]
         `/+++ooooooooooooo/`            Display (LEN40A9): 1920x1080 @ 60 Hz in 14" [Built-in]
        ./ooosssso++osssssso+`           WM: Hyprland 0.49.0 (Wayland)
       .oossssso-````/ossssss+`          Theme: MaterialAdw [Qt]
      -osssssso.      :ssssssso.         Icons: OneUI [Qt]
     :osssssss/        osssso+++.        Font: Rubik (11pt, Regular) [Qt]
    /ossssssss/        +ssssooo/-        Cursor: Adwaita
  `/ossssso+/:-        -:/+osssso+-      Terminal: kitty 0.42.1
 `+sso+:-`                 `.-/+oso:     Terminal Font: SpaceMonoNF (11pt)
`++:.                           `-/+/    CPU: AMD Ryzen 7 PRO 3700U (8) @ 2.30 GHz
.`                                 `/    GPU: AMD Radeon Vega 10 Graphics [Integrated]
                                         Memory: 6.22 GiB / 13.53 GiB (46%)
                                         Swap: Disabled
                                         Disk (/): 82.18 GiB / 467.89 GiB (18%) - ext4
                                         Local IP (wlp1s0): 192.168.20.129/24
                                         Battery (5B10W139): 99% [AC Connected]
                                         Locale: en_US.UTF-8
```

## Other information
- sddm theme: sddm astronaut theme
- bash prompt: liquidprompt (powerline theme)
- system info: fastfetch
