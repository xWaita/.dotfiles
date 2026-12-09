import subprocess
import sys

target = sys.argv[1]


def tmux(*args):
    return subprocess.check_output(["tmux", *args], text=True).strip()


panes = tmux("list-panes", "-t", target, "-F", "#{pane_id}").splitlines()

if len(panes) != 6:
    tmux("select-layout", "-t", target, "tiled")
    sys.exit(0)

width, height = map(
    int,
    tmux(
        "display-message", "-p", "-t", target, "#{window_width} #{window_height}"
    ).split(),
)

# Leave space for two vertical borders and one horizontal border.
base_width, extra_width = divmod(width - 2, 3)
base_height, extra_height = divmod(height - 1, 2)

if base_width < 1 or base_height < 1:
    sys.exit("Window is too small for a 3x2 layout")

widths = [base_width + (i < extra_width) for i in range(3)]
heights = [base_height + (i < extra_height) for i in range(2)]

rows = []
y = 0
for row in range(2):
    cells = []
    x = 0
    for col in range(3):
        pane_id = panes[row * 3 + col].lstrip("%")
        cells.append(f"{widths[col]}x{heights[row]},{x},{y},{pane_id}")
        x += widths[col] + 1
    rows.append(f"{width}x{heights[row]},0,{y}" + "{" + ",".join(cells) + "}")
    y += heights[row] + 1

layout = f"{width}x{height},0,0[" + ",".join(rows) + "]"

checksum = 0
for byte in layout.encode():
    checksum = (checksum >> 1) | ((checksum & 1) << 15)
    checksum = (checksum + byte) & 0xFFFF

tmux("select-layout", "-t", target, f"{checksum:04x},{layout}")
